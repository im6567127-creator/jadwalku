window.Reminder = (() => {
  const settingKey = 'jadwalku_reminders_enabled';
  const soundStorageKey = 'jadwalku_reminder_sound_status';
  const synthesizedSource = 'Web Audio API (chime sintetis)';
  const silentAudioSource = 'data:audio/wav;base64,UklGRsQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YaAAAACAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICA';
  const soundFiles = [{ path: './sound/soundreality-mobile-ringtone-542006.mp3' }];
  let intervalId = null;
  let checking = false;
  let enabled = true;
  let hasUserGesture = false;
  let audioContext = null;
  let audioPlayer = null;
  let activeCustomObjectUrl = null;
  let activeCustomEndHandler = null;
  let activeCustomErrorHandler = null;
  let audioUnlockToken = 0;
  let soundSource = null;
  let soundMessage = `Nada dering utama: ${soundFiles[0].path}. Ketuk tes untuk memastikan suara dapat diputar.`;
  let soundMode = 'pending';
  let ringtoneSettings = null;
  let nativeNotificationId = 0;
  const pendingReminderSounds = new Map();
  const playedReminderKeys = new Set();

  try { enabled = localStorage.getItem(settingKey) !== 'false'; }
  catch (error) { console.warn('Preferensi pengingat JadwalKu tidak dapat dibaca.', error); }

  try {
    const savedStatus = JSON.parse(localStorage.getItem(soundStorageKey) || 'null');
    if (savedStatus && ['custom', 'fallback'].includes(savedStatus.mode) &&
      typeof savedStatus.message === 'string' && typeof savedStatus.source === 'string') {
      soundMessage = savedStatus.message;
      soundMode = savedStatus.mode;
      soundSource = savedStatus.source;
    }
  } catch (error) {
    console.warn('Status suara pengingat tersimpan tidak dapat dibaca.', error);
  }

  function setSoundStatus(message, type = '', source = null) {
    soundMessage = message;
    soundMode = ['custom', 'fallback', 'error'].includes(type) ? type : 'pending';
    soundSource = type === 'custom' || type === 'fallback' ? source : null;
    try {
      if (type === 'custom' || type === 'fallback') {
        localStorage.setItem(soundStorageKey, JSON.stringify({ message, mode: type, source: soundSource }));
      } else {
        localStorage.removeItem(soundStorageKey);
      }
    } catch (error) {
      console.warn('Status suara pengingat tidak dapat disimpan.', error);
    }
    const status = document.querySelector('#reminder-sound-status');
    if (!status) return;
    status.textContent = message;
    status.className = `notice sound-status ${soundMode}`;
    const sourceStatus = document.querySelector('#reminder-sound-source');
    if (sourceStatus) {
      sourceStatus.textContent = soundSource
        ? `Sumber suara aktif: ${soundSource}`
        : `Sumber utama: ${soundFiles[0].path} · belum diuji.`;
    }
  }

  function getNativeLocalNotifications() {
    return window.Capacitor?.Plugins?.LocalNotifications || null;
  }

  function normalizeNotificationPermission(permission) {
    if (permission === 'granted' || permission === 'denied') return permission;
    return permission === 'unsupported' ? 'unsupported' : 'default';
  }

  async function getNotificationPermission() {
    const nativeNotifications = getNativeLocalNotifications();
    if (nativeNotifications && typeof nativeNotifications.checkPermissions === 'function') {
      const permissions = await nativeNotifications.checkPermissions();
      return normalizeNotificationPermission(permissions.display);
    }
    if (typeof window.Notification === 'undefined') return 'unsupported';
    return normalizeNotificationPermission(window.Notification.permission);
  }

  async function requestNotificationPermission() {
    const nativeNotifications = getNativeLocalNotifications();
    if (nativeNotifications && typeof nativeNotifications.requestPermissions === 'function') {
      const permissions = await nativeNotifications.requestPermissions();
      return normalizeNotificationPermission(permissions.display);
    }
    if (typeof window.Notification === 'undefined') throw new Error('Browser atau WebView ini tidak mendukung notifikasi.');
    const requestPermission = window.Notification.requestPermission;
    if (typeof requestPermission !== 'function') throw new Error('Browser atau WebView ini tidak dapat meminta izin notifikasi.');
    const permission = requestPermission.length
      ? await new Promise(resolve => requestPermission.call(window.Notification, resolve))
      : await requestPermission.call(window.Notification);
    return normalizeNotificationPermission(permission);
  }

  async function showNotification(title, body, tag) {
    try {
      const nativeNotifications = getNativeLocalNotifications();
      if (nativeNotifications && typeof nativeNotifications.schedule === 'function' &&
        typeof nativeNotifications.checkPermissions === 'function') {
        if (await getNotificationPermission() !== 'granted') return false;
        nativeNotificationId = (nativeNotificationId % 2147483646) + 1;
        await nativeNotifications.schedule({
          notifications: [{
            id: nativeNotificationId,
            title,
            body,
            schedule: { at: new Date(Date.now() + 1000) },
            extra: { tag }
          }]
        });
        return true;
      }

      if (typeof window.Notification === 'undefined' || window.Notification.permission !== 'granted') return false;
      const registration = 'serviceWorker' in navigator
        ? await navigator.serviceWorker.getRegistration().catch(() => null)
        : null;
      if (registration && typeof registration.showNotification === 'function') {
        try {
          await registration.showNotification(title, { body, tag });
          return true;
        } catch (error) {
          console.warn('Notifikasi service worker gagal; mencoba notifikasi browser.', error);
        }
      }
      new window.Notification(title, { body, tag });
      return true;
    } catch (error) {
      console.error('Notifikasi JadwalKu gagal ditampilkan.', error);
      return false;
    }
  }

  function getAudioContext() {
    if (audioContext) return audioContext;
    const AudioContextConstructor = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextConstructor) return null;
    try {
      audioContext = new AudioContextConstructor();
      return audioContext;
    } catch (error) {
      return null;
    }
  }

  function getAudioPlayer() {
    if (audioPlayer || typeof Audio === 'undefined') return audioPlayer;
    try {
      audioPlayer = new Audio();
      audioPlayer.preload = 'auto';
      audioPlayer.volume = 0.85;
      return audioPlayer;
    } catch (error) {
      console.warn('HTML Audio tidak tersedia untuk pengingat.', error);
      return null;
    }
  }

  function releaseActiveCustomAudio() {
    if (!activeCustomObjectUrl) return;
    if (audioPlayer && activeCustomEndHandler) audioPlayer.removeEventListener('ended', activeCustomEndHandler);
    if (audioPlayer && activeCustomErrorHandler) audioPlayer.removeEventListener('error', activeCustomErrorHandler);
    URL.revokeObjectURL(activeCustomObjectUrl);
    activeCustomObjectUrl = null;
    activeCustomEndHandler = null;
    activeCustomErrorHandler = null;
  }

  function primeAudioPlayer() {
    const player = getAudioPlayer();
    if (!player) return;
    const token = ++audioUnlockToken;
    const release = () => {
      if (token !== audioUnlockToken) return;
      player.pause();
      player.removeEventListener('ended', release);
      player.removeAttribute('src');
      player.load();
    };
    player.src = silentAudioSource;
    player.addEventListener('ended', release, { once: true });
    try {
      const playback = player.play();
      if (playback && typeof playback.then === 'function') {
        playback.then(release).catch(error => {
          if (token !== audioUnlockToken) return;
          release();
          console.warn('Browser tidak dapat membuka elemen audio HTML.', error);
        });
      }
    } catch (error) {
      release();
      console.warn('Browser tidak dapat membuka elemen audio HTML.', error);
    }
  }

  function unlockFromUserGesture(event) {
    const firstGesture = !hasUserGesture;
    hasUserGesture = true;
    const context = getAudioContext();
    const testing = event && event.target instanceof Element && event.target.closest('#test-reminder-sound');
    if (firstGesture && !testing) primeAudioPlayer();
    if (context) {
      try {
        const resumed = context.state === 'suspended' ? context.resume() : Promise.resolve();
        resumed.then(() => {
          if (context.state !== 'running') {
            setSoundStatus('Audio browser belum siap. Ketuk Tes Suara Pengingat untuk mencoba lagi.', 'error');
          }
        }).catch(error => {
          setSoundStatus(`Audio browser belum siap: ${error.message}`, 'error');
        });
      } catch (error) {
        setSoundStatus(`Audio browser belum siap: ${error.message}`, 'error');
      }
    }
    if (!testing) {
      playPendingReminderSounds().catch(error => {
        console.error('Suara pengingat yang tertunda gagal diputar.', error);
      });
    }
  }

  ['pointerdown', 'touchstart', 'keydown'].forEach(type => {
    document.addEventListener(type, unlockFromUserGesture, { passive: true });
  });

  function startAudioPlayback(audio, path, label = path) {
    return new Promise((resolve, reject) => {
      let settled = false;
      audioUnlockToken += 1;
      const timeoutId = window.setTimeout(() => finish(new Error(`Audio ${label} tidak dapat dimuat.`)), 5000);
      function finish(error) {
        if (settled) return;
        settled = true;
        window.clearTimeout(timeoutId);
        audio.removeEventListener('error', onError);
        audio.removeEventListener('playing', onPlaying);
        if (error) reject(error);
        else resolve();
      }
      function onPlaying() { finish(); }
      function onError() { finish(new Error(`File ${label} tidak tersedia atau formatnya tidak didukung.`)); }
      audio.addEventListener('error', onError);
      audio.addEventListener('playing', onPlaying);
      try {
        audio.src = path;
        audio.load();
        const playback = audio.play();
        if (playback && typeof playback.then === 'function') {
          playback.then(() => finish()).catch(error => finish(error));
        }
      } catch (error) {
        finish(error);
      }
    });
  }

  async function playDefaultSound() {
    const audio = getAudioPlayer();
    if (!audio) return { file: null, error: new Error('HTML Audio tidak tersedia.') };
    releaseActiveCustomAudio();
    let lastError = null;
    for (const file of soundFiles) {
      try {
        audio.pause();
        audio.removeAttribute('src');
        await startAudioPlayback(audio, file.path, file.path);
        return { file, error: null };
      } catch (error) {
        lastError = error;
        audio.pause();
        audio.removeAttribute('src');
        audio.load();
      }
    }
    return { file: null, error: lastError };
  }

  async function playCustomRingtone(ringtone) {
    const audio = getAudioPlayer();
    if (!audio) return { file: null, error: new Error('HTML Audio tidak tersedia.') };
    let objectUrl = null;
    try {
      objectUrl = URL.createObjectURL(ringtone.audio);
      audio.pause();
      releaseActiveCustomAudio();
      audio.removeAttribute('src');
      await startAudioPlayback(audio, objectUrl, ringtone.fileName);
      activeCustomObjectUrl = objectUrl;
      activeCustomEndHandler = () => releaseActiveCustomAudio();
      activeCustomErrorHandler = () => {
        const error = new Error(`Nada dering kustom "${ringtone.fileName}" gagal saat diputar.`);
        releaseActiveCustomAudio();
        fallbackAfterCustomPlaybackError(error).catch(fallbackError => {
          setSoundStatus(`Nada dering kustom gagal dan fallback tidak dapat diputar: ${fallbackError.message}`, 'error');
        });
      };
      audio.addEventListener('ended', activeCustomEndHandler, { once: true });
      audio.addEventListener('error', activeCustomErrorHandler, { once: true });
      return { file: { custom: true, fileName: ringtone.fileName }, error: null };
    } catch (error) {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
      return { file: null, error };
    }
  }

  async function playPreferredSound() {
    let customError = null;
    try {
      const ringtone = ringtoneSettings || await loadRingtoneSettings();
      if (ringtone.loadError) customError = ringtone.loadError;
      if (ringtone.preference === 'custom') {
        if (ringtone.audio) {
          const result = await playCustomRingtone(ringtone);
          if (result.file) return { ...result, customError: null };
          customError = result.error;
        } else {
          customError = new Error('Audio kustom tidak ditemukan di IndexedDB.');
        }
      }
    } catch (error) {
      customError = error;
      console.warn('Preferensi nada dering kustom tidak dapat dibaca; memakai nada dering bawaan.', error);
    }
    return { ...(await playDefaultSound()), customError };
  }

  async function loadRingtoneSettings() {
    try {
      ringtoneSettings = await DB.getReminderRingtone();
    } catch (error) {
      console.warn('Preferensi nada dering tidak dapat dibaca; memakai nada dering bawaan.', error);
      ringtoneSettings = {
        preference: 'default',
        audio: null,
        fileName: '',
        mimeType: '',
        size: 0,
        loadError: error
      };
    }
    reconcileSoundStatus(ringtoneSettings);
    return ringtoneSettings;
  }

  function reconcileSoundStatus(settings) {
    if (soundSource && soundSource.startsWith('Nada dering kustom') &&
      (settings.preference !== 'custom' || !settings.hasCustomAudio)) {
      setSoundStatus(`Nada dering utama: ${soundFiles[0].path}. Ketuk Tes Suara Pengingat untuk memastikan suara dapat diputar.`);
    }
  }

  async function playSynthesizedChime() {
    const context = getAudioContext();
    if (!context) throw new Error('Web Audio API tidak tersedia di browser ini.');
    if (context.state === 'suspended') await context.resume();
    if (context.state !== 'running') throw new Error('Audio belum diizinkan. Ketuk tombol tes suara sekali lagi.');

    const notes = [880, 1174, 1568];
    const startAt = context.currentTime + 0.02;
    notes.forEach((frequency, index) => {
      const start = startAt + index * 0.16;
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.setValueAtTime(frequency, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.16, start + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.34);
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start(start);
      oscillator.stop(start + 0.36);
    });
  }

  function reportFileSound(file, test = false, customError = null) {
    if (file.custom) {
      const source = `Nada dering kustom · ${file.fileName}`;
      const message = `${source} aktif.${test ? ' Tes berhasil.' : ''}`;
      setSoundStatus(message, 'custom', source);
      return message;
    }
    const preferred = file.path === soundFiles[0].path;
    const errorMessage = customError ? `Nada dering kustom gagal (${customError.message}); memakai fallback. ` : '';
    const message = `${errorMessage}${preferred ? 'Nada dering utama' : 'Nada dering cadangan'} aktif: ${file.path}.${test ? ' Tes berhasil.' : ''}`;
    setSoundStatus(message, preferred && !customError ? 'custom' : 'fallback', file.path);
    return message;
  }

  async function fallbackAfterCustomPlaybackError(error) {
    const fallback = await playDefaultSound();
    if (fallback.file) {
      reportFileSound(fallback.file, false, error);
      return;
    }
    try {
      await playSynthesizedChime();
      setSoundStatus(
        `Nada dering kustom dan file bawaan gagal diputar (${error.message}). Fallback aktif: ${synthesizedSource}.`,
        'fallback',
        synthesizedSource
      );
    } catch (fallbackError) {
      setSoundStatus(`Nada dering kustom dan fallback gagal diputar: ${fallbackError.message}`, 'error');
    }
  }

  async function playReminderSound() {
    if (!hasUserGesture) {
      setSoundStatus(`Pengingat aktif. Ketuk layar agar browser mengizinkan audio dari nada dering yang dipilih. Nada bawaan: ${soundFiles[0].path}.`);
      return false;
    }
    const result = await playPreferredSound();
    if (result.file) {
      reportFileSound(result.file, false, result.customError);
      return true;
    }
    const errors = [result.customError, result.error].filter(Boolean).map(error => error.message);
    try {
      await playSynthesizedChime();
      setSoundStatus(
        `Audio tidak dapat diputar${errors.length ? ` (${errors.join('; ')})` : ''}. Fallback aktif: ${synthesizedSource}.`,
        'fallback',
        synthesizedSource
      );
      return true;
    } catch (error) {
      setSoundStatus(`Suara pengingat tidak dapat diputar: ${error.message}`, 'error');
      return false;
    }
  }

  async function testSound() {
    unlockFromUserGesture();
    const result = await playPreferredSound();
    if (result.file) {
      return reportFileSound(result.file, true, result.customError);
    }
    const errors = [result.customError, result.error].filter(Boolean).map(error => error.message);
    try {
      await playSynthesizedChime();
      const message = `Audio tidak dapat diputar${errors.length ? ` (${errors.join('; ')})` : ''}. Fallback tes berhasil: ${synthesizedSource}.`;
      setSoundStatus(message, 'fallback', synthesizedSource);
      return message;
    } catch (error) {
      setSoundStatus(`Suara tidak dapat diputar: ${error.message}`, 'error');
      throw error;
    }
  }

  async function testNotificationAndSound() {
    const soundTest = testSound().then(
      message => ({ message }),
      error => ({ error })
    );
    let permission = 'unsupported';
    let permissionError = null;
    try {
      permission = await requestNotificationPermission();
    } catch (error) {
      permissionError = error;
    }

    let notificationMessage;
    if (permissionError) {
      notificationMessage = `Notifikasi tidak tersedia: ${permissionError.message}`;
    } else if (permission === 'granted') {
      const shown = await showNotification(
        'JadwalKu · Tes Notifikasi',
        'Notifikasi dan nada dering JadwalKu siap diuji.',
        `jadwalku-test-${Date.now()}`
      );
      notificationMessage = shown
        ? 'Tes notifikasi berhasil dikirim.'
        : 'Izin tersedia, tetapi browser atau WebView gagal menampilkan notifikasi.';
    } else if (permission === 'denied') {
      notificationMessage = 'Izin notifikasi ditolak. Aktifkan melalui pengaturan browser atau aplikasi.';
    } else {
      notificationMessage = 'Notifikasi tidak didukung atau izinnya belum diberikan.';
    }

    const sound = await soundTest;
    return {
      permission,
      notificationMessage,
      soundMessage: sound.error ? `Nada dering gagal diputar: ${sound.error.message}` : sound.message
    };
  }

  async function playPendingReminderSounds() {
    const playedKeys = new Set();
    if (!enabled || !hasUserGesture) return playedKeys;
    for (const [pendingKey, pending] of pendingReminderSounds) {
      if (Date.now() > pending.expiresAt) {
        pendingReminderSounds.delete(pendingKey);
        continue;
      }
      if (pending.playing) continue;
      pending.playing = true;
      try {
        if (await playReminderSound()) {
          try {
            await DB.update(pending.store, pending.recordId, { reminderSentFor: pending.reminderKey });
          } catch (error) {
            DB.showError(error);
          }
          pendingReminderSounds.delete(pendingKey);
          playedReminderKeys.add(pendingKey);
          playedKeys.add(pendingKey);
        }
      } finally {
        pending.playing = false;
      }
    }
    return playedKeys;
  }

  async function checkReminderItem(record, store, date, time, body, isDone) {
    if (isDone || record.reminderMinutes == null) return;
    const minutes = Number(record.reminderMinutes);
    if (!Number.isFinite(minutes) || minutes < 0) return;
    const key = `${date}T${time}-${minutes}`;
    const pendingKey = `${store}:${record.id}:${key}`;
    if (record.reminderSentFor === key || playedReminderKeys.has(pendingKey) ||
      pendingReminderSounds.has(pendingKey)) return;

    const reminderAt = new Date(`${date}T${time}:00`).getTime() - minutes * 60000;
    if (!Number.isFinite(reminderAt)) return;
    const minutesLate = (Date.now() - reminderAt) / 60000;
    if (minutesLate < 0 || minutesLate > 5) return;

    const notificationShown = await showNotification(
      `JadwalKu · ${record.title}`,
      body,
      `jadwalku-${store}-${record.id}`
    );
    const soundPlayed = await playReminderSound();
    if (soundPlayed) playedReminderKeys.add(pendingKey);
    else {
      pendingReminderSounds.set(pendingKey, {
        store,
        recordId: record.id,
        reminderKey: key,
        expiresAt: reminderAt + 5 * 60000,
        playing: false
      });
    }

    if (notificationShown || soundPlayed) {
      try {
        await DB.update(store, record.id, { reminderSentFor: key });
      } catch (error) {
        DB.showError(error);
      }
    }
  }

  async function check() {
    if (!enabled || checking) return;
    checking = true;
    try {
      const [allSchedules, allTasks, activeCycleId] = await Promise.all([
        DB.getAll('schedules'),
        DB.getAll('tasks'),
        DB.getCurrentCycleId()
      ]);
      const activePeriod = today().slice(0, 7);
      const schedules = allSchedules.filter(schedule =>
        schedule.date.slice(0, 7) !== activePeriod || schedule.cycleId === activeCycleId
      );
      await playPendingReminderSounds();

      for (const schedule of schedules) {
        const body = `${schedule.startTime}${schedule.location ? ` · ${schedule.location}` : ''}`;
        await checkReminderItem(schedule, 'schedules', schedule.date, schedule.startTime, body, schedule.isDone);
      }
      for (const task of allTasks) {
        await checkReminderItem(
          task,
          'tasks',
          task.dueDate,
          task.dueTime,
          `Tenggat pengumpulan · ${task.dueTime}`,
          task.status === 'selesai'
        );
      }
    } finally {
      checking = false;
    }
  }

  function stop() {
    if (intervalId) window.clearInterval(intervalId);
    intervalId = null;
    document.removeEventListener('visibilitychange', check);
    window.removeEventListener('focus', check);
    window.removeEventListener('pageshow', check);
  }

  return {
    isEnabled() { return enabled; },
    getSoundStatus() { return soundMessage; },
    getSoundMode() { return soundMode; },
    getSoundSource() { return soundSource; },
    async getRingtoneSettings() {
      const settings = await DB.getReminderRingtone();
      reconcileSoundStatus(settings);
      return {
        preference: settings.preference,
        hasCustomAudio: settings.hasCustomAudio,
        fileName: settings.fileName,
        mimeType: settings.mimeType,
        size: settings.size
      };
    },
    async setCustomRingtone(file) {
      const settings = await DB.saveCustomRingtone(file);
      ringtoneSettings = settings;
      setSoundStatus(`Nada dering kustom tersimpan dan dipilih: ${settings.fileName}. Ketuk Tes Suara Pengingat untuk mencobanya.`);
      return this.getRingtoneSettings();
    },
    async useDefaultRingtone() {
      ringtoneSettings = await DB.setReminderRingtonePreference('default');
      setSoundStatus(`Nada dering bawaan dipilih: ${soundFiles[0].path}.`);
      return this.getRingtoneSettings();
    },
    async removeCustomRingtone() {
      ringtoneSettings = await DB.removeCustomRingtone();
      setSoundStatus(`Nada dering kustom dihapus. Nada bawaan: ${soundFiles[0].path}.`);
      return this.getRingtoneSettings();
    },
    async testSound() { return testSound(); },
    async setEnabled(value) {
      enabled = Boolean(value);
      try { localStorage.setItem(settingKey, String(enabled)); }
      catch (error) {
        enabled = !enabled;
        throw new Error('Preferensi pengingat tidak dapat disimpan di browser ini.');
      }
      if (enabled) await this.start();
      else stop();
    },
    start() {
      if (!enabled || intervalId) return Promise.resolve();
      return DB.ready().then(async () => {
        await loadRingtoneSettings();
        await check();
        intervalId = window.setInterval(check, 20000);
        document.addEventListener('visibilitychange', check);
        window.addEventListener('focus', check);
        window.addEventListener('pageshow', check);
      });
    },
    getNotificationPermission() { return getNotificationPermission(); },
    requestPermission() { return requestNotificationPermission(); },
    testNotificationAndSound() { return testNotificationAndSound(); },
    check
  };
})();

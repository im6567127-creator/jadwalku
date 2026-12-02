DB.ready().then(async () => {
  const notificationStatus = $('#notification-status');
  const reminderToggle = $('#reminder-enabled');
  const soundStatus = $('#reminder-sound-status');
  const soundSourceStatus = $('#reminder-sound-source');
  const backupMessage = $('#backup-message');

  function showMessage(text, type = 'success') {
    backupMessage.textContent = text;
    backupMessage.className = `form-message ${type}`;
  }

  function formatFileSize(bytes) {
    if (bytes < 1024) return `${bytes} byte`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
  }

  async function refreshNotificationStatus() {
    reminderToggle.checked = Reminder.isEnabled();
    let permission;
    try {
      permission = await Reminder.getNotificationPermission();
    } catch (error) {
      notificationStatus.textContent = `Status izin notifikasi tidak dapat dibaca: ${error.message}`;
      return;
    }
    if (permission === 'unsupported') {
      notificationStatus.textContent = 'Browser atau WebView ini tidak mendukung notifikasi.';
    } else if (permission === 'granted') {
      notificationStatus.textContent = Reminder.isEnabled()
        ? 'Izin notifikasi aktif. Pengingat diperiksa selama aplikasi berjalan.'
        : 'Izin notifikasi tersedia, tetapi pengingat sedang dimatikan.';
    } else if (permission === 'denied') {
      notificationStatus.textContent = 'Izin ditolak. Ubah izin notifikasi JadwalKu melalui pengaturan browser.';
    } else {
      notificationStatus.textContent = 'Izin notifikasi belum diberikan.';
    }
  }

  $('#enable-notifications').addEventListener('click', async () => {
    try {
      const permission = await Reminder.requestPermission();
      if (permission === 'granted') await Reminder.start();
      await refreshNotificationStatus();
      if (permission === 'denied') notificationStatus.textContent = 'Izin ditolak. Aktifkan notifikasi JadwalKu di pengaturan browser.';
    } catch (error) {
      notificationStatus.textContent = error.message;
    }
  });

  reminderToggle.addEventListener('change', async () => {
    try {
      await Reminder.setEnabled(reminderToggle.checked);
      await refreshNotificationStatus();
    } catch (error) {
      reminderToggle.checked = Reminder.isEnabled();
      notificationStatus.textContent = error.message;
    }
  });

  soundStatus.textContent = Reminder.getSoundStatus();
  soundStatus.className = `notice sound-status ${Reminder.getSoundMode()}`;
  function refreshSoundSource() {
    const source = Reminder.getSoundSource();
    soundSourceStatus.textContent = source
      ? `Sumber suara aktif: ${source}`
      : 'Sumber aktif belum diuji. Prioritas: ./sound/soundreality-mobile-ringtone-542006.mp3.';
  }
  async function refreshRingtoneSettings() {
    const settings = await Reminder.getRingtoneSettings();
    const customStatus = $('#custom-ringtone-status');
    if (!settings.hasCustomAudio) {
      customStatus.textContent = 'Belum ada nada dering kustom. Nada bawaan tetap tersedia.';
    } else {
      const size = formatFileSize(settings.size);
      customStatus.textContent = settings.preference === 'custom'
        ? `Nada kustom aktif: ${settings.fileName} (${size}).`
        : `Nada kustom tersimpan: ${settings.fileName} (${size}); nada bawaan sedang digunakan.`;
    }
    customStatus.className = 'notice';
    $('#use-default-ringtone').disabled = settings.preference === 'default';
    $('#remove-custom-ringtone').disabled = !settings.hasCustomAudio;
  }
  refreshSoundSource();
  const ringtoneInput = $('#custom-ringtone-file');
  const customRingtoneStatus = $('#custom-ringtone-status');
  ringtoneInput.addEventListener('change', async () => {
    const file = ringtoneInput.files[0];
    if (!file) return;
    try {
      const settings = await Reminder.setCustomRingtone(file);
      customRingtoneStatus.textContent = `Nada kustom tersimpan dan aktif: ${settings.fileName} (${formatFileSize(settings.size)}). Ketuk Tes Suara Pengingat untuk mencobanya.`;
      customRingtoneStatus.className = 'notice success';
      await refreshRingtoneSettings();
      refreshSoundSource();
    } catch (error) {
      customRingtoneStatus.textContent = error.message;
      customRingtoneStatus.className = 'notice error';
    } finally {
      ringtoneInput.value = '';
    }
  });
  $('#use-default-ringtone').addEventListener('click', async () => {
    try {
      await Reminder.useDefaultRingtone();
      await refreshRingtoneSettings();
      refreshSoundSource();
    } catch (error) {
      customRingtoneStatus.textContent = error.message;
      customRingtoneStatus.className = 'notice error';
    }
  });
  $('#remove-custom-ringtone').addEventListener('click', async () => {
    try {
      await Reminder.removeCustomRingtone();
      await refreshRingtoneSettings();
      refreshSoundSource();
    } catch (error) {
      customRingtoneStatus.textContent = error.message;
      customRingtoneStatus.className = 'notice error';
    }
  });
  refreshRingtoneSettings().catch(error => {
    customRingtoneStatus.textContent = error.message;
    customRingtoneStatus.className = 'notice error';
  });
  $('#test-reminder-sound').addEventListener('click', async () => {
    try {
      const result = await Reminder.testNotificationAndSound();
      notificationStatus.textContent = result.notificationMessage;
      soundStatus.textContent = result.soundMessage;
      refreshSoundSource();
    } catch (error) {
      soundStatus.textContent = `Suara tidak dapat diputar: ${error.message}`;
      soundStatus.className = 'notice sound-status error';
      refreshSoundSource();
    }
  });

  $('#export-data').addEventListener('click', async () => {
    try {
      const data = await DB.exportAllData();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `jadwalku-backup-${today()}.json`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      showMessage('Backup JadwalKu berhasil diunduh.');
    } catch (error) { showMessage(error.message, 'error'); }
  });

  $('#import-data').addEventListener('change', async event => {
    const input = event.target;
    const file = input.files[0];
    if (!file) return;
    try {
      const text = await file.text();
      const data = JSON.parse(text);
      if (!confirm('Data saat ini akan diganti dengan isi backup. Lanjutkan?')) return;
      await DB.importAllData(data);
      showMessage('Backup berhasil diimpor.');
    } catch (error) {
      showMessage(error.message || 'File backup tidak dapat diimpor.', 'error');
    } finally {
      input.value = '';
    }
  });

  $('#reset-data').addEventListener('click', async () => {
    if (!confirm('Reset semua jadwal, transaksi, tabungan, proyek, dan rekapan bulanan? Tindakan ini tidak dapat dibatalkan.')) return;
    try {
      await DB.resetAllData();
      showMessage('Database dan semua rekapan berhasil direset. JadwalKu siap digunakan dengan data kosong.');
    } catch (error) { showMessage(error.message, 'error'); }
  });

  await refreshNotificationStatus();
  await Reminder.start();
}).catch(error => DB.showError(error));

DB.ready().then(async () => {
  await Reminder.start();
  const form = $('#schedule-form');
  const sheet = $('#schedule-sheet');
  const sheetDescription = $('#schedule-sheet-description');
  const field = name => form.elements[name];
  const categoryNames = { kuliah: 'Kuliah', kerja: 'Kerja', bisnis: 'Bisnis', lainnya: 'Lainnya' };
  let selectedCategory = '';
  let selectedStatus = '';
  let editingId = null;
  const requestedCategory = new URLSearchParams(location.search).get('category');
  if (EVENT_CATEGORIES.includes(requestedCategory)) selectedCategory = requestedCategory;
  $('#schedule-date-filter').value = today();
  $('#schedule-date-label').textContent = new Date().toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

  function showMessage(text, type = '') {
    const message = $('#schedule-message');
    message.textContent = text;
    message.className = `form-message ${type}`;
  }

  function recheckReminders() {
    Reminder.check().catch(error => DB.showError(error));
  }

  function resetForm() {
    editingId = null;
    form.reset();
    field('date').value = today();
    field('reminderMinutes').value = '10';
    $('#schedule-sheet-title').textContent = 'Jadwal baru';
    sheetDescription.textContent = 'Isi detail agenda dan pengingatnya.';
    $('#schedule-delete').hidden = true;
    showMessage('');
  }

  function fillForm(item) {
    editingId = item.id;
    field('title').value = item.title;
    field('category').value = item.category;
    field('date').value = item.date;
    field('startTime').value = item.startTime;
    field('endTime').value = item.endTime || '';
    field('location').value = item.location || '';
    field('notes').value = item.notes || '';
    field('reminderMinutes').value = item.reminderMinutes === null ? '' : String(item.reminderMinutes);
    $('#schedule-sheet-title').textContent = 'Edit jadwal';
    sheetDescription.textContent = 'Perbarui detail agenda dan pengingatnya.';
    $('#schedule-delete').hidden = false;
    sheet.showModal();
  }

  async function openFromNote(noteId) {
    resetForm();
    if (!noteId) {
      sheetDescription.textContent = 'Catatan sumber tidak valid. Lengkapi jadwal secara manual.';
      showMessage('Catatan sumber tidak valid.', 'error');
      sheet.showModal();
      return;
    }

    const note = (await DB.getAll('notes')).find(item => item.id === noteId);
    if (!note) {
      sheetDescription.textContent = 'Catatan sumber tidak ditemukan. Lengkapi jadwal secara manual.';
      showMessage('Catatan tidak ditemukan. Catatan mungkin sudah dihapus.', 'error');
      sheet.showModal();
      return;
    }

    const categoryByTag = { Kuliah: 'kuliah', Kerja: 'kerja', Bisnis: 'bisnis' };
    const category = categoryByTag[note.tag] || 'lainnya';
    selectedCategory = category;
    field('title').value = note.title;
    field('category').value = category;
    field('notes').value = note.content;
    sheetDescription.textContent = 'Judul dan catatan sudah diisi. Pilih tanggal dan waktu.';
    showMessage('Lengkapi tanggal dan waktu sebelum menyimpan.');
    sheet.showModal();
  }

  function card(item) {
    const reminder = item.reminderMinutes == null
      ? '<span class="reminder-badge is-muted">Tanpa pengingat</span>'
      : `<span class="reminder-badge">${Number(item.reminderMinutes) === 0 ? 'Pengingat saat mulai' : `Pengingat ${escapeHTML(String(item.reminderMinutes))} menit`}</span>`;
    return `<article class="schedule-card${item.isDone ? ' is-done' : ''}">
      <div class="schedule-time">${escapeHTML(item.startTime)}${item.endTime ? `<br>– ${escapeHTML(item.endTime)}` : ''}</div>
      <div><h3 class="schedule-title">${escapeHTML(item.title)}</h3>
        <div class="schedule-meta"><span class="category-badge cat-${escapeHTML(item.category)}">${categoryNames[item.category] || 'Lainnya'}</span>
          <span>${escapeHTML(formatDate(item.date))}</span>${item.location ? `<span>${escapeHTML(item.location)}</span>` : ''}${reminder}</div>
        ${item.notes ? `<p class="schedule-notes">${escapeHTML(item.notes)}</p>` : ''}
      </div>
      <div class="schedule-actions">
        <button class="done-toggle" type="button" aria-label="${item.isDone ? 'Tandai belum selesai' : 'Tandai selesai'}" aria-pressed="${item.isDone}" data-toggle="${escapeHTML(item.id)}">${item.isDone ? '✓' : ''}</button>
        <button class="icon-action" type="button" data-edit="${escapeHTML(item.id)}" aria-label="Edit ${escapeHTML(item.title)}">Edit</button>
      </div>
    </article>`;
  }

  async function render() {
    const date = $('#schedule-date-filter').value;
    const [allSchedules, activeCycleId] = await Promise.all([
      DB.getAll('schedules'),
      DB.getCurrentCycleId()
    ]);
    const items = allSchedules.filter(item =>
      (!selectedCategory || item.category === selectedCategory) &&
      (!selectedStatus || item.isDone === (selectedStatus === 'done')) &&
      (!date || item.date === date) &&
      (date.slice(0, 7) !== today().slice(0, 7) || item.cycleId === activeCycleId)
    ).sort((a, b) => a.startTime.localeCompare(b.startTime));
    $('#schedule-count').textContent = `${items.length} agenda`;
    $('#schedule-list').innerHTML = items.map(card).join('')
      || `<div class="empty-state">
        <span class="empty-state-icon" aria-hidden="true">▦</span>
        <div class="empty-state-copy"><strong>Ruang untuk rencana baru</strong><p>Belum ada agenda di pilihan ini. Yuk, atur langkah berikutnya.</p></div>
        <button class="empty-state-action" type="button" data-open-sheet="schedule-sheet">Buat jadwal</button>
      </div>`;
    document.querySelectorAll('#category-filters [data-category]').forEach(button => {
      button.classList.toggle('active', button.dataset.category === selectedCategory);
      button.setAttribute('aria-pressed', String(button.dataset.category === selectedCategory));
    });
    document.querySelectorAll('#status-filters [data-status]').forEach(button => {
      button.classList.toggle('active', button.dataset.status === selectedStatus);
      button.setAttribute('aria-pressed', String(button.dataset.status === selectedStatus));
    });
  }

  document.addEventListener('app-sheet-open', event => {
    if (event.detail === 'schedule-sheet') resetForm();
  });
  sheet.addEventListener('close', resetForm);
  $('#category-filters').addEventListener('click', async event => {
    const button = event.target.closest('[data-category]');
    if (!button) return;
    selectedCategory = button.dataset.category;
    try { await render(); } catch (error) { DB.showError(error); }
  });
  $('#status-filters').addEventListener('click', async event => {
    const button = event.target.closest('[data-status]');
    if (!button) return;
    selectedStatus = button.dataset.status;
    try { await render(); } catch (error) { DB.showError(error); }
  });
  $('#schedule-date-filter').addEventListener('change', () => render().catch(error => DB.showError(error)));
  $('#schedule-list').addEventListener('click', async event => {
    const button = event.target.closest('button');
    if (!button) return;
    try {
      const item = (await DB.getAll('schedules')).find(record => record.id === (button.dataset.toggle || button.dataset.edit));
      if (!item) return;
      if (button.dataset.edit) {
        fillForm(item);
      } else {
        await DB.update('schedules', item.id, { isDone: !item.isDone });
        await render();
        recheckReminders();
      }
    } catch (error) { DB.showError(error); }
  });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const endTime = field('endTime').value;
    if (endTime && endTime < field('startTime').value) {
      showMessage('Jam selesai harus setelah jam mulai.', 'error');
      return;
    }
    const value = {
      title: field('title').value.trim(),
      category: field('category').value,
      date: field('date').value,
      startTime: field('startTime').value,
      endTime,
      location: field('location').value.trim(),
      notes: field('notes').value.trim(),
      reminderMinutes: field('reminderMinutes').value === '' ? null : Number(field('reminderMinutes').value)
    };
    try {
      if (editingId) await DB.update('schedules', editingId, value);
      else await DB.add('schedules', { ...value, isDone: false });
      sheet.close();
      await render();
      recheckReminders();
    } catch (error) { showMessage(error.message, 'error'); }
  });
  $('#schedule-delete').addEventListener('click', async () => {
    if (!editingId || !confirm('Hapus jadwal ini?')) return;
    try {
      await DB.delete('schedules', editingId);
      sheet.close();
      await render();
      recheckReminders();
    } catch (error) { showMessage(error.message, 'error'); }
  });

  const url = new URL(location.href);
  const hasNoteId = url.searchParams.has('fromNote');
  const noteId = url.searchParams.get('fromNote');
  if (hasNoteId) {
    url.searchParams.delete('fromNote');
    history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
    await openFromNote(noteId);
  } else if (location.hash === '#schedule-sheet') {
    resetForm();
    window.openAppSheet('schedule-sheet');
  }
  await render();
}).catch(error => DB.showError(error));

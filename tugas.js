DB.ready().then(async () => {
  await Reminder.start();
  const form = $('#task-form');
  const sheet = $('#task-sheet');
  const field = name => form.elements[name];
  const categoryNames = { kuliah: 'Kuliah', kerja: 'Kerja', bisnis: 'Bisnis', lainnya: 'Lainnya' };
  let selectedStatus = '';
  let selectedCategory = '';
  let editingId = null;
  field('dueDate').value = today();
  field('dueTime').value = '23:59';
  field('reminderMinutes').value = '10';

  function showMessage(text, type = '') {
    const message = $('#task-message');
    message.textContent = text;
    message.className = `form-message ${type}`;
  }

  function recheckReminders() {
    Reminder.check().catch(error => DB.showError(error));
  }

  function resetForm() {
    editingId = null;
    form.reset();
    field('dueDate').value = today();
    field('dueTime').value = '23:59';
    field('reminderMinutes').value = '10';
    $('#task-sheet-title').textContent = 'Tugas baru';
    $('#task-sheet-description').textContent = 'Catat detail dan tenggat pengumpulan.';
    $('#task-delete').hidden = true;
    showMessage('');
  }

  function openForEdit(task) {
    editingId = task.id;
    field('title').value = task.title;
    field('category').value = task.category;
    field('dueDate').value = task.dueDate;
    field('dueTime').value = task.dueTime;
    field('reminderMinutes').value = task.reminderMinutes == null ? '' : String(task.reminderMinutes);
    field('notes').value = task.notes;
    $('#task-sheet-title').textContent = 'Edit tugas';
    $('#task-sheet-description').textContent = 'Perbarui detail atau tenggat pengumpulan.';
    $('#task-delete').hidden = false;
    showMessage('');
    sheet.showModal();
  }

  function reminderLabel(minutes) {
    if (minutes === 0) return 'Pengingat saat tenggat';
    if (minutes % 1440 === 0) return `Pengingat ${minutes / 1440} hari`;
    if (minutes % 60 === 0) return `Pengingat ${minutes / 60} jam`;
    return `Pengingat ${minutes} menit`;
  }

  function taskCard(task) {
    const isDone = task.status === 'selesai';
    const reminder = task.reminderMinutes == null
      ? '<span class="reminder-badge is-muted">Tanpa pengingat</span>'
      : `<span class="reminder-badge">${escapeHTML(reminderLabel(task.reminderMinutes))}</span>`;
    return `<article class="schedule-card${isDone ? ' is-done' : ''}">
      <div class="schedule-time">${escapeHTML(formatDate(task.dueDate))}<br>${escapeHTML(task.dueTime)}</div>
      <div>
        <h3 class="schedule-title">${escapeHTML(task.title)}</h3>
        <div class="schedule-meta"><span class="category-badge cat-${escapeHTML(task.category)}">${categoryNames[task.category] || 'Lainnya'}</span><span class="status-pill${isDone ? ' done' : ' running'}">${isDone ? 'Selesai' : 'Belum dikerjakan'}</span>${reminder}</div>
        ${task.notes ? `<p class="schedule-notes">${escapeHTML(task.notes)}</p>` : ''}
        <div class="card-actions">
          <button class="icon-action" type="button" data-task-edit="${escapeHTML(task.id)}" aria-label="Edit ${escapeHTML(task.title)}">Edit</button>
          <button class="icon-action danger" type="button" data-task-delete="${escapeHTML(task.id)}" aria-label="Hapus ${escapeHTML(task.title)}">Hapus</button>
        </div>
      </div>
      <div class="schedule-actions"><button class="done-toggle" type="button" aria-label="${isDone ? 'Tandai belum dikerjakan' : 'Tandai selesai'}" aria-pressed="${isDone}" data-task-toggle="${escapeHTML(task.id)}">${isDone ? '✓' : ''}</button></div>
    </article>`;
  }

  async function render() {
    const tasks = await DB.getAll('tasks');
    const activeCount = tasks.filter(task => task.status === 'belum').length;
    const completedCount = tasks.length - activeCount;
    $('#task-summary').innerHTML = `<article class="summary-card stat-card--violet"><span>Belum dikerjakan</span><b>${activeCount}</b></article>
      <article class="summary-card stat-card--mint"><span>Selesai</span><b>${completedCount}</b></article>
      <article class="summary-card stat-card--blue"><span>Total tugas</span><b>${tasks.length}</b></article>`;

    const filtered = tasks.filter(task =>
      (!selectedStatus || task.status === selectedStatus) &&
      (!selectedCategory || task.category === selectedCategory)
    ).sort((a, b) => `${a.dueDate}T${a.dueTime}`.localeCompare(`${b.dueDate}T${b.dueTime}`));
    $('#task-count').textContent = `${filtered.length} tugas`;
    $('#task-list').innerHTML = filtered.map(taskCard).join('') || `<div class="empty-state">
      <span class="empty-state-icon" aria-hidden="true">✓</span>
      <div class="empty-state-copy"><strong>Belum ada tugas di sini</strong><p>Tambahkan tugas dan tenggatnya agar lebih mudah dipantau.</p></div>
      <button class="empty-state-action" type="button" data-open-sheet="task-sheet">Tambah tugas</button>
    </div>`;
    document.querySelectorAll('#task-status-filters [data-status]').forEach(button => {
      button.classList.toggle('active', button.dataset.status === selectedStatus);
      button.setAttribute('aria-pressed', String(button.dataset.status === selectedStatus));
    });
  }

  document.addEventListener('app-sheet-open', event => {
    if (event.detail === 'task-sheet') resetForm();
  });
  sheet.addEventListener('close', resetForm);
  $('#task-status-filters').addEventListener('click', async event => {
    const button = event.target.closest('[data-status]');
    if (!button) return;
    selectedStatus = button.dataset.status;
    try { await render(); } catch (error) { DB.showError(error); }
  });
  $('#task-category-filter').addEventListener('change', event => {
    selectedCategory = event.target.value;
    render().catch(error => DB.showError(error));
  });
  $('#task-list').addEventListener('click', async event => {
    const button = event.target.closest('button');
    if (!button) return;
    const id = button.dataset.taskToggle || button.dataset.taskEdit || button.dataset.taskDelete;
    if (!id) return;
    try {
      const task = (await DB.getAll('tasks')).find(item => item.id === id);
      if (!task) return;
      if (button.dataset.taskEdit) {
        openForEdit(task);
      } else if (button.dataset.taskDelete) {
        if (confirm(`Hapus tugas "${task.title}"?`)) {
          await DB.delete('tasks', task.id);
          await render();
          recheckReminders();
        }
      } else {
        await DB.update('tasks', task.id, { status: task.status === 'selesai' ? 'belum' : 'selesai' });
        await render();
        recheckReminders();
      }
    } catch (error) { DB.showError(error); }
  });
  $('#task-delete').addEventListener('click', async () => {
    if (!editingId || !confirm('Hapus tugas ini?')) return;
    try {
      await DB.delete('tasks', editingId);
      sheet.close();
      await render();
      recheckReminders();
    } catch (error) { showMessage(error.message, 'error'); }
  });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const title = field('title').value.trim();
    const dueDate = field('dueDate').value;
    const dueTime = field('dueTime').value;
    if (!title || !dueDate || !dueTime) {
      showMessage('Lengkapi judul, tanggal, dan waktu pengumpulan.', 'error');
      return;
    }
    const task = {
      title,
      category: field('category').value,
      notes: field('notes').value.trim(),
      dueDate,
      dueTime,
      reminderMinutes: field('reminderMinutes').value === '' ? null : Number(field('reminderMinutes').value)
    };
    try {
      if (editingId) await DB.update('tasks', editingId, task);
      else await DB.add('tasks', { ...task, status: 'belum' });
      sheet.close();
      await render();
      recheckReminders();
    } catch (error) { showMessage(error.message, 'error'); }
  });

  await render();
}).catch(error => DB.showError(error));

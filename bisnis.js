DB.ready().then(async () => {
  await Reminder.start();
  const scheduleForm = $('#business-schedule-form');
  const projectForm = $('#project-form');
  const transactionForm = $('#business-transaction-form');
  const scheduleSheet = $('#business-schedule-sheet');
  const projectSheet = $('#business-project-sheet');
  const transactionSheet = $('#business-transaction-sheet');
  const scheduleField = name => scheduleForm.elements[name];
  const projectField = name => projectForm.elements[name];
  const transactionField = name => transactionForm.elements[name];
  let editingScheduleId = null;
  let editingProjectId = null;
  let editingTransactionId = null;

  function showMessage(id, text, type = '') {
    const message = $(id);
    message.textContent = text;
    message.className = `form-message ${type}`;
  }

  function resetScheduleForm() {
    editingScheduleId = null;
    scheduleForm.reset();
    scheduleField('date').value = today();
    scheduleField('reminderMinutes').value = '10';
    $('#business-schedule-title').textContent = 'Agenda bisnis';
    $('#business-schedule-delete').hidden = true;
    showMessage('#business-schedule-message', '');
  }

  function resetProjectForm() {
    editingProjectId = null;
    projectForm.reset();
    projectField('status').value = 'berjalan';
    projectField('progress').value = '0';
    projectField('income').value = '0';
    projectField('expense').value = '0';
    $('#project-sheet-title').textContent = 'Proyek baru';
    $('#project-delete').hidden = true;
    showMessage('#project-message', '');
  }

  function resetTransactionForm() {
    editingTransactionId = null;
    transactionForm.reset();
    transactionField('date').value = today();
    $('#business-transaction-title').textContent = 'Catat kas bisnis';
    $('#business-transaction-delete').hidden = true;
    showMessage('#business-transaction-message', '');
  }

  function openSchedule(item) {
    editingScheduleId = item.id;
    scheduleField('title').value = item.title;
    scheduleField('date').value = item.date;
    scheduleField('startTime').value = item.startTime;
    scheduleField('endTime').value = item.endTime || '';
    scheduleField('location').value = item.location || '';
    scheduleField('notes').value = item.notes || '';
    scheduleField('reminderMinutes').value = item.reminderMinutes === null ? '' : String(item.reminderMinutes);
    $('#business-schedule-title').textContent = 'Edit agenda bisnis';
    $('#business-schedule-delete').hidden = false;
    scheduleSheet.showModal();
  }

  function openProject(item) {
    editingProjectId = item.id;
    projectField('projectName').value = item.projectName;
    projectField('clientOrType').value = item.clientOrType;
    projectField('status').value = item.status;
    projectField('progress').value = item.progress;
    projectField('deadline').value = item.deadline || '';
    projectField('income').value = item.income;
    projectField('expense').value = item.expense;
    projectField('notes').value = item.notes || '';
    $('#project-sheet-title').textContent = 'Edit proyek';
    $('#project-delete').hidden = false;
    projectSheet.showModal();
  }

  function openTransaction(item) {
    editingTransactionId = item.id;
    transactionField('type').value = item.type;
    transactionField('category').value = item.category;
    transactionField('amount').value = item.amount;
    transactionField('date').value = item.date;
    transactionField('note').value = item.note || '';
    $('#business-transaction-title').textContent = 'Edit catatan kas';
    $('#business-transaction-delete').hidden = false;
    transactionSheet.showModal();
  }

  async function render() {
    const [schedules, projects] = await Promise.all([
      DB.getAll('schedules'),
      DB.getAll('business_projects')
    ]);
    const activeTransactions = await DB.getCurrentAll('transactions');
    const businessTransactions = activeTransactions.filter(item => item.scope === 'bisnis');
    const income = businessTransactions.filter(item => item.type === 'income').reduce((sum, item) => sum + item.amount, 0);
    const expense = businessTransactions.filter(item => item.type === 'expense').reduce((sum, item) => sum + item.amount, 0);
    const activeProjects = projects.filter(item => item.status !== 'selesai').length;
    $('#business-summary').innerHTML = `<article class="summary-card stat-card--mint"><span>Pemasukan bisnis</span><b class="positive">${formatMoney(income)}</b></article>
      <article class="summary-card stat-card--coral"><span>Pengeluaran bisnis</span><b class="negative">${formatMoney(expense)}</b></article>
      <article class="summary-card stat-card--peach"><span>Laba bersih</span><b class="${income - expense < 0 ? 'negative' : 'positive'}">${formatMoney(income - expense)}</b></article>
      <article class="summary-card stat-card--blue"><span>Proyek aktif</span><b>${activeProjects}</b></article>`;

    const activeCycleId = await DB.getCurrentCycleId();
    const activePeriod = today().slice(0, 7);
    const businessSchedules = schedules.filter(item =>
      item.category === 'bisnis' &&
      (item.date.slice(0, 7) > activePeriod ||
        (item.date.slice(0, 7) === activePeriod && item.cycleId === activeCycleId))
    )
      .sort((a, b) => `${a.date}${a.startTime}`.localeCompare(`${b.date}${b.startTime}`));
    $('#business-schedules').innerHTML = businessSchedules.map(item => `<article class="schedule-card${item.isDone ? ' is-done' : ''}">
      <div class="schedule-time">${escapeHTML(item.startTime)}${item.endTime ? `<br>– ${escapeHTML(item.endTime)}` : ''}</div>
      <div><h3 class="schedule-title">${escapeHTML(item.title)}</h3>
        <div class="schedule-meta"><span>${escapeHTML(formatDate(item.date))}</span>${item.location ? `<span>${escapeHTML(item.location)}</span>` : ''}</div>
        ${item.notes ? `<p class="schedule-notes">${escapeHTML(item.notes)}</p>` : ''}
      </div>
      <div class="schedule-actions"><button class="done-toggle" type="button" aria-label="${item.isDone ? 'Tandai belum selesai' : 'Tandai selesai'}" aria-pressed="${item.isDone}" data-schedule-toggle="${escapeHTML(item.id)}">${item.isDone ? '✓' : ''}</button>
        <button class="icon-action" type="button" data-schedule-edit="${escapeHTML(item.id)}" aria-label="Edit agenda">Edit</button></div>
    </article>`).join('') || `<div class="empty-state">
      <span class="empty-state-icon" aria-hidden="true">◇</span>
      <div class="empty-state-copy"><strong>Siap untuk peluang berikutnya?</strong><p>Tambahkan agenda bisnis agar pekerjaanmu tetap terarah.</p></div>
      <button class="empty-state-action" type="button" data-open-sheet="business-schedule-sheet">Buat agenda</button>
    </div>`;

    $('#project-list').innerHTML = projects.slice().sort((a, b) => a.status === 'selesai' ? 1 : b.status === 'selesai' ? -1 : a.projectName.localeCompare(b.projectName)).map(item => {
      const status = item.status === 'selesai' ? 'Selesai' : item.status === 'tertunda' ? 'Tertunda' : 'Berjalan';
      const statusClass = item.status === 'selesai' ? 'done' : item.status === 'berjalan' ? 'running' : '';
      return `<article class="project-card">
        <div class="project-head"><h3>${escapeHTML(item.projectName)}</h3><span class="status-pill ${statusClass}">${status}</span></div>
        <p class="schedule-notes">${escapeHTML(item.clientOrType)}${item.deadline ? ` · Tenggat ${escapeHTML(formatDate(item.deadline))}` : ''}</p>
        <div class="goal-progress" role="progressbar" aria-label="Progres ${escapeHTML(item.projectName)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${item.progress}"><span style="width:${item.progress}%"></span></div>
        <div class="goal-meta"><span>Progres ${item.progress}%</span><span>Laba proyek ${formatMoney(item.income - item.expense)}</span></div>
        ${item.notes ? `<p class="schedule-notes">${escapeHTML(item.notes)}</p>` : ''}
        <div class="card-actions"><button class="secondary-button" type="button" data-project-edit="${escapeHTML(item.id)}">Edit proyek</button></div>
      </article>`;
    }).join('') || `<div class="empty-state">
      <span class="empty-state-icon" aria-hidden="true">✦</span>
      <div class="empty-state-copy"><strong>Setiap proyek hebat dimulai dari ide</strong><p>Buat proyek untuk memantau progres dan hasilnya.</p></div>
      <button class="empty-state-action" type="button" data-open-sheet="business-project-sheet">Buat proyek</button>
    </div>`;

    $('#business-transactions').innerHTML = businessTransactions.slice().sort((a, b) => `${b.date}${b.updatedAt}`.localeCompare(`${a.date}${a.updatedAt}`)).map(item => `<article class="transaction-card">
      <span class="transaction-icon transaction-icon--${item.type}">${item.type === 'income' ? '＋' : '−'}</span>
      <div class="transaction-copy"><b>${escapeHTML(item.category)}</b><small><span class="transaction-type-badge${item.type === 'expense' ? ' is-expense' : ''}">${item.type === 'income' ? 'Pemasukan' : 'Pengeluaran'}</span>${escapeHTML(formatDate(item.date))}${item.note ? ` · ${escapeHTML(item.note)}` : ''}</small></div>
      <strong class="transaction-amount ${item.type === 'income' ? 'positive' : 'negative'}">${item.type === 'income' ? '+' : '−'}${formatMoney(item.amount)}</strong>
      <button class="icon-action" type="button" data-transaction-edit="${escapeHTML(item.id)}" aria-label="Edit transaksi">⋯</button>
    </article>`).join('') || `<div class="empty-state">
      <span class="empty-state-icon" aria-hidden="true">＋</span>
      <div class="empty-state-copy"><strong>Catat arus kas bisnismu</strong><p>Rekam pemasukan dan biaya agar semuanya mudah dipantau.</p></div>
      <button class="empty-state-action" type="button" data-open-sheet="business-transaction-sheet">Catat kas</button>
    </div>`;
  }

  document.addEventListener('app-sheet-open', event => {
    if (event.detail === 'business-schedule-sheet') resetScheduleForm();
    if (event.detail === 'business-project-sheet') resetProjectForm();
    if (event.detail === 'business-transaction-sheet') resetTransactionForm();
  });
  scheduleSheet.addEventListener('close', resetScheduleForm);
  projectSheet.addEventListener('close', resetProjectForm);
  transactionSheet.addEventListener('close', resetTransactionForm);

  scheduleForm.addEventListener('submit', async event => {
    event.preventDefault();
    const endTime = scheduleField('endTime').value;
    if (endTime && endTime < scheduleField('startTime').value) {
      showMessage('#business-schedule-message', 'Jam selesai harus setelah jam mulai.', 'error');
      return;
    }
    const value = {
      title: scheduleField('title').value.trim(),
      category: 'bisnis',
      date: scheduleField('date').value,
      startTime: scheduleField('startTime').value,
      endTime,
      location: scheduleField('location').value.trim(),
      notes: scheduleField('notes').value.trim(),
      reminderMinutes: scheduleField('reminderMinutes').value === '' ? null : Number(scheduleField('reminderMinutes').value)
    };
    try {
      if (editingScheduleId) await DB.update('schedules', editingScheduleId, value);
      else await DB.add('schedules', { ...value, isDone: false });
      scheduleSheet.close();
      await render();
    } catch (error) { showMessage('#business-schedule-message', error.message, 'error'); }
  });

  projectForm.addEventListener('submit', async event => {
    event.preventDefault();
    const income = Number(projectField('income').value);
    const expense = Number(projectField('expense').value);
    const progress = Number(projectField('progress').value);
    const value = {
      projectName: projectField('projectName').value.trim(),
      clientOrType: projectField('clientOrType').value.trim(),
      status: projectField('status').value,
      progress: projectField('status').value === 'selesai' ? 100 : Math.max(0, Math.min(100, progress)),
      deadline: projectField('deadline').value,
      income,
      expense,
      notes: projectField('notes').value.trim()
    };
    try {
      if (editingProjectId) await DB.update('business_projects', editingProjectId, value);
      else await DB.add('business_projects', value);
      projectSheet.close();
      await render();
    } catch (error) { showMessage('#project-message', error.message, 'error'); }
  });

  transactionForm.addEventListener('submit', async event => {
    event.preventDefault();
    const value = {
      type: transactionField('type').value,
      scope: 'bisnis',
      category: transactionField('category').value.trim(),
      amount: Number(transactionField('amount').value),
      date: transactionField('date').value,
      note: transactionField('note').value.trim()
    };
    try {
      if (editingTransactionId) await DB.update('transactions', editingTransactionId, value);
      else await DB.add('transactions', value);
      transactionSheet.close();
      await render();
    } catch (error) { showMessage('#business-transaction-message', error.message, 'error'); }
  });

  $('#business-schedules').addEventListener('click', async event => {
    const button = event.target.closest('button');
    if (!button) return;
    try {
      const item = (await DB.getAll('schedules')).find(record => record.id === (button.dataset.scheduleToggle || button.dataset.scheduleEdit));
      if (!item) return;
      if (button.dataset.scheduleEdit) openSchedule(item);
      else {
        await DB.update('schedules', item.id, { isDone: !item.isDone });
        await render();
      }
    } catch (error) { DB.showError(error); }
  });

  $('#project-list').addEventListener('click', async event => {
    const button = event.target.closest('[data-project-edit]');
    if (!button) return;
    try {
      const item = (await DB.getAll('business_projects')).find(record => record.id === button.dataset.projectEdit);
      if (item) openProject(item);
    } catch (error) { DB.showError(error); }
  });

  $('#business-transactions').addEventListener('click', async event => {
    const button = event.target.closest('[data-transaction-edit]');
    if (!button) return;
    try {
      const item = (await DB.getAll('transactions')).find(record => record.id === button.dataset.transactionEdit);
      if (item) openTransaction(item);
    } catch (error) { DB.showError(error); }
  });

  $('#business-schedule-delete').addEventListener('click', async () => {
    if (!editingScheduleId || !confirm('Hapus agenda bisnis ini?')) return;
    try {
      await DB.delete('schedules', editingScheduleId);
      scheduleSheet.close();
      await render();
    } catch (error) { showMessage('#business-schedule-message', error.message, 'error'); }
  });
  $('#project-delete').addEventListener('click', async () => {
    if (!editingProjectId || !confirm('Hapus proyek ini?')) return;
    try {
      await DB.delete('business_projects', editingProjectId);
      projectSheet.close();
      await render();
    } catch (error) { showMessage('#project-message', error.message, 'error'); }
  });
  $('#business-transaction-delete').addEventListener('click', async () => {
    if (!editingTransactionId || !confirm('Hapus catatan kas ini?')) return;
    try {
      await DB.delete('transactions', editingTransactionId);
      transactionSheet.close();
      await render();
    } catch (error) { showMessage('#business-transaction-message', error.message, 'error'); }
  });

  await render();
}).catch(error => DB.showError(error));

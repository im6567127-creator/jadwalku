DB.ready().then(async () => {
  await Reminder.start();
  const form = $('#finance-form');
  const sheet = $('#finance-sheet');
  const field = name => form.elements[name];
  const goalForm = $('#goal-form');
  const mutationForm = $('#mutation-form');
  const goalSheet = $('#goal-sheet');
  const mutationSheet = $('#mutation-sheet');
  let financeView = 'transaksi';
  let editingId = null;
  $('#finance-month').value = today().slice(0, 7);

  function showMessage(text, type = '') {
    const message = $('#finance-message');
    message.textContent = text;
    message.className = `form-message ${type}`;
  }

  function resetForm() {
    editingId = null;
    form.reset();
    field('date').value = today();
    $('#finance-sheet-title').textContent = 'Transaksi baru';
    $('#finance-delete').hidden = true;
    showMessage('');
  }

  function openForEdit(item) {
    editingId = item.id;
    field('type').value = item.type;
    field('category').value = item.category;
    field('amount').value = item.amount;
    field('date').value = item.date;
    field('note').value = item.note || '';
    $('#finance-sheet-title').textContent = 'Edit transaksi';
    $('#finance-delete').hidden = false;
    sheet.showModal();
  }

  function setView(view, updateHash = false) {
    financeView = view === 'tabungan' ? 'tabungan' : 'transaksi';
    document.querySelectorAll('[data-finance-tab]').forEach(button => {
      const active = button.dataset.financeTab === financeView;
      button.classList.toggle('active', active);
      button.setAttribute('aria-selected', String(active));
    });
    document.querySelectorAll('[data-finance-panel]').forEach(panel => {
      panel.hidden = panel.dataset.financePanel !== financeView;
    });
    const addButton = $('#finance-add-button');
    addButton.dataset.openSheet = financeView === 'tabungan' ? 'goal-sheet' : 'finance-sheet';
    addButton.setAttribute('aria-label', financeView === 'tabungan' ? 'Buat target tabungan' : 'Tambah transaksi');
    if (updateHash) history.replaceState(null, '', `#${financeView}`);
  }

  function showSavingsConfirmation(text) {
    const confirmation = $('#savings-confirmation');
    confirmation.textContent = text;
    confirmation.hidden = false;
  }

  function showSavingsMessage(id, text, type = '') {
    const message = $(id);
    message.textContent = text;
    message.className = `form-message ${type}`;
  }

  function resetGoalForm() {
    goalForm.reset();
    showSavingsMessage('#goal-message', '');
  }

  function resetMutationForm() {
    mutationForm.reset();
    mutationForm.elements.date.value = today();
    showSavingsMessage('#mutation-message', '');
  }

  function openMutation(goal, type = 'deposit') {
    resetMutationForm();
    mutationForm.elements.savingsId.value = goal.id;
    mutationForm.elements.type.value = type;
    $('#mutation-goal-name').textContent = goal.goalName;
    mutationSheet.showModal();
  }

  async function renderSavings() {
    const goals = await DB.getAll('savings');
    const currentTotal = goals.reduce((sum, item) => sum + item.currentAmount, 0);
    const targetTotal = goals.reduce((sum, item) => sum + item.targetAmount, 0);
    $('#savings-summary').innerHTML = `<article class="summary-card stat-card--mint"><span>Sudah terkumpul</span><b>${formatMoney(currentTotal)}</b></article>
      <article class="summary-card stat-card--peach"><span>Total target</span><b>${formatMoney(targetTotal)}</b></article>
      <article class="summary-card stat-card--violet"><span>Target tercapai</span><b>${targetTotal ? `${Math.round(currentTotal / targetTotal * 100)}%` : '0%'}</b></article>`;
    $('#goal-list').innerHTML = goals.map(goal => {
      const progress = goal.targetAmount ? Math.min(100, Math.round(goal.currentAmount / goal.targetAmount * 100)) : 0;
      const latest = goal.mutations.slice().sort((a, b) => b.date.localeCompare(a.date)).slice(0, 3);
      return `<article class="goal-card">
        <div class="goal-head"><h3>${escapeHTML(goal.goalName)}</h3><span class="category-badge">${progress}%</span></div>
        <div class="goal-progress" role="progressbar" aria-label="Progres ${escapeHTML(goal.goalName)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${progress}"><span style="width:${progress}%"></span></div>
        <div class="goal-meta"><span>${formatMoney(goal.currentAmount)} terkumpul</span><span>${formatMoney(goal.targetAmount)}</span></div>
        ${latest.length ? `<div class="schedule-notes">${latest.map(item => `${item.type === 'deposit' ? 'Setor' : 'Tarik'} ${formatMoney(item.amount)} · ${escapeHTML(formatDate(item.date))}`).join('<br>')}</div>` : ''}
        <div class="card-actions"><button class="secondary-button" type="button" data-mutation="${escapeHTML(goal.id)}" data-mutation-type="deposit">＋ Setor</button>
          <button class="secondary-button" type="button" data-mutation="${escapeHTML(goal.id)}" data-mutation-type="withdraw">− Tarik</button>
          <button class="icon-action danger" type="button" data-delete="${escapeHTML(goal.id)}">Hapus</button></div>
      </article>`;
    }).join('') || `<div class="empty-state">
      <span class="empty-state-icon" aria-hidden="true">◎</span>
      <div class="empty-state-copy"><strong>Setiap tujuan berawal dari niat</strong><p>Tentukan target pertamamu dan kumpulkan sedikit demi sedikit.</p></div>
      <button class="empty-state-action" type="button" data-open-sheet="goal-sheet">Buat target</button>
    </div>`;
  }

  async function render() {
    const [allTransactions, activeTransactions] = await Promise.all([
      DB.getAll('transactions'),
      DB.getCurrentAll('transactions')
    ]);
    const transactions = activeTransactions.filter(item => item.scope === 'pribadi');
    const income = transactions.filter(item => item.type === 'income').reduce((sum, item) => sum + item.amount, 0);
    const expense = transactions.filter(item => item.type === 'expense').reduce((sum, item) => sum + item.amount, 0);
    $('#finance-summary').innerHTML = `<article class="summary-card stat-card--violet"><span>Saldo</span><b>${formatMoney(income - expense)}</b></article>
      <article class="summary-card stat-card--mint"><span>Pemasukan</span><b class="positive">${formatMoney(income)}</b></article>
      <article class="summary-card stat-card--coral"><span>Pengeluaran</span><b class="negative">${formatMoney(expense)}</b></article>`;
    const month = $('#finance-month').value;
    const type = $('#finance-type-filter').value;
    const monthTransactions = month === today().slice(0, 7)
      ? transactions
      : allTransactions.filter(item => item.scope === 'pribadi');
    const filtered = monthTransactions.filter(item =>
      (!month || item.date.startsWith(month)) && (!type || item.type === type)
    ).sort((a, b) => `${b.date}${b.updatedAt}`.localeCompare(`${a.date}${a.updatedAt}`));
    $('#finance-list').innerHTML = filtered.map(item => `<article class="transaction-card">
      <span class="transaction-icon transaction-icon--${item.type}">${item.type === 'income' ? '＋' : '−'}</span>
      <div class="transaction-copy"><b>${escapeHTML(item.category)}</b><small><span class="transaction-type-badge${item.type === 'expense' ? ' is-expense' : ''}">${item.type === 'income' ? 'Pemasukan' : 'Pengeluaran'}</span>${escapeHTML(formatDate(item.date))}${item.note ? ` · ${escapeHTML(item.note)}` : ''}</small></div>
      <strong class="transaction-amount ${item.type === 'income' ? 'positive' : 'negative'}">${item.type === 'income' ? '+' : '−'}${formatMoney(item.amount)}</strong>
      <button class="icon-action" type="button" data-edit="${escapeHTML(item.id)}" aria-label="Edit transaksi">⋯</button>
    </article>`).join('') || `<div class="empty-state">
      <span class="empty-state-icon" aria-hidden="true">↗</span>
      <div class="empty-state-copy"><strong>Catatan uangmu dimulai di sini</strong><p>Tambah transaksi untuk mulai melihat alur keuanganmu.</p></div>
      <button class="empty-state-action" type="button" data-open-sheet="finance-sheet">Catat transaksi</button>
    </div>`;
  }

  document.addEventListener('app-sheet-open', event => {
    if (event.detail === 'finance-sheet') resetForm();
    if (event.detail === 'goal-sheet') resetGoalForm();
    if (event.detail === 'mutation-sheet') resetMutationForm();
  });
  sheet.addEventListener('close', resetForm);
  goalSheet.addEventListener('close', resetGoalForm);
  mutationSheet.addEventListener('close', resetMutationForm);
  document.querySelector('.quick-filter[role="tablist"]').addEventListener('click', event => {
    const button = event.target.closest('[data-finance-tab]');
    if (button) setView(button.dataset.financeTab, true);
  });
  window.addEventListener('hashchange', () => {
    if (['#tabungan', '#goal-sheet', '#mutation-sheet'].includes(location.hash)) setView('tabungan');
    else if (['#transaksi', '#finance-sheet'].includes(location.hash)) setView('transaksi');
  });
  setView(['#tabungan', '#goal-sheet', '#mutation-sheet'].includes(location.hash) ? 'tabungan' : 'transaksi');
  ['finance-month', 'finance-type-filter'].forEach(id => {
    $(`#${id}`).addEventListener('change', () => render().catch(error => DB.showError(error)));
  });
  $('#finance-list').addEventListener('click', async event => {
    const button = event.target.closest('[data-edit]');
    if (!button) return;
    try {
      const item = (await DB.getAll('transactions')).find(record => record.id === button.dataset.edit);
      if (item) openForEdit(item);
    } catch (error) { DB.showError(error); }
  });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const amount = Number(field('amount').value);
    if (!Number.isFinite(amount) || amount <= 0) return;
    const value = {
      type: field('type').value,
      scope: 'pribadi',
      category: field('category').value.trim(),
      amount,
      date: field('date').value,
      note: field('note').value.trim()
    };
    try {
      if (editingId) await DB.update('transactions', editingId, value);
      else await DB.add('transactions', value);
      sheet.close();
      await render();
    } catch (error) { showMessage(error.message, 'error'); }
  });
  $('#finance-delete').addEventListener('click', async () => {
    if (!editingId || !confirm('Hapus transaksi ini?')) return;
    try {
      await DB.delete('transactions', editingId);
      sheet.close();
      await render();
    } catch (error) { showMessage(error.message, 'error'); }
  });

  $('#goal-list').addEventListener('click', async event => {
    const mutationButton = event.target.closest('[data-mutation]');
    const deleteButton = event.target.closest('[data-delete]');
    if (!mutationButton && !deleteButton) return;
    try {
      const goals = await DB.getAll('savings');
      if (mutationButton) {
        const goal = goals.find(item => item.id === mutationButton.dataset.mutation);
        if (goal) openMutation(goal, mutationButton.dataset.mutationType);
      } else {
        const goal = goals.find(item => item.id === deleteButton.dataset.delete);
        if (goal && confirm(`Hapus target "${goal.goalName}" dan semua mutasinya?`)) {
          await DB.delete('savings', goal.id);
          await renderSavings();
        }
      }
    } catch (error) { DB.showError(error); }
  });

  goalForm.addEventListener('submit', async event => {
    event.preventDefault();
    const goalName = goalForm.elements.goalName.value.trim();
    const targetAmount = Number(goalForm.elements.targetAmount.value);
    if (!goalName || !Number.isFinite(targetAmount) || targetAmount <= 0) return;
    try {
      await DB.add('savings', { goalName, targetAmount, currentAmount: 0, mutations: [] });
      goalSheet.close();
      await renderSavings();
    } catch (error) { showSavingsMessage('#goal-message', error.message, 'error'); }
  });

  mutationForm.addEventListener('submit', async event => {
    event.preventDefault();
    const amount = Number(mutationForm.elements.amount.value);
    if (!Number.isFinite(amount) || amount <= 0) return;
    try {
      const goals = await DB.getAll('savings');
      const goal = goals.find(item => item.id === mutationForm.elements.savingsId.value);
      if (!goal) throw new Error('Target tabungan tidak ditemukan.');
      const type = mutationForm.elements.type.value;
      if (type === 'withdraw' && amount > goal.currentAmount) {
        showSavingsMessage('#mutation-message', `Saldo target hanya ${formatMoney(goal.currentAmount)}.`, 'error');
        return;
      }
      const mutation = {
        id: makeId(),
        type,
        amount,
        date: mutationForm.elements.date.value,
        note: mutationForm.elements.note.value.trim()
      };
      const nextAmount = goal.currentAmount + (type === 'deposit' ? amount : -amount);
      await DB.update('savings', goal.id, { currentAmount: nextAmount, mutations: [...goal.mutations, mutation] });
      mutationSheet.close();
      await renderSavings();
      showSavingsConfirmation(`${type === 'deposit' ? 'Setoran' : 'Penarikan'} ${formatMoney(amount)} berhasil dicatat untuk "${goal.goalName}".`);
    } catch (error) { showSavingsMessage('#mutation-message', error.message, 'error'); }
  });

  if (location.hash === '#finance-sheet') {
    resetForm();
    window.openAppSheet('finance-sheet');
  }
  if (location.hash === '#goal-sheet') resetGoalForm();
  await Promise.all([render(), renderSavings()]);
}).catch(error => DB.showError(error));

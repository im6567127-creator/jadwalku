DB.ready().then(async () => {
  await Reminder.start();
  const goalForm = $('#goal-form');
  const mutationForm = $('#mutation-form');
  const goalSheet = $('#goal-sheet');
  const mutationSheet = $('#mutation-sheet');

  function showConfirmation(text) {
    const confirmation = $('#savings-confirmation');
    confirmation.textContent = text;
    confirmation.hidden = false;
  }

  function showMessage(id, text, type = '') {
    const message = $(id);
    message.textContent = text;
    message.className = `form-message ${type}`;
  }

  function resetGoalForm() {
    goalForm.reset();
    showMessage('#goal-message', '');
  }

  function resetMutationForm() {
    mutationForm.reset();
    mutationForm.elements.date.value = today();
    showMessage('#mutation-message', '');
  }

  async function render() {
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

  function openMutation(goal, type = 'deposit') {
    resetMutationForm();
    mutationForm.elements.savingsId.value = goal.id;
    mutationForm.elements.type.value = type;
    $('#mutation-goal-name').textContent = goal.goalName;
    mutationSheet.showModal();
  }

  document.addEventListener('app-sheet-open', event => {
    if (event.detail === 'goal-sheet') resetGoalForm();
    if (event.detail === 'mutation-sheet') resetMutationForm();
  });
  goalSheet.addEventListener('close', resetGoalForm);
  mutationSheet.addEventListener('close', resetMutationForm);

  $('#goal-list').addEventListener('click', async event => {
    const mutationButton = event.target.closest('[data-mutation]');
    const deleteButton = event.target.closest('[data-delete]');
    try {
      const goals = await DB.getAll('savings');
      if (mutationButton) {
        const goal = goals.find(item => item.id === mutationButton.dataset.mutation);
        if (goal) openMutation(goal, mutationButton.dataset.mutationType);
      } else if (deleteButton) {
        const goal = goals.find(item => item.id === deleteButton.dataset.delete);
        if (goal && confirm(`Hapus target "${goal.goalName}" dan semua mutasinya?`)) {
          await DB.delete('savings', goal.id);
          await render();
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
      await render();
    } catch (error) { showMessage('#goal-message', error.message, 'error'); }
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
        showMessage('#mutation-message', `Saldo target hanya ${formatMoney(goal.currentAmount)}.`, 'error');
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
      await render();
      showConfirmation(`${type === 'deposit' ? 'Setoran' : 'Penarikan'} ${formatMoney(amount)} berhasil dicatat untuk "${goal.goalName}".`);
    } catch (error) { showMessage('#mutation-message', error.message, 'error'); }
  });

  if (location.hash === '#goal-sheet') {
    resetGoalForm();
    window.openAppSheet('goal-sheet');
  }
  await render();
}).catch(error => DB.showError(error));

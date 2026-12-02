(() => {
  const root = document.querySelector('[data-recap]');
  if (!root) return;

  const yearInput = root.querySelector('[data-recap-year]');
  const totalNode = root.querySelector('[data-recap-total]');
  const monthsNode = root.querySelector('[data-recap-months]');
  const messageNode = root.querySelector('[data-recap-message]');
  const closeButton = root.querySelector('[data-close-month]');
  yearInput.value = today().slice(0, 4);

  function summaryCard(label, value, category) {
    return `<article class="summary-card ${category}"><span>${label}</span><b>${value}</b></article>`;
  }

  async function render() {
    const report = await DB.getYearlyRecap(yearInput.value);
    const total = report.total;
    totalNode.innerHTML = [
      summaryCard('Pemasukan', formatMoney(total.income), 'metric-income'),
      summaryCard('Pengeluaran', formatMoney(total.expense), 'metric-expense'),
      summaryCard('Saldo bersih', formatMoney(total.net), 'metric-balance'),
      summaryCard('Tabungan bersih', formatMoney(total.savings), 'metric-savings'),
      summaryCard('Total mutasi tabungan', formatMoney(total.savingsMovements), 'metric-movement'),
      summaryCard('Pemasukan bisnis', formatMoney(total.businessIncome), 'metric-income'),
      summaryCard('Pengeluaran bisnis', formatMoney(total.businessExpense), 'metric-expense'),
      summaryCard('Laba bisnis', formatMoney(total.businessProfit), 'metric-profit'),
      summaryCard('Jadwal selesai', String(total.completedSchedules), 'metric-schedule')
    ].join('');
    monthsNode.innerHTML = report.monthly.map(item => {
      const monthName = new Date(Number(item.year), Number(item.month) - 1, 1)
        .toLocaleDateString('id-ID', { month: 'long' });
      const status = item.active ? 'Aktif' : item.archived ? 'Diarsipkan' : 'Belum ada data';
      return `<article class="month-recap">
        <div class="month-recap-head"><h3>${monthName}</h3><span class="status-pill ${item.active ? 'running' : item.archived ? 'done' : ''}">${status}</span></div>
        <div class="month-recap-values">
          <span><small>Pemasukan</small><b>${formatMoney(item.summary.income)}</b></span>
          <span><small>Pengeluaran</small><b>${formatMoney(item.summary.expense)}</b></span>
          <span><small>Saldo bersih</small><b>${formatMoney(item.summary.net)}</b></span>
          <span><small>Tabungan bersih</small><b>${formatMoney(item.summary.savings)}</b></span>
          <span><small>Total mutasi tabungan</small><b>${formatMoney(item.summary.savingsMovements)}</b></span>
          <span><small>Pemasukan bisnis</small><b>${formatMoney(item.summary.businessIncome)}</b></span>
          <span><small>Pengeluaran bisnis</small><b>${formatMoney(item.summary.businessExpense)}</b></span>
          <span><small>Laba bisnis</small><b>${formatMoney(item.summary.businessProfit)}</b></span>
          <span><small>Jadwal selesai</small><b>${item.summary.completedSchedules}</b></span>
        </div>
      </article>`;
    }).join('');
  }

  yearInput.addEventListener('change', () => render().catch(error => DB.showError(error)));
  document.addEventListener('jadwalku:data-changed', () => render().catch(error => DB.showError(error)));
  if (closeButton) {
    closeButton.addEventListener('click', async () => {
      const period = today().slice(0, 7);
      if (!confirm(`Tutup siklus aktif ${period}? Rekapan bulan ini akan disimpan dan data rinci tetap dipertahankan.`)) return;
      try {
        await DB.closeActivePeriod();
        messageNode.textContent = `Siklus ${period} ditutup. Riwayat tetap tersimpan dan aktivitas baru dimulai dari nol.`;
        messageNode.className = 'form-message success';
        await render();
      } catch (error) {
        messageNode.textContent = error.message || 'Bulan tidak dapat ditutup.';
        messageNode.className = 'form-message error';
      }
    });
  }

  DB.ready().then(render).catch(error => DB.showError(error));
})();

DB.ready().then(async () => {
  await Reminder.start();
  const categoryNames = { kuliah: 'Kuliah', kerja: 'Kerja', bisnis: 'Bisnis', lainnya: 'Lainnya' };
  const timeRange = item => `${item.startTime || '--:--'}${item.endTime ? `–${item.endTime}` : ''}`;

  function scheduleCard(item, compact = false) {
    return `<article class="schedule-card${item.isDone ? ' is-done' : ''}">
      <div class="schedule-time">${escapeHTML(timeRange(item))}</div>
      <div>
        <h3 class="schedule-title">${escapeHTML(item.title)}</h3>
        <div class="schedule-meta"><span class="category-badge cat-${escapeHTML(item.category)}">${categoryNames[item.category] || 'Lainnya'}</span><span>${compact ? formatDate(item.date) : escapeHTML(item.location || 'Lokasi belum diatur')}</span></div>
      </div>
      <div class="schedule-actions"><button class="done-toggle" type="button" aria-label="${item.isDone ? 'Tandai belum selesai' : 'Tandai selesai'}" aria-pressed="${item.isDone}" data-schedule-toggle="${escapeHTML(item.id)}">${item.isDone ? '✓' : ''}</button></div>
    </article>`;
  }

  async function render() {
    const [schedules, summary] = await Promise.all([
      DB.getCurrentAll('schedules'),
      DB.getSummary()
    ]);
    const todaySchedules = schedules.filter(item => item.date === today())
      .sort((a, b) => a.startTime.localeCompare(b.startTime));
    const recent = schedules.slice().sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 5);
    $('#today-label').textContent = new Date().toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long' });
    const hour = new Date().getHours();
    $('#greeting').textContent = hour < 11 ? 'Selamat pagi!' : hour < 15 ? 'Selamat siang!' : hour < 19 ? 'Selamat sore!' : 'Selamat malam!';
    const activeCount = todaySchedules.filter(item => !item.isDone).length;
    const doneCount = todaySchedules.length - activeCount;
    $('#day-status').textContent = !todaySchedules.length
      ? 'Hari ini masih terbuka'
      : activeCount ? `${activeCount} agenda aktif` : 'Semua agenda selesai';
    $('#day-status').classList.toggle('has-agenda', activeCount > 0);
    $('#today-count').textContent = activeCount;
    $('#today-caption').textContent = !todaySchedules.length
      ? 'Satu langkah kecil bisa membuat hari lebih berarti.'
      : activeCount
        ? `${doneCount ? `${doneCount} selesai · ` : ''}${activeCount} agenda menanti. Kamu pasti bisa!`
        : 'Semua agenda hari ini tuntas. Kerja bagus!';
    $('#home-cash').textContent = formatMoney(summary.personalBalance);
    $('#home-savings').textContent = formatMoney(summary.savings);
    $('#home-business').textContent = formatMoney(summary.businessProfit);
    $('#today-schedule').innerHTML = todaySchedules.map(item => scheduleCard(item))
      .join('') || `<div class="empty-state">
        <span class="empty-state-icon" aria-hidden="true">✦</span>
        <div class="empty-state-copy"><strong>Hari ini masih milikmu</strong><p>Buat agenda kecil untuk memulai dengan lebih terarah.</p></div>
        <a class="empty-state-action" href="jadwal.html#schedule-sheet">Buat jadwal</a>
      </div>`;
    $('#recent-activity').innerHTML = recent.map(item => `<article class="activity-card${item.isDone ? ' is-done' : ''}">
      <span class="activity-time">${escapeHTML(formatDate(item.date))}<br>${escapeHTML(timeRange(item))}</span>
      <div class="activity-copy"><h3>${escapeHTML(item.title)}</h3><p><span class="category-badge cat-${escapeHTML(item.category)}">${categoryNames[item.category] || 'Lainnya'}</span> ${item.isDone ? 'Selesai' : 'Belum selesai'}</p></div>
      <button class="done-toggle" type="button" aria-label="${item.isDone ? 'Tandai belum selesai' : 'Tandai selesai'}" aria-pressed="${item.isDone}" data-schedule-toggle="${escapeHTML(item.id)}">${item.isDone ? '✓' : ''}</button>
    </article>`).join('') || `<div class="empty-state">
      <span class="empty-state-icon" aria-hidden="true">✎</span>
      <div class="empty-state-copy"><strong>Mulai dari satu rencana</strong><p>Agenda yang kamu buat akan muncul di sini.</p></div>
      <a class="empty-state-action" href="jadwal.html#schedule-sheet">Tambah agenda</a>
    </div>`;
  }

  document.addEventListener('click', async event => {
    const button = event.target.closest('[data-schedule-toggle]');
    if (!button) return;
    try {
      const current = (await DB.getAll('schedules')).find(item => item.id === button.dataset.scheduleToggle);
      if (current) {
        await DB.update('schedules', current.id, { isDone: !current.isDone });
        await render();
      }
    } catch (error) {
      DB.showError(error);
    }
  });

  await render();
}).catch(error => DB.showError(error));

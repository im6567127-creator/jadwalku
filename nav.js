const NAV_ITEMS = [
  ['index.html', 'Beranda', 'home', '⌂'],
  ['jadwal.html', 'Jadwal', 'schedule', '▦'],
  ['keuangan.html', 'Keuangan', 'finance', '↗'],
  ['tugas.html', 'Tugas', 'tasks', '✓'],
  ['bisnis.html', 'Bisnis', 'business', '◇']
];
(() => {
  const current = decodeURIComponent(location.pathname.split('/').pop()) || 'index.html';
  $('#nav').innerHTML = `<nav class="bottom-nav" aria-label="Navigasi utama">${NAV_ITEMS.map(([href, label, key, icon]) => `
    <a class="nav-tab${href === current ? ' active' : ''}" href="${href}"${href === current ? ' aria-current="page"' : ''}>
      <span class="nav-icon" aria-hidden="true">${icon}</span><span>${label}</span>
    </a>`).join('')}</nav>`;
})();

window.openAppSheet = id => {
    const sheet = document.getElementById(id);
    if (!(sheet instanceof HTMLDialogElement)) return;
    sheet.showModal();
    document.dispatchEvent(new CustomEvent('app-sheet-open', { detail: id }));
};

window.addEventListener('load', () => {
    const sheet = document.getElementById(location.hash.slice(1));
    if (!(sheet instanceof HTMLDialogElement)) return;
    DB.ready()
      .then(() => window.openAppSheet(sheet.id))
      .catch(error => DB.showError(error));
}, { once: true });

document.addEventListener('click', event => {
    const openButton = event.target.closest('[data-open-sheet]');
    if (openButton) {
      window.openAppSheet(openButton.dataset.openSheet);
      return;
    }
    const closeButton = event.target.closest('[data-close-sheet]');
    if (closeButton) closeButton.closest('dialog')?.close();
});

document.querySelectorAll('dialog.sheet').forEach(sheet => {
    sheet.addEventListener('click', event => {
      if (event.target === sheet) sheet.close();
    });
});

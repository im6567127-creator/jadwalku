if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('./sw.js')
    .catch(error => console.warn('JadwalKu service worker registration failed:', error));
}

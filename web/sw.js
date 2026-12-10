self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(clients.claim()));
self.addEventListener('fetch', () => {});
self.addEventListener('push', (e) =>
  e.waitUntil(self.registration.showNotification('UCP AI', {
    body: 'New update detected. Tap to open.',
    icon: 'icon.svg', badge: 'icon.svg', tag: 'ucp-ai',
  })));
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(clients.matchAll({ type: 'window' }).then((l) => (l.length ? l[0].focus() : clients.openWindow('./'))));
});

// Umzug: alten Zwischenspeicher leeren, danach nichts mehr abfangen
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('couple-')) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('push', e => e.waitUntil(self.registration.showNotification('Couple-App', { body: 'Die App ist umgezogen. Tippen zum Mitnehmen.', icon: 'icons/icon-192.png', tag: 'umzug' })));
self.addEventListener('notificationclick', e => { e.notification.close(); e.waitUntil(clients.openWindow(self.registration.scope)); });

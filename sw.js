/* Fonctionnement hors ligne et notifications. Changez VERSION après chaque modification. */
const VERSION = 'v2';
const FILES = ['./', 'index.html', 'style.css', 'logic.js', 'exports.js', 'app.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys()
  .then(keys => Promise.all(keys.filter(k => /^v\d+$/.test(k) && k !== VERSION).map(k => caches.delete(k))))
  .then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.open(VERSION).then(c => c.match(e.request, { ignoreSearch: true })).then(r => r || fetch(e.request)));
});

async function notify() {
  if (Notification.permission !== 'granted') return;
  const c = await caches.open('rappels');
  const res = await c.match('rappels.json');
  if (!res) return;
  const d = new Date(), today = new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const seenRes = await c.match('vus.json');
  const seen = seenRes ? await seenRes.json() : {};
  for (const r of await res.json()) {
    if (r.from > today || seen[r.id] === today) continue;   // au plus une fois par jour
    await self.registration.showNotification(r.title, { body: 'Échéance : ' + r.due.split('-').reverse().join('/'), tag: r.id, icon: 'icon-192.png' });
    seen[r.id] = today;
  }
  await c.put('vus.json', new Response(JSON.stringify(seen)));
}
self.addEventListener('message', e => { if (e.data === 'check') e.waitUntil(notify()); });
self.addEventListener('periodicsync', e => { if (e.tag === 'rappels') e.waitUntil(notify()); });
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then(list => list[0] ? list[0].focus() : self.clients.openWindow('./')));
});

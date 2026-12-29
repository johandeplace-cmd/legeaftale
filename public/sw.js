/* Netværk først, og sidste kendte udgave af appens egne filer, hvis nettet mangler. Familiens data caches aldrig. */
const CACHE = 'legeaftale-3';
const SHELL = ['/', '/style.css', '/js/app.js', '/js/api.js', '/js/calendar.js', '/fonts/fredoka.woff2', '/icon.svg'];

self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL))); });
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));

self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/') || u.pathname.startsWith('/cal/')) return;
  e.respondWith((async () => {
    try {
      const r = await fetch(e.request);
      if (r.ok && SHELL.includes(u.pathname)) { const c = r.clone(); e.waitUntil(caches.open(CACHE).then(x => x.put(u.pathname, c))); }
      return r;
    } catch (err) {
      const hit = await caches.match(u.pathname);
      if (hit) return hit;
      throw err;
    }
  })());
});

self.addEventListener('push', e => e.waitUntil((async () => {
  let notes = [];
  try {
    const sub = await self.registration.pushManager.getSubscription();
    const r = await fetch('/api/push-pull', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ endpoint: sub.endpoint }) });
    if (r.ok) notes = (await r.json()).notes;
  } catch { /* vis den generelle besked herunder */ }
  // Telefonen kræver, at hver push viser noget.
  if (!notes.length) notes = [{ id: 'ny', title: 'Nyt i Legeaftale', body: 'Åbn appen for at se det.', tab: 'aftaler' }];
  for (const n of notes) await self.registration.showNotification(n.title, { body: n.body, tag: 'lg-' + n.id, icon: '/icon-192.png', data: { tab: n.tab } });
  for (const c of await self.clients.matchAll({ type: 'window' })) c.postMessage({ refresh: 1 });
})()));

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const tab = e.notification.data?.tab || 'aftaler';
  e.waitUntil((async () => {
    const [c] = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (c) { c.postMessage({ tab }); return c.focus(); }
    return self.clients.openWindow('/#' + tab);
  })());
});

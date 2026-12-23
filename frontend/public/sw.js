self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  // Sirf app aur Quran cache hota hai, user ka data nahi
  if (e.request.method !== 'GET' || !(u.origin === location.origin || u.pathname.startsWith('/quran/'))) return;
  e.respondWith(fetch(e.request).then(r => {
    if (r.ok) { const copy = r.clone(); caches.open('quran-v2').then(c => c.put(e.request, copy)); }
    return r;
  }).catch(() => caches.match(e.request)));
});
self.addEventListener('push', e => {
  let data = {};
  try { data = e.data ? e.data.json() : {}; } catch { data = { body: e.data?.text() }; }
  e.waitUntil(self.registration.showNotification(data.title || 'Rozana Quran', {
    body: data.body || 'Aaj ka Quran parhna baqi hai. Apni streak qaim rakhein.',
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    tag: 'rozana-reminder',
    data: { url: data.url || '/' }
  }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = e.notification.data?.url || '/';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    for (const c of list) {
      if (c.url.includes(location.origin) && 'focus' in c) {
        if ('navigate' in c) c.navigate(new URL(url, self.location.origin).href);
        return c.focus();
      }
    }
    return self.clients.openWindow(url);
  }));
});

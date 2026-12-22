// A service worker is a small helper that the browser keeps even when the page is
// closed. This one does two jobs: it opens the app without a connection, and it
// shows wicket notifications.
//
// The build fills in the two values below. See vite.config.js.
const FILES = self.__FILES__;
const CACHE = `krikbuzz-${self.__VERSION__}`;
const PATIENCE_MS = 4000;

self.addEventListener('install', (event) => {
  self.skipWaiting(); // take over from an older version straight away
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) if (name !== CACHE) await caches.delete(name);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  // Live data is never kept here. An old score that looks new is worse than none.
  if (url.pathname.startsWith('/api/')) return;

  if (request.mode === 'navigate') event.respondWith(openPage(request));
  else if (FILES.includes(url.pathname)) {
    event.respondWith(caches.match(request).then((saved) => saved ?? fetch(request)));
  }
});

// The newest page if the network is quick, otherwise the saved one.
async function openPage(request) {
  try {
    const response = await fetch(request, { signal: AbortSignal.timeout(PATIENCE_MS) });
    if (response.ok) return response;
  } catch {
    // Offline or too slow: use the saved page below.
  }
  return await caches.match('/') ?? fetch(request);
}

self.addEventListener('push', (event) => {
  const { title, body, tag } = event.data.json();
  event.waitUntil((async () => {
    // Someone looking at the match has just seen the wicket.
    const windows = await self.clients.matchAll({ type: 'window' });
    if (windows.some((client) => client.visibilityState === 'visible')) return;
    await self.registration.showNotification(title, {
      body,
      tag, // a new one replaces the last, so they never pile up
      renotify: true,
      icon: '/icon-192.png',
    });
  })());
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil((async () => {
    const [open] = await self.clients.matchAll({ type: 'window' });
    if (open) await open.focus();
    else await self.clients.openWindow('/');
  })());
});

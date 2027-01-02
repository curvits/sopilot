// Muuda versiooni alati, kui mõni allolev fail muutub.
const PREFIX = 'paeva-lugu-';
const CACHE = PREFIX + 'v2';
const FILES = ['./', 'style.css', 'app.js', 'db.js', 'ui.js', 'stories.js', 'settings.js', 'files.js', 'manifest.webmanifest',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE)
    .then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

// Sama aadressi all võib olla teisi lehti, seega kustutame ainult enda vanad vahemälud.
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith(PREFIX) && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  const wanted = e.request.mode === 'navigate' ? './' : e.request;
  e.respondWith(caches.open(CACHE).then(c => c.match(wanted, { ignoreSearch: true })).then(hit => hit || fetch(e.request)));
});

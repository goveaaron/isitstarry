/* Is it starry? — service worker.
   Keeps the page's own files (the "app shell") so it opens with no connection
   and shows the last forecast, which the page itself keeps in localStorage.
   It never touches requests to other sites: weather and place lookups always
   go straight to the network. No push, no background sync. */

const VERSION = 'starry-v8';
const SHELL = [
  './', 'index.html', 'remote.html', 'extension.html', 'privacy.html', '404.html', 'manifest.webmanifest',
  'css/fonts.css', 'css/tokens.css', 'css/site.css',
  'js/theme.js', 'js/app.js', 'js/view.js', 'js/draw.js', 'js/util.js', 'js/calendar.js', 'js/share.js', 'js/remote.js',
  /* ENGINE */ 'engine/astro.js', 'engine/aurora.js', 'engine/errors.js', 'engine/geocode.js', 'engine/index.js', 'engine/passes.js', 'engine/score.js', 'engine/targets.js', 'engine/validate.js', 'engine/weather.js', /* /ENGINE */
  'fonts/Geist.woff2', 'fonts/GeistMono.woff2',
  'icons/perfect.svg', 'icons/nearly.svg', 'icons/promising.svg', 'icons/poor.svg', 'icons/unknown.svg',
  'icons/favicon-48.png', 'icons/favicon-96.png', 'icons/icon-192.png', 'icons/apple-touch-icon.png', 'favicon.ico'
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    // one missing file must not stop the rest being kept
    await Promise.all(SHELL.map((url) => cache.add(new Request(url, { cache: 'reload' })).catch(() => {})));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key !== VERSION) await caches.delete(key);
    await self.clients.claim();
  })());
});

// Files whose content never changes under the same name are answered from the cache at once.
// Everything else (the page, styles, scripts, the engine) is asked for from the network first,
// so a fix reaches people on their very next visit and a new app.js is never paired with an
// old view.js. If the network has not answered within WAIT_MS, the saved copy is used instead.
const WAIT_MS = 2500;
const STATIC = /\.(woff2|png|ico|svg|txt)$/;

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;          // other sites: not ours to cache

  event.respondWith((async () => {
    const cache = await caches.open(VERSION);
    // the page is the same file whatever place is in the address
    const key = req.mode === 'navigate' && (url.pathname.endsWith('/') || url.pathname.endsWith('/index.html')) ? './' : req;
    const cached = await cache.match(key, { ignoreSearch: true });
    const fresh = fetch(req, { cache: 'no-cache' }).then((res) => {
      if (res && res.ok && res.type === 'basic') cache.put(key, res.clone()).catch(() => {});
      return res;
    });

    if (cached && STATIC.test(url.pathname)) { event.waitUntil(fresh.catch(() => {})); return cached; }
    if (!cached) {
      try { return await fresh; }
      catch (err) {
        if (req.mode === 'navigate') { const shell = await cache.match('./'); if (shell) return shell; }
        throw err;
      }
    }
    event.waitUntil(fresh.catch(() => {}));
    const late = new Promise((resolve) => setTimeout(() => resolve(null), WAIT_MS));
    const res = await Promise.race([fresh.catch(() => null), late]);
    return res && res.ok ? res : cached;
  })());
});

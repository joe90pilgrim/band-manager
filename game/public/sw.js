// sw.js -- the game's offline cover. The build (vite.config.ts) fills in the version and the file list below.
//
// Three caches:
//   rm-shell-<version>  the app shell, precached on install. Replaced whole by every new build.
//   rm-banks            audio banks, cache-first by their hash-named URLs. Kept across builds, because a
//                       bank's URL changes whenever its contents do, so an old copy is never wrong.
//   rm-fonts            the web fonts, so the first look survives a dead signal.
//
// A new worker waits until the player taps "reload" in the toast (install.ts). It never takes over mid-week.

const VERSION = '__VERSION__';
const PRECACHE = __PRECACHE__;
const SHELL = `rm-shell-${VERSION}`;
const BANKS = 'rm-banks';
const FONTS = 'rm-fonts';
const BANK_PATH = /\/banks?\/[^/]+-[0-9a-f]{8,}\.[a-z0-9]+$/i;   // e.g. /banks/rm-proc-1-3fa9c2d1.opus
const MAX_BANK_FILES = 24;   // the banks a run needs, plus the current scenario's. Older ones are dropped.

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(SHELL).then((c) => c.addAll(PRECACHE)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const k of await caches.keys()) {
      if (k.startsWith('rm-shell-') && k !== SHELL) await caches.delete(k);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (url.origin === self.location.origin && BANK_PATH.test(url.pathname)) {
    event.respondWith(cacheFirst(req, BANKS, MAX_BANK_FILES));
    return;
  }
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    event.respondWith(staleWhileRevalidate(req, FONTS));
    return;
  }
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    // The saved page ignores ?seed=, so a repeatable test link still opens offline.
    event.respondWith(caches.open(SHELL).then(async (c) => (await c.match('/index.html', { ignoreVary: true })) ?? fetch(req)));
    return;
  }
  event.respondWith(caches.open(SHELL).then(async (c) => (await c.match(req, { ignoreSearch: true, ignoreVary: true })) ?? fetch(req)));
});

async function cacheFirst(req, name, limit) {
  const cache = await caches.open(name);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok && res.status === 200) {
    await cache.put(req, res.clone());
    const keys = await cache.keys();
    for (const k of keys.slice(0, Math.max(0, keys.length - limit))) await cache.delete(k);
  }
  return res;
}

async function staleWhileRevalidate(req, name) {
  const cache = await caches.open(name);
  const hit = await cache.match(req);
  const fresh = fetch(req).then((res) => { if (res.ok || res.type === 'opaque') void cache.put(req, res.clone()); return res; });
  if (hit) { fresh.catch(() => {}); return hit; }
  return fresh;
}

// sw.js -- the game's offline cover. The build (vite.config.ts) fills in the version and the file list below.
//
// Three caches:
//   rm-shell-<version>  the app shell, precached on install. Replaced whole by every new build.
//   rm-banks            audio banks, cache-first, saved as they're played. Kept across builds: every bank sits in a
//                       folder named with its version (/bank/rm-vocals-1/...), and a released bank never changes
//                       (a change means a new version, so a new folder), so a saved copy is never wrong.
//   rm-fonts            the web fonts, so the first look survives a dead signal.
//
// A new worker waits until the player taps "reload" in the toast (install.ts). It never takes over mid-week.

const VERSION = '__VERSION__';
const PRECACHE = __PRECACHE__;
const SHELL = `rm-shell-cc-${VERSION}`;   // g47: "cc" for the new name (Charts & Chumps); still starts rm-shell-, so old shells are cleared
const BANKS = 'rm-banks';
const FONTS = 'rm-fonts';
const BANK_PATH = /\/bank\/(rm-[a-z0-9-]+-\d+)\/[^?#]+$/i;   // e.g. /bank/rm-vocals-1/opus/ah-c4.ogg -> rm-vocals-1
const MAX_BANKS = 12;   // whole bank folders kept (the game ships 7). When a new one arrives, the oldest go.
const seenBanks = new Set();   // folders checked against MAX_BANKS since this worker started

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

  const bank = url.origin === self.location.origin && BANK_PATH.exec(url.pathname);
  if (bank) {
    event.respondWith(bankFirst(req, bank[1]));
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

/** A bank file: the saved copy if there is one, otherwise fetch it and save it. */
async function bankFirst(req, folder) {
  const cache = await caches.open(BANKS);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok && res.status === 200) {
    await cache.put(req, res.clone());
    if (!seenBanks.has(folder)) { seenBanks.add(folder); await trimBanks(cache, folder); }
  }
  return res;
}

/** Keeps at most MAX_BANKS bank folders, dropping whole folders in the order they were first saved. */
async function trimBanks(cache, keep) {
  const keys = await cache.keys();
  const folderOf = (k) => BANK_PATH.exec(new URL(k.url).pathname)?.[1];
  const folders = [...new Set(keys.map(folderOf).filter(Boolean))].filter((f) => f !== keep);
  const drop = new Set(folders.slice(0, Math.max(0, folders.length + 1 - MAX_BANKS)));
  if (drop.size === 0) return;
  for (const k of keys) if (drop.has(folderOf(k))) await cache.delete(k);
}

async function staleWhileRevalidate(req, name) {
  const cache = await caches.open(name);
  const hit = await cache.match(req);
  const fresh = fetch(req).then((res) => { if (res.ok || res.type === 'opaque') void cache.put(req, res.clone()); return res; });
  if (hit) { fresh.catch(() => {}); return hit; }
  return fresh;
}

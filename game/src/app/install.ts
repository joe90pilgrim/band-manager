// install.ts -- registers the service worker and tells the player when a new version is waiting.
// The new version only takes over when the player taps Reload. It is never forced, least of all mid-week.
// (The Home Screen install itself is the browser's own: manifest.webmanifest plus this worker.)

import en from '../content/en.json';

const text = en.frame.update;

function showUpdateToast(worker: ServiceWorker): void {
  if (document.querySelector('.update-toast')) return;
  const bar = document.createElement('div');
  bar.className = 'update-toast';
  bar.setAttribute('role', 'status');
  const msg = document.createElement('span');
  msg.textContent = text.message;
  const reload = document.createElement('button');
  reload.type = 'button';
  reload.className = 'btn';
  reload.textContent = text.reload;
  reload.addEventListener('click', () => {
    reload.disabled = true;
    navigator.serviceWorker.addEventListener('controllerchange', () => window.location.reload(), { once: true });
    worker.postMessage('SKIP_WAITING');
  });
  const later = document.createElement('button');
  later.type = 'button';
  later.className = 'btn';
  later.textContent = text.later;
  later.addEventListener('click', () => bar.remove());
  bar.append(msg, reload, later);
  document.body.append(bar);
}

export function initInstall(): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').then((reg) => {
      if (reg.waiting && navigator.serviceWorker.controller) showUpdateToast(reg.waiting);
      reg.addEventListener('updatefound', () => {
        const w = reg.installing;
        w?.addEventListener('statechange', () => {
          if (w.state === 'installed' && navigator.serviceWorker.controller) showUpdateToast(w);
        });
      });
      // Look for a new version when the app comes back to the front (a phone may sit open for days).
      document.addEventListener('visibilitychange', () => { if (!document.hidden) void reg.update().catch(() => {}); });
    }).catch(() => { /* no offline cover; the game still works online */ });
  });
}

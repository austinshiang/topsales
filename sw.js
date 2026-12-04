/**
 * Service Worker：只快取公開靜態程式資源；API 一律走網路、不快取（含個資回應禁止進入快取）。
 * 版本號與前端版本一致；更新時清除舊快取。
 */
const VERSION = 'sos-static-1.1.0';
const ASSETS = ['./', './index.html', './manifest.webmanifest', './assets/icons/icon.svg',
  './css/tokens.css', './css/layout.css', './css/components.css', './css/responsive.css', './css/print.css',
  './js/app.js', './js/api.js', './js/auth.js', './js/router.js', './js/ui.js', './js/config.js',
  './js/pages/dashboard.js', './js/pages/users.js', './js/pages/permissions.js', './js/pages/audit.js', './js/pages/backup.js',
  './js/pages/settings.js', './js/pages/notifications.js', './js/pages/account.js', './js/pages/placeholder.js', './js/pages/more.js'];

self.addEventListener('install', (e) => { e.waitUntil(caches.open(VERSION).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;   // API／LINE 等跨來源請求不攔截、不快取
  e.respondWith(fetch(e.request).then((res) => {
    if (res.ok && ASSETS.some((a) => url.pathname.endsWith(a.replace('./', '/')))) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(e.request, copy)); }
    return res;
  }).catch(() => caches.match(e.request)));
});

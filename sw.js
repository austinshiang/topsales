/**
 * Service Worker：只快取公開靜態程式資源；API 一律走網路、不快取（含個資回應禁止進入快取）。
 * 版本號與前端版本一致；更新時清除舊快取。
 */
const VERSION = 'sos-static-2.3.0';
const ASSETS = ['./', './index.html', './manifest.webmanifest', './assets/icons/icon.svg',
  './css/tokens.css', './css/layout.css', './css/components.css', './css/responsive.css', './css/print.css',
  './js/app.js', './js/api.js', './js/auth.js', './js/router.js', './js/ui.js', './js/config.js',
  './js/pages/dashboard.js', './js/pages/users.js', './js/pages/permissions.js', './js/pages/audit.js', './js/pages/backup.js',
  './js/pages/settings.js', './js/pages/notifications.js', './js/pages/account.js', './js/pages/placeholder.js', './js/pages/more.js',
  './js/pages/models.js', './js/pages/bundles.js', './js/pages/replacement.js', './js/template-dialog.js', './js/vehicle-dossier.js', './js/pages/model.js', './js/pages/catalog-import.js',
  './js/entity-config.js', './js/export.js', './js/csv.js', './js/pages/batch-price.js', './js/pages/customer-import.js', './js/forms.js', './js/car-visual.js', './js/pages/deal.js', './js/pages/orders.js', './js/pages/order.js', './js/pages/promotions.js', './js/pages/bonus.js', './js/pages/quotes.js', './js/pages/quote.js', './js/pages/delivery.js', './js/quote-public.js', './q.html', './js/pages/list.js', './js/pages/view.js', './js/pages/quick.js', './js/pages/calendar.js', './js/pages/search.js',
  './js/pages/inventory.js', './js/pages/gifts.js', './js/pages/gift.js', './js/pages/purchases.js', './js/pages/purchase.js', './js/pages/statements.js', './js/pages/statement.js', './js/pages/finance.js',
  './js/finance-ui.js', './js/pages/budget.js', './js/pages/advances.js', './js/pages/expenses.js', './js/pages/recon.js', './js/pages/closing.js', './js/pages/cashflow.js', './js/pages/reports.js',
  './js/loan-calc.js', './js/pages/insurance.js', './js/pages/service.js', './js/pages/customer360.js', './js/pages/leads.js', './js/pages/tradein.js', './js/pages/compare.js', './js/pages/loan.js', './js/pages/payments.js', './js/pages/vendor-compare.js', './js/pages/timelog.js', './js/pages/privacy.js', './js/pages/crm-settings.js', './js/pages/ops.js', './js/pages/line.js', './js/pages/ocr.js', './js/pages/ocr-review.js', './js/catalog-sheet.js', './js/prefetch.js'];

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

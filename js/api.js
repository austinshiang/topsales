/**
 * API 用戶端
 * direct：以 text/plain POST 直接呼叫 Apps Script（瀏覽器「簡單請求」，不觸發 CORS 預檢；GAS 302 轉址由 fetch 自動跟隨）
 * gateway：呼叫 Cloudflare 安全閘道 /api/v1
 * 寫入帶 idempotency key；只對網路類錯誤以退避重試（同一 key），不顯示假成功。
 */
import { CONFIG } from './config.js';
import { Session, inLineApp } from './auth.js';

export class ApiError extends Error {
  constructor(code, message, details) { super(message || code); this.code = code; this.details = details || null; }
}

let displayMode = null;
export function setDisplayMode(mode) { displayMode = mode === 'customer' ? 'customer' : null; }

function clientSource() {
  if (inLineApp()) return 'LIFF';
  return window.matchMedia('(max-width: 767px)').matches ? 'WEB_MOBILE' : 'WEB_DESKTOP';
}

let lastTiming = null;
export function getTiming() { return lastTiming; }

async function once(action, payload, key) {
  const token = Session.token();
  const t0 = (typeof performance !== 'undefined' ? performance.now() : Date.now());
  const body = { action, payload: payload || {}, idempotency_key: key || undefined, client: { source: clientSource(), display_mode: displayMode || undefined } };
  let res;
  try {
    if (CONFIG.API_MODE === 'gateway') {
      const headers = { 'Content-Type': 'application/json' };
      if (token) headers.Authorization = 'Bearer ' + token;
      res = await fetch(CONFIG.API_URL.replace(/\/$/, '') + '/api/v1', { method: 'POST', headers, cache: 'no-store', credentials: 'omit', body: JSON.stringify(body) });
    } else {
      body.auth = token ? 'Bearer ' + token : '';
      res = await fetch(CONFIG.API_URL, { method: 'POST', cache: 'no-store', credentials: 'omit', redirect: 'follow', body: JSON.stringify(body) });
    }
  } catch (e) { throw new ApiError('NETWORK', '網路連線中斷，資料尚未儲存。請確認網路後重試。'); }
  let out;
  try { out = await res.json(); } catch (e) { throw new ApiError('DEPENDENCY_FAILURE', '伺服器回應格式不正確，請確認 API_URL 是否為 /exec 結尾的網址'); }
  if (action !== 'system.health') lastTiming = { action, total: Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0), server: typeof out.server_ms === 'number' ? out.server_ms : null, at: Date.now() };
  if (res.status === 429) throw new ApiError('QUOTA_EXCEEDED', '操作過於頻繁，請稍候再試');
  if (!out.ok) {
    const err = out.error || {};
    if (err.code === 'VALIDATION_ERROR' && err.message === '未知的操作') throw new ApiError('VERSION_MISMATCH', '後端版本較舊，尚不支援這個功能：請到 Apps Script 換上新版 SalesOS.gs 並部署新版本');
    throw new ApiError(err.code || 'INTERNAL', err.message || '發生錯誤', err.details);
  }
  return out.data;
}

const listeners = { auth: [], reauth: [] };
export function onAuthRequired(fn) { listeners.auth.push(fn); }
export function onReauthRequired(fn) { listeners.reauth.push(fn); }

// ───── 加速：讀取快取＋同時間的讀取自動合併成一次請求 ─────
// 每次呼叫 Apps Script 都要數秒，所以：
//  1. 讀取結果快取 TTL 秒；任何寫入（帶 idempotency key）或非讀取操作成功／失敗後，整份快取立即作廢，不會看到舊資料。
//  2. 同一瞬間（約 15ms 內）發出的多個讀取，合併為一次 system.batch；後端不支援（舊版）時自動退回逐一呼叫。
//  3. 快取不含個資以外的內容：只存在這個分頁的記憶體，登出或換帳號即清除，不寫入 localStorage。
//  4. 先顯示再更新（stale-while-revalidate）：超過 30 秒但未滿 10 分鐘的資料，先立刻回傳舊資料，同時在背景重新讀取；
//     資料真的有變時通知畫面（app.js 會在你沒有在輸入時自動重畫目前頁面）。寫入一律使整份快取作廢，所以自己的修改不會看到舊資料。
//  5. 學習常用頁面：記下每個頁面第一次載入時用到的「讀取請求」（只記請求內容，不記資料），之後登入或閒置時在背景預先載入。
const CACHE_TTL_MS = 30000;
const STALE_MAX_MS = 10 * 60000;
const READS = new Set(('entity.list entity.get search.query calendar.agenda documents.list stock.overview stock.movements stock.replenish stock.locations stock.insights ' +
  'bundles.list gifts.list gifts.get po.list po.get payables.list statements.list statements.get budget.list budget.get budget.commitments advances.list advances.get expenses.list ' +
  'obligations.list cashflow.forecast recon.list recon.get closing.status reports.catalog reports.run targets.list dashboard.business dashboard.summary finance.summary ' +
  'insurance.board insurance.history service.get service.warranty service.summary crm.tagList crm.byTag crm.gradeExplain crm.profile crm.referralBoard leads.board leads.explain ' +
  'leads.replacement leads.monthEnd tradein.list tradein.get catalog.list catalog.detail catalog.compare pricing.get promotions.list promotions.get promotions.forVariant ' +
  'bonus.rules bonus.rule bonus.status vendors.compare payments.list timelogs.report vehicles.dossier orders.list orders.get deal.scenarios deal.scenario quotes.list quotes.get ' +
  'delivery.templates delivery.board settings.list permissions.matrix modules.status users.list').split(' '));
// 不快取、但也不是寫入的讀取操作（即時性高、或每次輸入都不同）：呼叫它們不應讓快取作廢
const NO_CLEAR = /^(system\.(batch|health)|auth\.me|notifications\.list|audit\.(query|archiveList|archivePrunePlan|verifyChain)|backup\.(list|status)|restore\.list|ops\.(envCheck|quota)|line\.commands|ocr\.(list|get)|(catalog|customers|recon)\.importPreview|customers\.importList|catalog\.batchPricePreview|closing\.preview|templates\.render|deal\.(calculate|rule)|bonus\.simulate|privacy\.(status|candidates|anonymizePreview)|crm\.(duplicates|mergePreview|mergeList)|invites\.list|permissions\.matrix|stock\.countGet|payments\.list)$/;
const cache = new Map();            // key → { at, value } 或 { at, promise }
let batchOk = true;                 // 後端是舊版（沒有 system.batch）時關閉合併
let queue = [];
let timer = null;

export function clearApiCache() { cache.clear(); }
function cacheKey(action, payload) { return action + '|' + JSON.stringify(payload || {}); }
const copy = (v) => (v === undefined || v === null ? v : (typeof structuredClone === 'function' ? structuredClone(v) : JSON.parse(JSON.stringify(v))));
const staleListeners = [];
export function onStaleUpdate(fn) { staleListeners.push(fn); }
/** 這個讀取目前是否有新鮮（30 秒內）的快取 */
export function isFresh(action, payload) { const h = cache.get(cacheKey(action, payload)); return !!(h && !h.promise && Date.now() - h.at < CACHE_TTL_MS); }
export function cacheStats() { return { entries: cache.size }; }

// ───── 學習常用頁面的讀取請求（只存請求內容，不存資料；含搜尋字詞、姓名、電話的請求不記） ─────
const LEARN_KEY = 'sos.prefetch.v1';
let learned = null, learnTimer = null, prefetching = false;
const SENSITIVE = /"(q|query|search|keyword|phone|name|email|note|reason|id_number|id_token)"\s*:/i;
function loadLearned() {
  if (learned) return learned;
  try { learned = JSON.parse(localStorage.getItem(LEARN_KEY) || '{}') || {}; } catch (e) { learned = {}; }
  return learned;
}
export function learnedRoutes() { return loadLearned(); }
export function clearLearned() { learned = {}; try { localStorage.removeItem(LEARN_KEY); } catch (e) { /* ignore */ } }
export function setPrefetching(v) { prefetching = !!v; }
/** 頁面識別：路徑＋少數安全的分頁參數（type、tab…）；帶有 ID 或其他參數的頁面回傳 null */
export function routeKeyOf(hash) {
  const [path, qs] = String(hash || '').replace(/^#/, '').split('?');
  if (!/^\/[a-z0-9-]+$/.test(path) || path === '/login') return null;
  const ok = [];
  for (const [k, v] of new URLSearchParams(qs || '')) {
    if (!/^(type|tab|status|view|kind|mode)$/.test(k) || !/^[A-Za-z0-9_-]{1,30}$/.test(v)) return null;
    ok.push(k + '=' + v);
  }
  return path + (ok.length ? '?' + ok.sort().join('&') : '');
}
function learn(action, payload) {
  if (prefetching || typeof location === 'undefined') return;
  const path = routeKeyOf(location.hash);
  if (!path) return;                                                    // 只記沒有個別 ID 的頁面（不記某一位客戶、某一張單的頁面）
  const json = JSON.stringify(payload || {});
  if (json.length > 300 || SENSITIVE.test(json)) return;
  const L = loadLearned();
  const e = L[path] || (L[path] = { t: 0, reqs: [] });
  e.t = Date.now();
  if (!e.reqs.some((r) => r[0] === action && JSON.stringify(r[1] || {}) === json)) { e.reqs.push([action, payload || {}]); if (e.reqs.length > 8) e.reqs.shift(); }
  clearTimeout(learnTimer);
  learnTimer = setTimeout(() => { try { localStorage.setItem(LEARN_KEY, JSON.stringify(L)); } catch (e2) { /* 空間不足時略過 */ } }, 2000);
}

async function flushQueue() {
  timer = null;
  const items = queue; queue = [];
  if (!items.length) return;
  const single = (it) => rawApi(it.action, it.payload).then(it.resolve, it.reject);
  if (items.length === 1 || !batchOk) { items.forEach(single); return; }
  for (let i = 0; i < items.length; i += 12) {
    const part = items.slice(i, i + 12);
    if (part.length === 1) { single(part[0]); continue; }
    try {
      const res = await rawApi('system.batch', { requests: part.map((it) => ({ action: it.action, payload: it.payload })) });
      part.forEach((it, k) => {
        const r = res[k];
        if (r && r.ok) it.resolve(r.data); else it.reject(new ApiError((r && r.error && r.error.code) || 'INTERNAL', r && r.error && r.error.message, r && r.error && r.error.details));
      });
    } catch (e) {
      if (e.code === 'VERSION_MISMATCH') batchOk = false;
      if (e.code === 'AUTH_REQUIRED' || e.code === 'REAUTH_REQUIRED') part.forEach((it) => it.reject(e));
      else part.forEach(single);          // 批次失敗（舊版後端、網路）時逐一重試，行為與以往相同
    }
  }
}

function queued(action, payload) {
  return new Promise((resolve, reject) => {
    queue.push({ action, payload, resolve, reject });
    if (!timer) timer = setTimeout(flushQueue, 15);
  });
}

/** 一次取得多個讀取結果（每項各自成功或失敗）：[{ ok, data } | { ok:false, error }]；結果同時放進快取，之後相同的 api() 呼叫立即命中 */
export async function apiBatch(requests) {
  const out = await Promise.all(requests.map((r) => api(r.action, r.payload).then((data) => ({ ok: true, data }), (error) => ({ ok: false, error }))));
  return out;
}

async function rawApi(action, payload, key, opts) {
  let attempt = 0;
  for (;;) {
    try {
      return await once(action, payload, key);
    } catch (e) {
      if (!(opts && opts.silent)) {
        if (e.code === 'AUTH_REQUIRED') { cache.clear(); listeners.auth.forEach((f) => f(e)); throw e; }
        if (e.code === 'REAUTH_REQUIRED') { listeners.reauth.forEach((f) => f(e)); throw e; }
      }
      const retryable = e.code === 'NETWORK' || e.code === 'DEPENDENCY_FAILURE' || (e.code === 'CONFLICT' && e.details && e.details.retryable);
      if (!retryable || attempt >= 2 || (e.code === 'NETWORK' && !key && attempt >= 1)) throw e;
      attempt++;
      await new Promise((r) => setTimeout(r, 600 * Math.pow(2, attempt) + Math.random() * 300));
    }
  }
}

function revalidate(k, action, payload, old) {
  if (old.refreshing) return;
  old.refreshing = true;
  queued(action, payload).then((value) => {
    if (cache.get(k) !== old) return;                 // 期間內有寫入使快取作廢：頁面已經自己重新讀取
    cache.set(k, { at: Date.now(), value });
    if (JSON.stringify(value) !== JSON.stringify(old.value)) staleListeners.forEach((f) => { try { f(action); } catch (e) { /* ignore */ } });
  }, () => { old.refreshing = false; });
}

export async function api(action, payload, key, opts) {
  const cacheable = READS.has(action) && !key && !(opts && (opts.fresh || opts.silent));
  if (!cacheable) {
    // 寫入或其他非讀取操作：不論成功失敗都讓快取作廢（失敗時也可能已有部分寫入）
    if (!READS.has(action) && !NO_CLEAR.test(action)) cache.clear();
    try { return await rawApi(action, payload, key, opts); }
    finally { if (key || (action.indexOf('auth.') === 0 && action !== 'auth.me')) cache.clear(); }
  }
  learn(action, payload);
  const k = cacheKey(action, payload);
  const hit = cache.get(k);
  if (hit) {
    if (hit.promise) return copy(await hit.promise);
    const age = Date.now() - hit.at;
    if (age < CACHE_TTL_MS) return copy(hit.value);
    if (age < STALE_MAX_MS) { revalidate(k, action, payload, hit); return copy(hit.value); }
  }
  const promise = queued(action, payload);
  const entry = { at: Date.now(), promise };
  cache.set(k, entry);
  try {
    const value = await promise;
    if (cache.get(k) === entry) cache.set(k, { at: Date.now(), value });
    return copy(value);
  } catch (e) {
    if (cache.get(k) === entry) cache.delete(k);
    throw e;
  }
}

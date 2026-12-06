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

async function once(action, payload, key) {
  const token = Session.token();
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

export async function api(action, payload, key, opts) {
  let attempt = 0;
  for (;;) {
    try {
      return await once(action, payload, key);
    } catch (e) {
      if (!(opts && opts.silent)) {
        if (e.code === 'AUTH_REQUIRED') { listeners.auth.forEach((f) => f(e)); throw e; }
        if (e.code === 'REAUTH_REQUIRED') { listeners.reauth.forEach((f) => f(e)); throw e; }
      }
      const retryable = e.code === 'NETWORK' || e.code === 'DEPENDENCY_FAILURE' || (e.code === 'CONFLICT' && e.details && e.details.retryable);
      if (!retryable || attempt >= 2 || (e.code === 'NETWORK' && !key && attempt >= 1)) throw e;
      attempt++;
      await new Promise((r) => setTimeout(r, 600 * Math.pow(2, attempt) + Math.random() * 300));
    }
  }
}

/**
 * LINE LIFF 登入。
 * - 在 LINE 內開啟：LIFF 自動登入，直接取得 ID token。
 * - 在一般瀏覽器開啟：liff.login() 轉到 LINE 登入頁後回到本頁。
 * ID token 交給後端，由後端向 LINE 驗證並換成 ERP session；session 只存在 sessionStorage（關閉分頁即清除）。
 */
import { CONFIG } from './config.js';

const K = { token: 'sos.session', user: 'sos.user', reauth: 'sos.reauth', relogin: 'sos.relogin' };

export const Session = {
  token() { try { return sessionStorage.getItem(K.token); } catch (e) { return null; } },
  set(token, user) { sessionStorage.setItem(K.token, token); sessionStorage.setItem(K.user, JSON.stringify(user || null)); },
  user() { try { return JSON.parse(sessionStorage.getItem(K.user) || 'null'); } catch (e) { return null; } },
  clear() { sessionStorage.removeItem(K.token); sessionStorage.removeItem(K.user); }
};

let ready = null;
export function loadLiff() {
  if (ready) return ready;
  ready = new Promise((resolve, reject) => {
    if (window.liff) return resolve();
    const s = document.createElement('script');
    s.src = CONFIG.LIFF_SDK_URL; s.async = true;
    s.onload = resolve; s.onerror = () => reject(new Error('無法載入 LINE LIFF SDK，請確認網路連線'));
    document.head.appendChild(s);
  }).then(() => window.liff.init({ liffId: CONFIG.LIFF_ID })).then(() => window.liff);
  return ready;
}

export function inLineApp() { return !!(window.liff && window.liff.isInClient && window.liff.isInClient()); }

/** 開始 LINE 登入（一般瀏覽器才會跳轉；LINE 內已自動登入） */
export async function lineLogin() {
  const liff = await loadLiff();
  if (!liff.isLoggedIn()) liff.login({ redirectUri: location.href.split('#')[0] + location.hash });
}

export async function idToken() {
  const liff = await loadLiff();
  return liff.isLoggedIn() ? liff.getIDToken() : null;
}

export async function lineProfile() {
  try { const liff = await loadLiff(); return await liff.getProfile(); } catch (e) { return null; }
}

/** 取得全新的 LINE ID token：登出 LIFF 再重新登入（LINE 內以重新載入完成） */
export async function refreshLineLogin(reason) {
  const liff = await loadLiff();
  if (reason === 'reauth') sessionStorage.setItem(K.reauth, location.hash || '#/dashboard');
  if (liff.isLoggedIn()) liff.logout();
  if (liff.isInClient()) location.reload();
  else liff.login({ redirectUri: location.href.split('#')[0] + location.hash });
}

export function takeReauthPending() { const v = sessionStorage.getItem(K.reauth); sessionStorage.removeItem(K.reauth); return v; }

/** 防止自動重新登入無限循環：30 秒內只允許一次 */
export function mayAutoRelogin() {
  const last = Number(sessionStorage.getItem(K.relogin) || 0);
  if (Date.now() - last < 30000) return false;
  sessionStorage.setItem(K.relogin, String(Date.now()));
  return true;
}

/**
 * 背景預先載入與保活：讓「切換功能」大多直接顯示已經載入好的資料。
 * - 預先載入的是「這台裝置用過的頁面」第一次載入時的讀取請求（api.js 學到的），不是猜的；只讀不寫，
 *   結果只放在這個分頁的記憶體（30 秒內視為最新，之後先顯示舊資料並在背景更新，10 分鐘後重新讀取）。
 * - 保活：Apps Script 閒置一段時間後第一次呼叫會比較慢（冷啟動），分頁開著時每 4 分鐘輕輕呼叫一次。
 * - 手機在省流量模式、分頁在背景時不做；任何寫入都會讓快取作廢，下次進頁面照常重新讀取。
 */
import { api, apiBatch, isFresh, learnedRoutes, routeKeyOf, setPrefetching } from './api.js';

const GAP_MS = 400, CHUNK = 4, MAX_ROUTES = 10, EVERY_MS = 4 * 60000;
let timer = null, warmTimer = null, running = false;

const idle = (fn) => (typeof requestIdleCallback === 'function' ? requestIdleCallback(fn, { timeout: 3000 }) : setTimeout(fn, 50));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function plan(learned, currentKey, isFreshFn) {
  const seen = new Set(), out = [];
  Object.entries(learned || {}).filter(([k]) => k !== currentKey && k !== '/dashboard')
    .sort((a, b) => (b[1].t || 0) - (a[1].t || 0)).slice(0, MAX_ROUTES)
    .forEach(([, e]) => (e.reqs || []).forEach(([action, payload]) => {
      const id = action + '|' + JSON.stringify(payload || {});
      if (seen.has(id) || isFreshFn(action, payload)) return;
      seen.add(id); out.push({ action, payload });
    }));
  return out;
}

export async function runOnce() {
  if (running || (typeof document !== 'undefined' && document.hidden)) return 0;
  const c = typeof navigator !== 'undefined' && navigator.connection;
  if (c && (c.saveData || /(^|-)2g$/.test(c.effectiveType || ''))) return 0;
  running = true; setPrefetching(true);
  let n = 0;
  try {
    const todo = plan(learnedRoutes(), routeKeyOf(location.hash), isFresh);
    for (let i = 0; i < todo.length; i += CHUNK) {
      if (document.hidden) break;
      await apiBatch(todo.slice(i, i + CHUNK)); n += Math.min(CHUNK, todo.length - i);
      await sleep(GAP_MS);
    }
  } finally { running = false; setPrefetching(false); }
  return n;
}

export function startBackground() {
  stopBackground();
  timer = setInterval(() => idle(runOnce), EVERY_MS);
  warmTimer = setInterval(() => { if (!document.hidden) api('system.health', {}, undefined, { silent: true }).catch(() => {}); }, EVERY_MS);
  setTimeout(() => idle(runOnce), 2500);          // 首頁畫好後稍等一下再開始，不跟首頁自己的請求搶
}
export function stopBackground() { clearInterval(timer); clearInterval(warmTimer); timer = warmTimer = null; }

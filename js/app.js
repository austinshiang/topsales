/**
 * 應用外殼：手機底部導覽／電腦可收合側欄＋頂部搜尋（規格 §31.1–§31.2）。
 * 未實作的模組一律導向「未實作」說明頁，不顯示任何模擬資料。
 */
import { h, mount, icon, toast, dialog, isMobile } from './ui.js';
import { api, onAuthRequired, onReauthRequired, setDisplayMode } from './api.js';
import { Session, loadLiff, lineLogin, idToken, lineProfile, refreshLineLogin, takeReauthPending, mayAutoRelogin, inLineApp } from './auth.js';
import { route, fallback, setGuard, setRenderer, start, go, render as rerender, query } from './router.js';
import { CONFIG, isConfigured } from './config.js';
import * as Dashboard from './pages/dashboard.js';
import * as Users from './pages/users.js';
import * as Perms from './pages/permissions.js';
import * as Audit from './pages/audit.js';
import * as Backup from './pages/backup.js';
import * as Settings from './pages/settings.js';
import * as Notifs from './pages/notifications.js';
import * as Account from './pages/account.js';
import * as Placeholder from './pages/placeholder.js';
import * as More from './pages/more.js';

export const NAV = [
  { group: '工作', items: [
    { path: '/dashboard', label: '首頁', icon: 'home' },
    { path: '/module?id=models', label: '車型大廳', icon: 'car', module: 'models' },
    { path: '/module?id=calendar', label: '智慧月曆', icon: 'calendar', module: 'calendar' },
    { path: '/notifications', label: '通知', icon: 'bell' }] },
  { group: '客戶', items: [
    { path: '/module?id=customers', label: '客戶 CRM', icon: 'users', module: 'customers' },
    { path: '/module?id=vehicles', label: '車輛檔案', icon: 'car', module: 'vehicles' },
    { path: '/module?id=leads', label: '銷售商機', icon: 'chart', module: 'leads' },
    { path: '/module?id=insurance', label: '保險續約', icon: 'shield', module: 'insurance' }] },
  { group: '交易', items: [
    { path: '/module?id=pricing', label: '成交試算', icon: 'wallet', module: 'pricing' },
    { path: '/module?id=quotes', label: '報價', icon: 'file', module: 'quotes' },
    { path: '/module?id=orders', label: '新車訂單', icon: 'list', module: 'orders' },
    { path: '/module?id=delivery', label: '交車 SOP', icon: 'check', module: 'delivery' },
    { path: '/module?id=service', label: '售後工單', icon: 'settings', module: 'service' }] },
  { group: '贈品', items: [
    { path: '/module?id=gifts', label: '贈品／庫存', icon: 'gift', module: 'gifts' },
    { path: '/module?id=purchasing', label: '採購／月結', icon: 'truck', module: 'purchasing' }] },
  { group: '財務', items: [
    { path: '/module?id=bonus', label: '台數獎金', icon: 'chart', module: 'bonus' },
    { path: '/module?id=finance', label: '收支', icon: 'wallet', module: 'finance' },
    { path: '/module?id=budget', label: '預算', icon: 'wallet', module: 'budget' },
    { path: '/module?id=reports', label: '報表', icon: 'chart', module: 'reports' }] },
  { group: '設定', items: [
    { path: '/users', label: '帳號與邀請', icon: 'users', perm: ['system', 'manage'] },
    { path: '/permissions', label: '角色權限', icon: 'key', perm: ['system', 'manage'] },
    { path: '/audit', label: '操作紀錄', icon: 'list', perm: ['audit', 'read'] },
    { path: '/backup', label: '備份救援', icon: 'archive', perm: ['backup', 'read'] },
    { path: '/settings', label: '系統設定', icon: 'settings', perm: ['system', 'manage'] },
    { path: '/account', label: '我的帳號', icon: 'users' }] }
];

const BOTTOM = [
  { path: '/dashboard', label: '首頁', icon: 'home' },
  { path: '/module?id=models', label: '車型', icon: 'car' },
  { path: '/module?id=vehicles', label: '車輛客戶', icon: 'users' },
  { path: '/module?id=calendar', label: '月曆', icon: 'calendar' },
  { path: '/more', label: '更多', icon: 'more' }
];

export const state = { me: null, modules: [] };

export function can(resource, action) {
  const p = state.me && state.me.permissions;
  return !!(p && p[resource] && p[resource][action] && p[resource][action] !== 'none');
}

function fullPath() { return (location.hash || '#/dashboard').slice(1); }

function navLink(item, compact) {
  const active = fullPath() === item.path;
  const mod = item.module && state.modules.find((m) => m.id === item.module);
  return h('a', { class: 'nav', href: '#' + item.path, 'aria-current': active ? 'page' : null, title: item.label },
    icon(item.icon), h('span', { class: 'label' }, item.label),
    !compact && mod && mod.status !== 'IMPLEMENTED' ? h('span', { class: 'badge label' }, mod.status === 'PARTIAL' ? '部分' : '未實作') : null);
}

function shell(title, content) {
  const side = h('nav', { class: 'sidebar' + (localStorage.getItem('sos.ui.side') === 'collapsed' ? ' collapsed' : ''), 'aria-label': '主選單' },
    h('a', { class: 'brand side-brand', href: '#/dashboard', 'aria-label': 'SALES OS 首頁' }, seal(), h('span', { class: 'brand-text' }, 'SALES OS', h('small', null, '新車銷售經營'))),
    NAV.map((g) => {
      const items = g.items.filter((i) => !i.perm || can(i.perm[0], i.perm[1]));
      return items.length ? [h('div', { class: 'group-title' }, g.group), items.map((i) => navLink(i))] : null;
    }));
  const bottom = h('nav', { class: 'bottomnav', 'aria-label': '快速導覽' }, BOTTOM.map((i) => navLink(i, true)));
  const app = h('div', { class: 'app' + (side.classList.contains('collapsed') ? ' side-collapsed' : '') },
    h('a', { class: 'skip-link', href: '#main' }, '跳到主要內容'),
    h('header', { class: 'topbar' },
      h('button', { class: 'icon-btn only-desktop', 'aria-label': '收合側欄', onclick: () => {
        const c = side.classList.toggle('collapsed'); app.classList.toggle('side-collapsed', c);
        localStorage.setItem('sos.ui.side', c ? 'collapsed' : 'open'); // 僅 UI 偏好，非敏感資料
      } }, icon('menu')),
      h('span', { class: 'only-mobile' }, seal()),
      h('h1', null, title),
      h('div', { class: 'global-search' }, h('label', { class: 'sr-only', for: 'gsearch' }, '全域搜尋'),
        h('input', { id: 'gsearch', type: 'search', placeholder: '全域搜尋（Stage 2 實作）', disabled: true })),
      h('a', { class: 'icon-btn', href: '#/notifications', 'aria-label': '通知' }, icon('bell')),
      h('a', { class: 'icon-btn', href: '#/account', 'aria-label': '我的帳號' }, icon('users'))),
    side,
    h('main', { id: 'main', class: 'main', tabindex: '-1' }, content),
    bottom);
  return app;
}

export function seal(lg) { return h('span', { class: 'seal' + (lg ? ' lg' : ''), 'aria-hidden': 'true' }, '販'); }

function gate(title, lead, ...body) {
  return h('div', { class: 'gate' }, h('div', { class: 'gate-inner' },
    h('div', { class: 'brand' }, seal(true), h('span', null, 'SALES OS', h('small', null, '新車銷售經營'))),
    h('h1', null, title), lead ? h('p', { class: 'lead' }, lead) : null, ...body,
    h('p', { class: 'foot' }, '僅限受邀帳號使用｜版本 ' + CONFIG.APP_VERSION)));
}

function setupView() {
  return gate('尚未完成設定', '這個網站的 js/config.js 還沒有填入 LIFF ID 與 Apps Script 網址。',
    h('div', { class: 'notice warn' }, '請依安裝說明第 4 步，在 GitHub 編輯 js/config.js 的 LIFF_ID 與 API_URL，儲存後約 1 分鐘再重新開啟。'));
}

function errorView(message) {
  return gate('暫時無法開啟', message, h('button', { class: 'btn primary block', onclick: () => location.reload() }, '重新載入'));
}

function welcomeView(message) {
  return gate('歡迎回來', '請使用 LINE 帳號登入。', message ? h('div', { class: 'notice warn', role: 'alert' }, message) : null,
    h('button', { class: 'btn line block', onclick: () => lineLogin() }, '使用 LINE 登入'));
}

/** 尚未註冊：輸入管理員給的邀請碼 */
function inviteView(profile, onDone) {
  const code = h('input', { id: 'invite', autocomplete: 'one-time-code', maxlength: '64', autocapitalize: 'off', spellcheck: 'false' });
  const alias = h('input', { id: 'alias', maxlength: '40', value: profile && profile.displayName ? profile.displayName : '' });
  const err = h('div', { class: 'err', role: 'alert' });
  const btn = h('button', { class: 'btn primary block', onclick: async () => {
    err.textContent = '';
    if (code.value.trim().length < 16) { err.textContent = '請貼上完整的邀請碼'; code.focus(); return; }
    btn.disabled = true;
    try {
      const r = await api('auth.loginWithIdToken', { id_token: await idToken(), invite_code: code.value.trim(), alias: alias.value.trim() || undefined }, 'reg-' + Date.now(), { silent: true });
      const data = r.replayed ? r.data : r;
      Session.set(data.session.session_token, data.user);
      onDone();
    } catch (e) {
      err.textContent = e.code === 'AUTH_REQUIRED' ? 'LINE 驗證已過期，正在重新登入…' : e.message;
      if (e.code === 'AUTH_REQUIRED') setTimeout(() => refreshLineLogin(), 800);
    } finally { btn.disabled = false; }
  } }, '加入');
  return gate('初次使用', (profile && profile.displayName ? profile.displayName + '，' : '') + '請輸入管理員提供的邀請碼。',
    h('div', { class: 'stack' },
      h('div', { class: 'field' }, h('label', { for: 'invite', class: 'req' }, '邀請碼'), code, err),
      h('div', { class: 'field' }, h('label', { for: 'alias' }, '在系統中顯示的名稱'), alias, h('div', { class: 'hint' }, '身分以 LINE 帳號驗證，名稱可由管理員修改')),
      btn));
}

const root = () => document.getElementById('root');

async function loadMe() {
  const [me, modules] = await Promise.all([api('auth.me'), api('modules.status')]);
  state.me = me; state.modules = modules;
}

/** 以 LIFF ID token 換取 ERP session。回傳 'ok' | 'invite' | 'login' */
async function signIn() {
  const tok = await idToken();
  if (!tok) return 'login';
  try {
    const r = await api('auth.loginWithIdToken', { id_token: tok }, 'login-' + Date.now(), { silent: true });
    const data = r.replayed ? r.data : r;
    Session.set(data.session.session_token, data.user);
    return 'ok';
  } catch (e) {
    if (e.code === 'FORBIDDEN' && /尚未獲授權/.test(e.message)) return 'invite';
    if (e.code === 'AUTH_REQUIRED' && mayAutoRelogin()) { await refreshLineLogin(); return 'wait'; }
    throw e;
  }
}

async function boot() {
  setDisplayMode(sessionStorage.getItem('sos.displayMode'));
  window.addEventListener('offline', () => { document.getElementById('offline').hidden = false; });
  window.addEventListener('online', () => { document.getElementById('offline').hidden = true; });
  if (!isConfigured()) { mount(root(), setupView()); return; }
  try { await loadLiff(); }
  catch (e) { mount(root(), errorView('LINE LIFF 無法初始化：' + (e.message || e) + '。請確認 LIFF ID 正確，且 LIFF 的 Endpoint URL 與目前網址相同。')); return; }

  onAuthRequired(() => {
    Session.clear(); state.me = null;
    if (mayAutoRelogin()) location.reload(); else mount(root(), welcomeView('登入已失效，請重新登入'));
  });
  onReauthRequired(() => {
    const d = dialog({ title: '需要再次確認身分', body: h('p', null, '匯出、下載救援包、復原與權限變更屬於敏感操作，需要用 LINE 再確認一次。確認後請再執行一次剛才的操作。'),
      actions: [h('button', { class: 'btn ghost', onclick: () => d.close() }, '取消'),
        h('button', { class: 'btn primary', onclick: () => refreshLineLogin('reauth') }, '用 LINE 確認')] });
  });

  const pendingReauth = takeReauthPending();
  if (pendingReauth && Session.token()) {
    try { await api('auth.reauth', { id_token: await idToken() }, 'reauth-' + Date.now(), { silent: true }); toast('已確認身分，請再執行一次剛才的操作', 'ok'); }
    catch (e) { toast('身分確認未完成：' + e.message, 'bad'); }
    if (location.hash !== pendingReauth) location.hash = pendingReauth;
  }

  if (!Session.token()) {
    let r;
    try { r = await signIn(); } catch (e) { mount(root(), errorView(e.message)); return; }
    if (r === 'wait') return;
    if (r === 'login') { mount(root(), welcomeView()); return; }
    if (r === 'invite') { mount(root(), inviteView(await lineProfile(), () => location.reload())); return; }
  }
  try { await loadMe(); } catch (e) { if (e.code !== 'AUTH_REQUIRED') mount(root(), errorView(e.message)); return; }

  route('/dashboard', Dashboard);
  route('/users', Users);
  route('/permissions', Perms);
  route('/audit', Audit);
  route('/backup', Backup);
  route('/settings', Settings);
  route('/notifications', Notifs);
  route('/account', Account);
  route('/module', Placeholder);
  route('/more', More);
  fallback(Dashboard);
  setGuard((def) => {
    if (def.perm && !can(def.perm[0], def.perm[1])) { toast('沒有權限開啟此頁', 'bad'); go('/dashboard'); return false; }
    return true;
  });
  setRenderer(async (def) => {
    const content = h('div');
    const title = typeof def.title === 'function' ? def.title(query()) : (def.title || 'SALES OS');
    mount(root(), shell(title, content));
    document.title = title + '｜SALES OS';
    await def.render(content, { state, can, query: query(), go, isMobile: isMobile(), inLine: inLineApp() });
  });
  window.matchMedia('(max-width: 767px)').addEventListener('change', () => rerender());
  start();
}

if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
boot();

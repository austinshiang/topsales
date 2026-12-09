/**
 * 應用外殼：手機底部導覽／電腦可收合側欄＋頂部搜尋（規格 §31.1–§31.2）。
 * 未實作的模組一律導向「未實作」說明頁，不顯示任何模擬資料。
 */
import { h, mount, icon, toast, dialog, isMobile } from './ui.js';
import { api, onAuthRequired, onReauthRequired, setDisplayMode, onStaleUpdate } from './api.js';
import { startBackground } from './prefetch.js';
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
import * as Models from './pages/models.js';
import * as Model from './pages/model.js';
import * as CatalogImport from './pages/catalog-import.js';
import * as List from './pages/list.js';
import * as View from './pages/view.js';
import * as Quick from './pages/quick.js';
import * as Calendar from './pages/calendar.js';
import * as Bundles from './pages/bundles.js';
import * as BatchPrice from './pages/batch-price.js';
import * as CustomerImport from './pages/customer-import.js';
import * as SearchPage from './pages/search.js';
import * as Inventory from './pages/inventory.js';
import * as Gifts from './pages/gifts.js';
import * as Gift from './pages/gift.js';
import * as Purchases from './pages/purchases.js';
import * as Purchase from './pages/purchase.js';
import * as Statements from './pages/statements.js';
import * as Statement from './pages/statement.js';
import * as Finance from './pages/finance.js';
import * as BudgetPage from './pages/budget.js';
import * as Advances from './pages/advances.js';
import * as Expenses from './pages/expenses.js';
import * as Recon from './pages/recon.js';
import * as Closing from './pages/closing.js';
import * as CashFlow from './pages/cashflow.js';
import * as Reports from './pages/reports.js';
import * as Deal from './pages/deal.js';
import * as Orders from './pages/orders.js';
import * as Order from './pages/order.js';
import * as Promotions from './pages/promotions.js';
import * as Bonus from './pages/bonus.js';
import * as Quotes from './pages/quotes.js';
import * as Quote from './pages/quote.js';
import * as DeliveryPage from './pages/delivery.js';
import * as InsurancePage from './pages/insurance.js';
import * as ServicePage from './pages/service.js';
import * as Customer360 from './pages/customer360.js';
import * as LeadsPage from './pages/leads.js';
import * as TradeInPage from './pages/tradein.js';
import * as Replacement from './pages/replacement.js';
import * as ComparePage from './pages/compare.js';
import * as LoanPage from './pages/loan.js';
import * as PrivacyPage from './pages/privacy.js';
import * as CrmSettings from './pages/crm-settings.js';
import * as OpsPage from './pages/ops.js';
import * as LinePage from './pages/line.js';
import * as OcrPage from './pages/ocr.js';
import * as OcrReview from './pages/ocr-review.js';
import * as PaymentsPage from './pages/payments.js';
import * as VendorComparePage from './pages/vendor-compare.js';
import * as TimelogPage from './pages/timelog.js';

export const NAV = [
  { group: '工作', items: [
    { path: '/dashboard', label: '首頁', icon: 'home' },
    { path: '/models', label: '車型大廳', icon: 'car' },
    { path: '/calendar', label: '月曆', icon: 'calendar' },
    { path: '/quick', label: '快速建檔', icon: 'plus' },
    { path: '/search', label: '搜尋', icon: 'search' },
    { path: '/notifications', label: '通知', icon: 'bell' }] },
  { group: '客戶', items: [
    { path: '/list?type=customers', label: '客戶', icon: 'users' },
    { path: '/list?type=vehicles', label: '車輛', icon: 'car' },
    { path: '/leads', label: '商機與月底候選', icon: 'chart', perm: ['customers', 'read'] },
    { path: '/customer360', label: '客戶整理', icon: 'users', perm: ['customers', 'read'] },
    { path: '/list?type=commitments', label: '承諾事項', icon: 'check' },
    { path: '/list?type=care', label: '關懷', icon: 'gift' },
    { path: '/list?type=testdrives', label: '試乘', icon: 'car' },
    { path: '/replacement', label: '換車商機', icon: 'chart', perm: ['customers', 'read'] },
    { path: '/list?type=templates', label: '訊息範本', icon: 'file' },
    { path: '/insurance', label: '保險續約', icon: 'shield', perm: ['customers', 'read'] },
    { path: '/ocr', label: '文件辨識', icon: 'file', perm: ['documents', 'read'] }] },
  { group: '交易', items: [
    { path: '/deal', label: '成交試算', icon: 'wallet', perm: ['internal_pricing', 'read'] },
    { path: '/quotes', label: '報價單', icon: 'file', perm: ['quotes', 'read'] },
    { path: '/orders', label: '新車訂單', icon: 'list', perm: ['customers', 'read'] },
    { path: '/promotions', label: '優惠活動', icon: 'tag', perm: ['rules', 'read'] },
    { path: '/list?type=announcements', label: '公司公告', icon: 'bell', perm: ['rules', 'read'] },
    { path: '/delivery', label: '交車 SOP', icon: 'check', perm: ['customers', 'read'] },
    { path: '/service', label: '售後與保固', icon: 'settings', perm: ['customers', 'read'] },
    { path: '/tradein', label: '舊車估價', icon: 'car', perm: ['customers', 'read'] },
    { path: '/compare', label: '車型比較', icon: 'list', perm: ['catalog', 'read'] },
    { path: '/loan', label: '貸款試算', icon: 'wallet', perm: ['catalog', 'read'] },
    { path: '/list?type=loans', label: '客戶貸款', icon: 'wallet', perm: ['customers', 'read'] },
    { path: '/timelog', label: '時間投入', icon: 'calendar', perm: ['customers', 'read'] }] },
  { group: '贈品', items: [
    { path: '/gifts', label: '贈品領用', icon: 'gift', perm: ['gifts', 'read'] },
    { path: '/inventory', label: '庫存', icon: 'archive', perm: ['gifts', 'read'] },
    { path: '/purchases', label: '採購單', icon: 'truck', perm: ['gifts', 'purchase'] },
    { path: '/statements', label: '廠商月結', icon: 'file', perm: ['gifts', 'purchase'] },
    { path: '/vendor-compare', label: '廠商比價', icon: 'tag', perm: ['internal_pricing', 'read'] },
    { path: '/list?type=vendorprices', label: '廠商報價', icon: 'tag', perm: ['gifts', 'read'] },
    { path: '/list?type=products', label: '商品資料', icon: 'tag', perm: ['gifts', 'read'] },
    { path: '/list?type=vendors', label: '廠商', icon: 'users', perm: ['gifts', 'read'] }] },
  { group: '財務', items: [
    { path: '/bonus', label: '台數獎金', icon: 'chart', perm: ['internal_pricing', 'read'] },
    { path: '/finance', label: '財務總覽', icon: 'wallet', perm: ['finance', 'read'] },
    { path: '/budget', label: '預算', icon: 'wallet', perm: ['finance', 'read'] },
    { path: '/advances', label: '代墊與訂金', icon: 'file', perm: ['finance', 'read'] },
    { path: '/expenses', label: '費用', icon: 'list', perm: ['finance', 'read'] },
    { path: '/payments', label: '收付款紀錄', icon: 'file', perm: ['finance', 'read'] },
    { path: '/list?type=marketing', label: '行銷成本', icon: 'wallet', perm: ['finance', 'read'] },
    { path: '/recon', label: '與公司對帳', icon: 'check', perm: ['finance', 'reconcile'] },
    { path: '/closing', label: '月結', icon: 'archive', perm: ['finance', 'read'] },
    { path: '/cashflow', label: '現金流', icon: 'chart', perm: ['finance', 'read'] },
    { path: '/reports', label: '經營報表', icon: 'chart', perm: ['finance', 'read'] }] },
  { group: '設定', items: [
    { path: '/users', label: '帳號與邀請', icon: 'users', perm: ['system', 'manage'] },
    { path: '/permissions', label: '角色權限', icon: 'key', perm: ['system', 'manage'] },
    { path: '/audit', label: '操作紀錄', icon: 'list', perm: ['audit', 'read'] },
    { path: '/backup', label: '備份救援', icon: 'archive', perm: ['backup', 'read'] },
    { path: '/settings', label: '系統設定', icon: 'settings', perm: ['system', 'manage'] },
    { path: '/settings-crm', label: '客戶與商機規則', icon: 'settings', perm: ['system', 'manage'] },
    { path: '/line', label: 'LINE 小幫手', icon: 'bell' },
    { path: '/ops', label: '環境與配額', icon: 'settings', perm: ['system', 'manage'] },
    { path: '/privacy', label: '個資管理', icon: 'key', perm: ['privacy', 'read'] },
    { path: '/account', label: '我的帳號', icon: 'users' }] }
];

const BOTTOM = [
  { path: '/dashboard', label: '首頁', icon: 'home' },
  { path: '/models', label: '車型', icon: 'car' },
  { path: '/list?type=customers', label: '客戶', icon: 'users' },
  { path: '/calendar', label: '月曆', icon: 'calendar' },
  { path: '/more', label: '更多', icon: 'more' }
];

export const state = { me: null, modules: [], env: null };

export function can(resource, action) {
  const p = state.me && state.me.permissions;
  if (resource === 'internal_pricing' && sessionStorage.getItem('sos.displayMode') === 'customer') return false;   // 客戶展示模式：隱藏內部價格畫面（後端同樣過濾）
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
    state.env && state.env.banner ? h('div', { class: 'env-banner', role: 'status' }, '目前是「' + state.env.label + '」環境：資料不是正式資料，LINE 推播預設不會送出。') : null,
    h('header', { class: 'topbar' },
      h('button', { class: 'icon-btn only-desktop', 'aria-label': '收合側欄', onclick: () => {
        const c = side.classList.toggle('collapsed'); app.classList.toggle('side-collapsed', c);
        localStorage.setItem('sos.ui.side', c ? 'collapsed' : 'open'); // 僅 UI 偏好，非敏感資料
      } }, icon('menu')),
      h('span', { class: 'only-mobile' }, seal()),
      h('h1', null, title),
      h('div', { class: 'global-search' }, h('label', { class: 'sr-only', for: 'gsearch' }, '全域搜尋'),
        (() => { const i = h('input', { id: 'gsearch', type: 'search', placeholder: '搜尋客戶、電話、車牌、車型' });
          i.addEventListener('keydown', (e) => { if (e.key === 'Enter' && i.value.trim()) location.hash = '#/search?q=' + encodeURIComponent(i.value.trim()); }); return i; })()),
      h('a', { class: 'icon-btn only-mobile', href: '#/search', 'aria-label': '搜尋' }, icon('search')),
      h('a', { class: 'icon-btn', href: '#/notifications', 'aria-label': '通知' }, icon('bell')),
      h('a', { class: 'icon-btn', href: '#/account', 'aria-label': '我的帳號' }, icon('users'))),
    side,
    h('main', { id: 'main', class: 'main', tabindex: '-1' }, state.versionWarning ? h('div', { class: 'notice warn', role: 'alert', style: 'margin-bottom:16px' }, state.versionWarning) : null, content),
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
  const [me, modules, health] = await Promise.all([api('auth.me'), api('modules.status'), api('system.health')]);
  state.me = me; state.modules = modules; state.env = health.env || null;
  const mm = (v) => String(v || '').split('.').slice(0, 2).join('.');
  if (mm(health.app_version) !== mm(CONFIG.APP_VERSION)) {
    state.versionWarning = '版本不一致：網站是 ' + CONFIG.APP_VERSION + '，後端是 ' + health.app_version + '。' +
      (mm(health.app_version) < mm(CONFIG.APP_VERSION) ? '請到 Apps Script 換上新版 SalesOS.gs，並在「管理部署作業」部署新版本（安裝說明「更新後端」）。' : '請把新版網站檔案上傳到 GitHub（保留你的 js/config.js）。') +
      '在兩邊一致之前，部分功能會無法使用。';
  }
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
  route('/models', Models);
  route('/model', Model);
  route('/catalog-import', CatalogImport);
  route('/list', List);
  route('/view', View);
  route('/quick', Quick);
  route('/calendar', Calendar);
  route('/search', SearchPage);
  route('/inventory', Inventory);
  route('/gifts', Gifts);
  route('/bundles', Bundles);
  route('/batch-price', BatchPrice);
  route('/customer-import', CustomerImport);
  route('/gift', Gift);
  route('/purchases', Purchases);
  route('/purchase', Purchase);
  route('/statements', Statements);
  route('/statement', Statement);
  route('/finance', Finance);
  route('/budget', BudgetPage);
  route('/advances', Advances);
  route('/expenses', Expenses);
  route('/recon', Recon);
  route('/closing', Closing);
  route('/cashflow', CashFlow);
  route('/reports', Reports);
  route('/deal', Deal);
  route('/orders', Orders);
  route('/order', Order);
  route('/promotions', Promotions);
  route('/bonus', Bonus);
  route('/quotes', Quotes);
  route('/quote', Quote);
  route('/delivery', DeliveryPage);
  route('/insurance', InsurancePage);
  route('/service', ServicePage);
  route('/customer360', Customer360);
  route('/leads', LeadsPage);
  route('/tradein', TradeInPage);
  route('/replacement', Replacement);
  route('/compare', ComparePage);
  route('/loan', LoanPage);
  route('/payments', PaymentsPage);
  route('/vendor-compare', VendorComparePage);
  route('/timelog', TimelogPage);
  route('/privacy', PrivacyPage);
  route('/settings-crm', CrmSettings);
  route('/ops', OpsPage);
  route('/line', LinePage);
  route('/ocr', OcrPage);
  route('/ocr-review', OcrReview);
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
  // 手機／電腦版面切換時重繪；但畫面上有填到一半的表單就不重繪，避免旋轉平板時資料消失
  window.matchMedia('(max-width: 767px)').addEventListener('change', () => {
    const typing = document.querySelector('.overlay, main .steps, main .car-picker, main form') || [...document.querySelectorAll('main input:not([type=search]), main textarea')].some((i) => i.value);
    if (!typing) rerender();
  });
  // 先顯示舊資料、背景更新後資料真的有變：沒有在輸入、沒有開著視窗時自動重畫目前頁面（每次進頁面最多一次）
  let lastInput = 0, autoRefreshed = 0;
  ['input', 'keydown', 'pointerdown', 'touchstart'].forEach((ev) => document.addEventListener(ev, () => { lastInput = Date.now(); }, { passive: true, capture: true }));
  window.addEventListener('hashchange', () => { autoRefreshed = 0; });
  onStaleUpdate(() => {
    if (autoRefreshed >= 1 || document.hidden) return;
    const a = document.activeElement;
    const busyUi = document.querySelector('.overlay, .dialog, main .steps, main form') || (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) ||
      [...document.querySelectorAll('main input:not([type=search]):not([type=hidden]), main textarea')].some((i) => i.value);
    if (busyUi || Date.now() - lastInput < 1500) return;
    autoRefreshed++; rerender();
  });
  start();
  startBackground();
}

if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
boot();

/**
 * 首頁：系統健康（備份、稽核、通知）＋經營概況（損益、待收待付、預算、現金流、月結、商機、贈品）。
 * 全部是後端即時資料，沒有權限的區塊不顯示；預估與已確認分開標示。
 */
import { h, mount, icon, loading, errorState, badgeForState, fmtDateTime, toast, busy, newKey } from '../ui.js';
import { api, apiBatch, getTiming } from '../api.js';
import { catalogList, carVisual } from '../car-visual.js';

export const title = '首頁';

function kpi(label, value, sub, href, ic, tone) {
  const inner = [h('h3', null, icon(ic), label), h('div', { class: 'big', style: tone ? `color:var(--c-${tone})` : null }, value), sub ? h('div', { class: 'meta' }, sub) : null];
  return href ? h('a', { class: 'card clickable', href, style: 'text-decoration:none;color:inherit' }, inner) : h('div', { class: 'card' }, inner);
}

const ntd = (v) => (v === null || v === undefined ? '未設定' : (v < 0 ? '−' : '') + 'NT$ ' + Math.abs(Math.round(v)).toLocaleString('zh-TW'));

/** 經營決策區塊：全部來自 dashboard.business 的即時資料；沒有權限的區塊不顯示 */
const RANGE_LABEL = { MONTH: '本月', QUARTER: '本季', YEAR: '本年' };

/** 應收帳齡與對象別（尚未到期／逾期天數），金額為待收餘額 */
function agingCard(r) {
  if (!r || !r.aging) return null;
  const a = r.aging, tot = (a.not_due + a.d1_30 + a.d31_60 + a.d61_plus) || 0;
  const seg = (v, cls) => (tot && v ? h('span', { class: 'seg ' + cls, style: 'flex:' + v, title: ntd(v) }) : null);
  const PARTY = { CUSTOMER: '客戶', COMPANY: '公司', VENDOR: '廠商', OTHER: '其他' };
  return h('div', { class: 'card' }, h('h3', null, icon('file'), '待收明細'),
    tot ? h('div', { class: 'meter', role: 'img', 'aria-label': '待收帳齡比例' }, seg(a.not_due, 'ok'), seg(a.d1_30, 'warn'), seg(a.d31_60, 'warn'), seg(a.d61_plus, 'bad')) : null,
    h('dl', { class: 'facts' }, h('dt', null, '尚未到期'), h('dd', null, ntd(a.not_due)), h('dt', null, '逾期 1–30 天'), h('dd', null, ntd(a.d1_30)),
      h('dt', null, '逾期 31–60 天'), h('dd', null, ntd(a.d31_60)), h('dt', null, '逾期 61 天以上'), h('dd', { class: a.d61_plus ? 'neg' : '' }, ntd(a.d61_plus))),
    Object.keys(r.by_party || {}).length ? h('div', { class: 'meta' }, '對象：' + Object.entries(r.by_party).map(([k, v]) => (PARTY[k] || k) + ' ' + ntd(v)).join('　')) : null);
}

/** 風險彙整：把各處散落的提醒依嚴重度排在一起；只列真實存在的項目 */
function riskCard(b, agendaOverdue) {
  const hi = [], mid = [];
  if (b.receivables && b.receivables.aging && b.receivables.aging.d61_plus) hi.push(['有待收款逾期超過 61 天：' + ntd(b.receivables.aging.d61_plus), '#/cashflow']);
  if (b.cash && b.cash.d30 && b.cash.d30.gap) hi.push(['30 天內現金可能缺口 ' + ntd(b.cash.d30.gap), '#/cashflow']);
  if (b.budget && b.budget.over && b.budget.over.length) hi.push(['預算超支：' + b.budget.over.map((x) => x.label).join('、'), '#/budget']);
  if (b.closing && b.closing.overdue && b.closing.overdue.length) hi.push(['尚未關帳：' + b.closing.overdue.join('、'), '#/closing']);
  if (b.gifts && b.gifts.out) mid.push(['有 ' + b.gifts.out + ' 項贈品缺貨', '#/inventory']);
  if (b.receivables && b.receivables.advances_overdue) mid.push([b.receivables.advances_overdue + ' 筆代墊逾期未收', '#/advances']);
  if (agendaOverdue) mid.push([agendaOverdue + ' 件待辦已逾期', '#/calendar']);
  if (b.recon && b.recon.open) mid.push([b.recon.open + ' 份對帳尚未完成', '#/recon']);
  const row = (t, href, bad) => h('a', { class: 'list-item entity-row', href }, h('span', { class: 'badge ' + (bad ? 'bad' : 'warn') }, bad ? '高' : '中'), h('div', { class: 'grow' }, h('div', { class: 'title' }, t)));
  return h('div', { class: 'card' }, h('h3', null, icon('alert'), '風險彙整'),
    hi.length + mid.length ? h('div', { class: 'list' }, hi.map(([t, hr]) => row(t, hr, true)), mid.map(([t, hr]) => row(t, hr, false))) : h('p', { class: 'meta' }, '目前沒有需要處理的風險項目'));
}

function businessSection(b, can, opts) {
  opts = opts || {};
  const RL = RANGE_LABEL[b.range] || '本月';
  const blocks = [];
  const todo = [];
  if (b.closing && b.closing.overdue.length) todo.push(['有月份還沒關帳：' + b.closing.overdue.join('、'), '#/closing']);
  if (b.recon && b.recon.pending.length) todo.push(['可與公司對帳：' + b.recon.pending.map((x) => x.type_label).join('、'), '#/recon']);
  if (b.recon && b.recon.open) todo.push([b.recon.open + ' 份對帳尚未完成', '#/recon']);
  if (b.receivables && b.receivables.advances_overdue) todo.push([b.receivables.advances_overdue + ' 筆代墊逾期未收', '#/advances']);
  if (b.budget && b.budget.over.length) todo.push(['預算超支：' + b.budget.over.map((x) => x.label).join('、'), '#/budget']);
  if (b.gifts && (b.gifts.out || b.gifts.low)) todo.push(['贈品庫存：缺貨 ' + b.gifts.out + ' 項、偏低 ' + b.gifts.low + ' 項', '#/inventory']);
  if (todo.length) blocks.push(h('div', { class: 'stack', 'aria-label': '待辦提醒' }, todo.map(([t, href]) => h('a', { class: 'notice warn', href, style: 'display:flex;gap:8px;text-decoration:none;color:inherit' }, icon('alert'), t))));
  if (b.pnl) {
    blocks.push(h('div', { class: 'grid cols-2-sm cols-4' },
      kpi(RL + '收入', ntd(b.pnl.income), '已確認 ' + ntd(b.pnl.income_confirmed) + '　預估 ' + ntd(b.pnl.income_estimated), '#/reports?kind=monthly', 'chart'),
      kpi(RL + '費用', ntd(b.pnl.expense), null, '#/expenses', 'wallet'),
      kpi(RL + '淨利', ntd(b.pnl.net), '含預估收入', '#/reports?kind=monthly', 'chart', b.pnl.net < 0 ? 'loss' : null),
      kpi('待收／待付', ntd(b.receivables.total) + ' ／ ' + ntd(b.receivables.payables), b.receivables.overdue ? '逾期 ' + ntd(b.receivables.overdue) : '代墊 ' + ntd(b.receivables.advances), '#/cashflow', 'file')));
    const cash = b.cash;
    blocks.push(h('div', { class: 'grid cols-2-sm cols-4' },
      kpi('預算可用', b.budget.count ? ntd(b.budget.totals.available) : '尚未設定', b.budget.count ? '已使用 ' + ntd(b.budget.totals.consumed) + '　承諾 ' + ntd(b.budget.totals.commitments) : '到「預算」建立本月額度', '#/budget', 'wallet', b.budget.totals.overrun ? 'loss' : null),
      kpi('7 天現金淨額', ntd(cash.d7.net), cash.d7.projected_balance !== null ? '預計餘額 ' + ntd(cash.d7.projected_balance) : '設定期初現金後可推算餘額', '#/cashflow', 'refresh', cash.d7.gap ? 'loss' : null),
      kpi('30 天現金淨額', ntd(cash.d30.net), cash.d30.gap ? '可能缺口 ' + ntd(cash.d30.gap) : (cash.undated.in || cash.undated.out ? '另有未排定日期款項' : null), '#/cashflow', 'refresh', cash.d30.gap ? 'loss' : null),
      kpi('本月狀態', b.closing.current_state === 'CLOSED' ? '已關帳' : '進行中', b.closing.overdue.length ? '待關帳 ' + b.closing.overdue.length + ' 個月' : null, '#/closing', 'archive')));
  }
  if (b.receivables) blocks.push(h('div', { class: 'grid cols-2-sm cols-3' }, agingCard(b.receivables), riskCard(b, opts.agendaOverdue || 0)));
  else blocks.push(h('div', { class: 'grid cols-2-sm cols-3' }, riskCard(b, opts.agendaOverdue || 0)));
  const ops = [kpi('商機進行中', String(b.leads.open), '洽談中 ' + b.leads.negotiating + '　預計' + RL + '成交 ' + b.leads.month_end + (b.leads.amount ? '　預估 ' + ntd(b.leads.amount) : ''), '#/leads', 'chart')];
  if (b.gifts) ops.push(kpi('贈品', '缺貨 ' + b.gifts.out + '／偏低 ' + b.gifts.low, b.gifts.reserved_gifts + ' 張領用單待處理', '#/gifts', 'gift', b.gifts.out ? 'loss' : null));
  blocks.push(h('div', { class: 'grid cols-2-sm cols-4' }, ops));
  return h('section', { class: 'stack', style: 'margin-top:24px', 'aria-labelledby': 'biz-h' }, h('h3', { id: 'biz-h' }, '經營概況　' + (b.range === 'MONTH' ? b.period : b.periods[0] + ' ～ ' + b.periods[b.periods.length - 1])), blocks);
}

export async function render(el, { state, can }) {
  mount(el, loading());
  // 首頁需要的資料一次請求取回（原本是 6 次連續往返）；結果同時進入 api 快取，下面各段照原本寫法取用即可立即命中
  {
    const t = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10), ym = t.slice(0, 7);
    const pre = [{ action: 'dashboard.summary' }, { action: 'calendar.agenda', payload: { from: t, to: t } }, { action: 'dashboard.business', payload: { period: ym, range: 'MONTH' } }, { action: 'catalog.list' }];
    if (can('internal_pricing', 'read')) pre.push({ action: 'bonus.status', payload: {} }, { action: 'orders.list', payload: {} });
    if (can('rules', 'read')) pre.push({ action: 'entity.list', payload: { type: 'announcements', filters: { state: 'ACTIVE' }, page: 1, page_size: 20 } });
    await apiBatch(pre);
  }
  let d;
  try { d = await api('dashboard.summary'); } catch (e) { mount(el, errorState(e, () => render(el, { state, can }))); return; }
  const cards = [];
  if (d.backup) {
    const last = d.backup.last;
    cards.push(kpi('最近備份', last ? fmtDateTime(last.created_at) : '尚無備份', last ? null : '請立即建立第一份備份', '#/backup', 'archive', last ? null : 'loss'));
    cards.push(h('a', { class: 'card clickable', href: '#/backup', style: 'text-decoration:none;color:inherit' },
      h('h3', null, icon('shield'), '備份狀態'), last ? badgeForState(last.state) : h('span', { class: 'badge bad' }, '無'),
      h('div', { class: 'meta' }, '最近已驗證：' + (d.backup.last_verified ? fmtDateTime(d.backup.last_verified.created_at) : '無')),
      d.backup.failed_recent ? h('div', { class: 'meta', style: 'color:var(--c-loss)' }, `近 14 份中 ${d.backup.failed_recent} 份失敗`) : null));
  }
  cards.push(kpi('未讀通知', String(d.notifications_unread), null, '#/notifications', 'bell'));
  if (d.users) cards.push(kpi('啟用帳號', String(d.users.active), null, '#/users', 'users'));
  if (d.audit_24h) cards.push(kpi('24 小時拒絕／失敗', `${d.audit_24h.denied} / ${d.audit_24h.failed}`, '登入拒絕、權限拒絕、操作失敗', '#/audit', 'alert', (d.audit_24h.denied + d.audit_24h.failed) ? 'warn' : null));
  if (d.pending_operations !== undefined) cards.push(kpi('待處理操作', String(d.pending_operations), '中斷或需人工確認的寫入', '#/backup', 'refresh', d.pending_operations ? 'loss' : null));
  if (d.schema && d.schema.current === false) {
    const up = h('button', { class: 'btn primary sm', type: 'button', onclick: () => busy(up, async () => {
      try { const r = await api('system.migrate', { reason: '首頁提示：資料庫結構升級到目前版本' }, newKey('migrate')); toast('資料庫已升級（變更 ' + r.changes.length + ' 項）', 'ok'); render(el, { state, can }); }
      catch (e) { if (e.code !== 'REAUTH_REQUIRED') toast(e.message, 'bad'); }
    }) }, h('span', { class: 'lbl' }, '立即升級資料庫'));
    cards.unshift(h('div', { class: 'notice warn', role: 'alert' }, h('div', null, '資料庫結構還沒升級到這個版本。系統已自動補上缺少的工作表與欄位，功能可以正常使用；仍建議執行一次升級，讓版本紀錄一致（升級前會自動建立救援快照，不會刪除或改動既有資料）。'), h('div', { style: 'margin-top:8px' }, up)));
  }
  if (d.maintenance) cards.unshift(h('div', { class: 'notice warn', role: 'alert' }, '系統維護模式中：暫停寫入、通知與排程'));

  let today = null;
  try { const t = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10); const ag = await api('calendar.agenda', { from: t, to: t }); today = ag; } catch (e) { today = null; }
  // 台數獎金（真實資料；未設定規則時明確說明）
  let bonusSec = null;
  if (can('internal_pricing', 'read')) {
    try {
      const b = await api('bonus.status', {});
      const orders = await api('orders.list', {}).catch(() => []);
      const ym = b.period;
      const signed = orders.filter((o) => o.signed_on.slice(0, 7) === ym && o.state !== 'CANCELLED').length;
      const delivered = orders.filter((o) => o.delivered_on && o.delivered_on.slice(0, 7) === ym).length;
      bonusSec = h('section', { style: 'margin-top:24px' }, h('div', { class: 'row' }, h('h3', { class: 'spacer' }, ym.replace('-', ' 年 ') + ' 月'), h('a', { class: 'btn ghost sm', href: '#/bonus' }, '台數獎金')),
        h('div', { class: 'grid cols-2-sm cols-4' }, kpi('本月簽約', signed + ' 台', null, '#/orders', 'list'), kpi('本月交車', delivered + ' 台', null, '#/orders?state=DELIVERED', 'check'),
          ...(b.rules.length ? b.rules.slice(0, 2).map((r) => kpi(r.name + (r.is_test_data ? '（測試）' : ''), 'NT$ ' + r.amount.toLocaleString('zh-TW'),
            r.units + ' 台已認列　' + (r.units_to_next === null ? '已達最高級距' : '再 ' + r.units_to_next + ' 台升級') + '　下一台 +' + r.next_unit_increment.toLocaleString('zh-TW'), '#/bonus', 'chart', r.is_test_data ? 'warn' : null))
            : [kpi('台數獎金', '未設定', '請依公司公告建立規則', '#/bonus', 'chart', 'warn')])));
    } catch (e) { bonusSec = null; }
  }
  // 公司公告：公告中且在有效日期內（置頂優先）；沒有權限或沒有公告就不顯示
  let annSec = null;
  if (can('rules', 'read')) {
    try {
      const t = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
      const a = await api('entity.list', { type: 'announcements', filters: { state: 'ACTIVE' }, page: 1, page_size: 20 });
      const live = a.items.filter((x) => (!x.start_date || x.start_date <= t) && (!x.end_date || x.end_date >= t)).sort((x, y) => Number(!!y.pinned) - Number(!!x.pinned)).slice(0, 3);
      if (live.length) annSec = h('section', { style: 'margin-top:24px' }, h('div', { class: 'row' }, h('h3', { class: 'spacer' }, '公司公告'), h('a', { class: 'btn ghost sm', href: '#/list?type=announcements' }, '全部')),
        h('div', { class: 'list' }, live.map((x) => h('a', { class: 'list-item entity-row', href: '#/view?type=announcements&id=' + encodeURIComponent(x.announcement_id) },
          h('div', { class: 'grow' }, h('div', { class: 'title' }, x.title), h('div', { class: 'meta' }, [x.category, x.end_date ? '至 ' + x.end_date : null].filter(Boolean).join('　'))), x.pinned ? h('span', { class: 'badge' }, '置頂') : null))));
    } catch (e) { annSec = null; }
  }
  // 經營概況：期間可切換（本月／上月／本季／本年）；範圍為日曆區間，不代表公司的業績週期
  const bizBox = h('div');
  const nowYm = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 7);
  const prevYm = (() => { const [y, m] = nowYm.split('-').map(Number); return new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7); })();
  const RANGES = [['本月', nowYm, 'MONTH'], ['上月', prevYm, 'MONTH'], ['本季', nowYm, 'QUARTER'], ['本年', nowYm, 'YEAR']];
  let curR = 0;
  const rangeChips = h('div', { class: 'chips', role: 'group', 'aria-label': '經營概況期間' }, RANGES.map(([t], i) => h('button', { type: 'button', class: 'chip sm', 'aria-pressed': String(i === curR), onclick: () => {
    curR = i; rangeChips.querySelectorAll('.chip').forEach((c, k) => c.setAttribute('aria-pressed', String(k === i))); loadBiz();
  } }, t)));
  async function loadBiz() {
    mount(bizBox, loading());
    try { const [, period, range] = RANGES[curR]; mount(bizBox, businessSection(await api('dashboard.business', { period, range }), can, { agendaOverdue: today && today.overdue ? today.overdue.length : 0 })); }
    catch (e) { mount(bizBox, h('div', { class: 'notice warn' }, '經營概況暫時無法載入：' + e.message)); }
  }
  loadBiz();
  // 今日工作清單（來自月曆，前 6 件）
  const workSec = today && (today.items.length || (today.overdue && today.overdue.length)) ? h('section', { style: 'margin-top:24px', 'aria-labelledby': 'work-h' },
    h('div', { class: 'row' }, h('h3', { id: 'work-h', class: 'spacer' }, '今日工作清單'), h('a', { class: 'btn ghost sm', href: '#/calendar' }, '月曆')),
    h('div', { class: 'list' }, [...(today.overdue || []).slice(0, 3).map((it) => [it, true]), ...today.items.slice(0, 6).map((it) => [it, false])].slice(0, 6).map(([it, late]) =>
      h('a', { class: 'list-item entity-row', href: '#/calendar' }, h('div', { class: 'grow' }, h('div', { class: 'title' }, (it.time ? it.time + '　' : '') + it.title), it.note ? h('div', { class: 'meta' }, it.note) : null),
        late ? h('span', { class: 'badge bad' }, '逾期') : (it.done ? h('span', { class: 'badge ok' }, '完成') : null))))) : null;
  // 車型快選：點車型直接到車型頁（看顏色、版本、報價）
  const modelStrip = h('div', { class: 'model-strip', role: 'list' });
  catalogList().then((list) => { if (list && list.length) mount(modelStrip, list.slice(0, 12).map((m) => h('a', { class: 'cp-card', role: 'listitem', href: '#/model?id=' + encodeURIComponent(m.model_id) },
    carVisual({ series: m.series, body_type: m.body_type, thumb: m.cover_thumb, colors: m.colors }, { size: 'sm', caption: false }), h('span', { class: 'cp-name' }, m.series)))); }).catch(() => { /* 沒有權限或尚無車型：不顯示 */ });
  const modelSec = h('section', { style: 'margin-top:24px', 'aria-labelledby': 'mdl-h' }, h('div', { class: 'row' }, h('h3', { id: 'mdl-h', class: 'spacer' }, '車型快選'), h('a', { class: 'btn ghost sm', href: '#/models' }, '車型大廳')), modelStrip);
  mount(el,
    h('div', { class: 'page-head' }, h('h2', null, '經營主頁'), h('span', { class: 'meta' }, '資料時間 ' + fmtDateTime(d.generated_at))),
    h('div', { class: 'quick-actions' },
      h('a', { class: 'qa', href: '#/quick' }, icon('plus'), h('span', null, '快速建檔')),
      h('a', { class: 'qa', href: '#/calendar' }, icon('calendar'), h('span', null, '今日 ' + (today ? today.items.length : '—') + ' 件'), today && today.overdue.length ? h('small', { class: 'overdue' }, '逾期 ' + today.overdue.length) : null),
      h('a', { class: 'qa', href: '#/search' }, icon('search'), h('span', null, '搜尋')),
      h('a', { class: 'qa', href: '#/models' }, icon('car'), h('span', null, '車型大廳')),
      can('internal_pricing', 'read') ? h('a', { class: 'qa', href: '#/deal' }, icon('wallet'), h('span', null, '成交試算')) : null,
      can('quotes', 'write') ? h('a', { class: 'qa', href: '#/quotes' }, icon('file'), h('span', null, '報價')) : null,
      h('a', { class: 'qa', href: '#/orders' }, icon('list'), h('span', null, '訂單')),
      h('a', { class: 'qa', href: '#/leads' }, icon('chart'), h('span', null, '商機')),
      can('gifts', 'read') ? h('a', { class: 'qa', href: '#/gifts' }, icon('gift'), h('span', null, '贈品領用')) : null,
      h('a', { class: 'qa', href: '#/loan' }, icon('wallet'), h('span', null, '貸款試算')),
      h('a', { class: 'qa', href: '#/replacement' }, icon('refresh'), h('span', null, '換車名單'))),
    workSec,
    bonusSec,
    modelSec,
    h('section', { 'aria-labelledby': 'sys-h' }, h('h3', { id: 'sys-h', class: 'sr-only' }, '系統狀態'), h('div', { class: 'grid cols-2-sm cols-3 cols-4' }, cards)),
    annSec,
    h('div', { class: 'row', style: 'margin-top:24px' }, h('h3', { class: 'spacer' }, '期間'), rangeChips),
    bizBox,
    h('p', { class: 'meta', style: 'margin-top:16px' }, '計算口徑：' + d.basis),
    timingLine());
}

/** 最近一次向後端請求的時間：總共多久、其中伺服器處理多久（差距大代表時間花在網路或 Google 的轉送，不是資料量） */
function timingLine() {
  const t = getTiming();
  if (!t) return null;
  const sec = (ms) => (ms / 1000).toFixed(1) + ' 秒';
  return h('p', { class: 'meta' }, '最近一次載入：總共 ' + sec(t.total) + (t.server !== null ? '，其中伺服器處理 ' + sec(t.server) : '') + '。多數頁面在 30 秒內重複進入會直接顯示，並在背景更新。');
}

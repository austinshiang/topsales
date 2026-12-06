/**
 * 售後工單（§17）：進度、明細、成本與返佣（內部）、結算入帳、收付款、保固與索賠。
 * 沒有 id 時顯示保固看板；有 id 顯示工單明細與結算。
 */
import { h, mount, loading, errorState, empty, toast, newKey, busy, icon, confirmDanger } from '../ui.js';
import { api } from '../api.js';
import { ntd, formDialog, todayStr, stateBadge } from '../finance-ui.js';
import { openForm } from '../forms.js';

export const title = (q) => (q && q.get && q.get('id') ? '售後工單' : '售後與保固');
export const perm = ['customers', 'read'];

const STATE_KIND = { QUOTING: '', AWAIT_CUSTOMER: 'warn', AWAIT_BOOKING: 'warn', IN_PROGRESS: 'info', DONE: 'ok', SETTLED: 'ok', CANCELLED: 'bad' };
const FLOW = ['QUOTING', 'AWAIT_CUSTOMER', 'AWAIT_BOOKING', 'IN_PROGRESS', 'DONE', 'SETTLED'];
const BEARERS = [['PERSONAL', '我負擔'], ['VENDOR', '廠商負擔'], ['COMPANY', '公司負擔'], ['CUSTOMER', '客戶負擔']];

function flow(state) {
  const i = FLOW.indexOf(state);
  const labels = { QUOTING: '報價中', AWAIT_CUSTOMER: '待確認', AWAIT_BOOKING: '待預約', IN_PROGRESS: '進行中', DONE: '完工', SETTLED: '已結算' };
  return h('ol', { class: 'steps', 'aria-label': '工單進度' }, FLOW.map((s, k) => h('li', { class: k < i ? 'done' : k === i ? 'on' : null, 'aria-current': k === i ? 'step' : null }, labels[s])));
}

async function warrantyBoard(el, ctx) {
  mount(el, loading());
  let w;
  try { w = await api('service.warranty', {}); } catch (e) { mount(el, errorState(e, () => warrantyBoard(el, ctx))); return; }
  const row = (s, tone) => h('a', { class: 'list-item entity-row', href: '#/service?id=' + encodeURIComponent(s.service_id), style: 'text-decoration:none;color:inherit' },
    h('div', { class: 'grow' }, h('div', { class: 'title' }, (s.vehicle || '') + '　' + s.type_label), h('div', { class: 'meta' }, [s.display_no, s.customer].filter(Boolean).join('｜'))),
    h('span', { class: 'badge ' + tone }, s.warranty.days_left < 0 ? '已過期 ' + Math.abs(s.warranty.days_left) + ' 天' : s.warranty.days_left + ' 天後到期'), h('span', { class: 'meta' }, s.warranty_until));
  mount(el, h('div', { class: 'page-head' }, h('h2', null, '售後與保固'), ctx.can('customers', 'write') ? h('button', { class: 'btn primary', onclick: () => openForm('service', { onSaved: (r) => { location.hash = '#/service?id=' + encodeURIComponent(r.service_id); } }) }, icon('plus'), '新增工單') : null),
    h('p', { class: 'meta' }, '保固日期是你在工單上填寫的資料，正式保固條件以公司／廠商文件為準。'),
    h('section', null, h('h3', null, w.warn_days + ' 天內到期（' + w.expiring.length + '）'), w.expiring.length ? h('div', { class: 'list' }, w.expiring.map((s) => row(s, 'warn'))) : empty('沒有即將到期的保固')),
    h('section', { style: 'margin-top:20px' }, h('h3', null, '最近已到期（' + w.expired_recent.length + '）'), w.expired_recent.length ? h('div', { class: 'list' }, w.expired_recent.map((s) => row(s, 'bad'))) : empty('沒有')),
    h('p', { class: 'meta', style: 'margin-top:12px' }, '另有 ' + w.active_count + ' 張保固期間內的工單。'),
    h('div', { class: 'row', style: 'margin-top:12px' }, h('a', { class: 'btn', href: '#/list?type=service' }, '所有工單清單')));
}

function itemForm(d, it, ctx, reload) {
  const internal = ctx.can('internal_pricing', 'read');
  formDialog({ title: it ? '修改明細' : '新增明細', submitText: '儲存', lead: internal ? '成本與返佣只有你看得到，不會出現在客戶單據。' : null,
    fields: [{ name: 'description', label: '項目', type: 'text', required: true, value: it ? it.description : '' }, { name: 'qty', label: '數量', type: 'number', min: 1, value: it ? it.qty : 1 },
      { name: 'sales_amount', label: '客戶價（元）', type: 'number', min: 0, required: true, value: it ? it.sales_amount : null }]
      .concat(internal ? [{ name: 'cost', label: '成本（元）', type: 'number', min: 0, value: it ? it.cost : null, hint: '不知道可先留空，結算時會提醒。' }, { name: 'rebate', label: '廠商返佣（元）', type: 'number', min: 0, value: it ? it.rebate : null }] : []),
    onSubmit: async (v, key) => {
      const body = { service_id: d.service.service_id, description: v.description, qty: v.qty || 1, sales_amount: v.sales_amount };
      if (it) { body.service_item_id = it.service_item_id; body.expected_row_version = it.row_version; }
      if (internal) { body.cost = v.cost; body.rebate = v.rebate; }
      await api('service.itemSave', body, key); toast('已儲存', 'ok'); reload();
    } });
}

function settleForm(d, reload) {
  const t = d.totals;
  formDialog({ title: '結算並入帳', lead: `客戶款項 ${ntd(t.sales)}` + (t.cost !== undefined ? `；成本 ${ntd(t.cost)}；返佣 ${ntd(t.rebate)}` : '') + '。結算會建立應收／應付與帳本分錄，只入帳一次；之後要改需先「撤銷結算」。', submitText: '確認結算',
    fields: [{ name: 'cost_bearer', label: '成本由誰負擔', type: 'chips', required: true, value: d.service.cost_bearer || null, options: BEARERS, hint: '只有「我負擔」才會記為你的個人費用；其他只記錄、不計入個人損益。' },
      { name: 'settled_on', label: '結算日', type: 'date', value: todayStr() },
      t.missing_cost ? { name: 'allow_missing_cost', label: '未填成本', type: 'check', checkLabel: `有 ${t.missing_cost} 筆明細沒填成本，以 0 計`, showIf: (v) => v.cost_bearer === 'PERSONAL' } : null].filter(Boolean),
    onSubmit: async (v, key) => { await api('service.settle', { service_id: d.service.service_id, cost_bearer: v.cost_bearer, settled_on: v.settled_on || undefined, allow_missing_cost: !!v.allow_missing_cost }, key); toast('已結算', 'ok'); reload(); } });
}

function payForm(o, reload) {
  const left = o.total - o.paid;
  formDialog({ title: (o.direction === 'RECEIVABLE' ? '登記收款：' : '登記付款：') + o.label, lead: `未收付餘額 ${ntd(left)}`, submitText: '登記',
    fields: [{ name: 'amount', label: '金額（元）', type: 'number', min: 1, required: true, value: left }, { name: 'paid_on', label: '日期', type: 'date', value: todayStr() },
      { name: 'method', label: '方式', type: 'chips', options: [['現金', '現金'], ['轉帳', '轉帳'], ['刷卡', '刷卡'], ['支票', '支票']] }],
    onSubmit: async (v, key) => { await api('obligations.pay', { obligation_id: o.obligation_id, amount: v.amount, paid_on: v.paid_on || undefined, method: v.method || undefined }, key); toast('已登記', 'ok'); reload(); } });
}

async function detail(el, ctx, id) {
  const reload = () => detail(el, ctx, id);
  mount(el, loading());
  let d;
  try { d = await api('service.get', { service_id: id }); } catch (e) { mount(el, errorState(e, reload)); return; }
  const s = d.service, canWrite = ctx.can('customers', 'write'), canPost = ctx.can('finance', 'post'), editable = canWrite && !['SETTLED', 'CANCELLED'].includes(s.state);
  const act = (fn) => async (e) => { await busy(e.currentTarget, async () => { try { await fn(); } catch (x) { toast(x.message, 'bad'); } }); };
  const advance = (state, label) => h('button', { class: 'btn' + (state === 'CANCELLED' ? ' ghost' : ' primary'), onclick: act(async () => {
    let reason;
    if (state === 'CANCELLED') { const c = await confirmDanger({ title: '取消工單', impact: s.display_no + '：取消後仍可保留紀錄。', confirmText: '取消工單', requireReason: true }); if (!c.ok) return; reason = c.reason; }
    await api('service.advance', { service_id: id, state, reason, expected_row_version: s.row_version }, newKey('svc-adv')); toast('已更新', 'ok'); reload();
  }) }, label);
  const nexts = canWrite ? s.next_states.filter((n) => n.state !== 'SETTLED') : [];
  const profit = d.totals.profit;
  mount(el,
    h('a', { class: 'back', href: '#/service' }, '← 售後與保固'),
    h('header', { class: 'entity-hero' }, h('div', { class: 'row' }, h('h2', { class: 'spacer' }, (s.vehicle || '') + '　' + s.type_label), stateBadge(s.state_label, STATE_KIND[s.state])),
      h('p', { class: 'meta' }, [s.display_no, s.customer, s.vendor ? '廠商：' + s.vendor : null, s.date].filter(Boolean).join('　')), s.state !== 'CANCELLED' ? flow(s.state) : null,
      s.origin ? h('p', { class: 'meta' }, '索賠自 ', h('a', { href: '#/service?id=' + encodeURIComponent(s.origin_service_id) }, s.origin)) : null,
      s.request ? h('p', null, s.request) : null,
      s.cancel_reason ? h('div', { class: 'notice warn' }, '取消原因：' + s.cancel_reason) : null,
      h('div', { class: 'row' }, nexts.map((n) => advance(n.state, n.state === 'CANCELLED' ? '取消工單' : '→ ' + n.label)),
        s.state === 'DONE' && canPost ? h('button', { class: 'btn primary', onclick: () => settleForm(d, reload) }, '結算並入帳') : null,
        d.can_reverse ? h('button', { class: 'btn ghost', onclick: act(async () => { const c = await confirmDanger({ title: '撤銷結算', impact: '會沖銷已入帳的分錄並取消未收付的款項；已有收付款登記時無法撤銷。', confirmText: '撤銷', requireReason: true }); if (!c.ok) return; await api('service.reverse', { service_id: id, reason: c.reason }, newKey('svc-rev')); toast('已撤銷結算', 'ok'); reload(); }) }, '撤銷結算') : null,
        canWrite && s.state !== 'CANCELLED' ? h('button', { class: 'btn', onclick: () => claim(s, reload) }, '開保固／索賠單') : null,
        canWrite ? h('button', { class: 'btn ghost', onclick: () => openForm('service', { row: s, onSaved: reload }) }, '編輯基本資料') : null)),
    s.warranty ? h('div', { class: 'notice' + (s.warranty.state === 'EXPIRED' ? ' warn' : '') }, s.warranty.state === 'EXPIRED' ? `保固已於 ${s.warranty.until} 到期` : `保固至 ${s.warranty.until}（還有 ${s.warranty.days_left} 天）`) : null,
    h('section', { style: 'margin-top:16px' }, h('div', { class: 'row' }, h('h3', { class: 'spacer' }, '明細'), editable ? h('button', { class: 'btn ghost', onclick: () => itemForm(d, null, ctx, reload) }, icon('plus'), '新增明細') : null),
      d.items.length ? h('div', { class: 'list' }, d.items.map((it) => h('div', { class: 'list-item' },
        h('div', { class: 'grow' }, h('div', { class: 'title' }, it.description + (it.qty !== 1 ? ' × ' + it.qty : '')), it.cost !== undefined ? h('div', { class: 'meta' }, '成本 ' + ntd(it.cost) + (it.rebate ? '　返佣 ' + ntd(it.rebate) : '')) : null),
        h('strong', null, ntd(it.sales_amount)),
        editable ? [h('button', { class: 'btn ghost sm', onclick: () => itemForm(d, it, ctx, reload) }, '修改'), h('button', { class: 'btn ghost sm', onclick: act(async () => { await api('service.itemRemove', { service_id: id, service_item_id: it.service_item_id }, newKey('svc-rm')); reload(); }) }, '刪除')] : null)))
        : empty('還沒有明細。新增項目後才能標示完工與結算。'),
      h('dl', { class: 'facts' }, h('dt', null, '客戶款項'), h('dd', null, ntd(d.totals.sales)),
        d.totals.cost !== undefined ? [h('dt', null, '成本'), h('dd', null, ntd(d.totals.cost) + (d.totals.missing_cost ? '（' + d.totals.missing_cost + ' 筆未填）' : '')), h('dt', null, '廠商返佣'), h('dd', null, ntd(d.totals.rebate)),
          h('dt', null, '明細利潤'), h('dd', { class: profit < 0 ? 'neg' : null }, ntd(profit))] : null,
        s.bearer_label ? [h('dt', null, '成本負擔'), h('dd', null, s.bearer_label)] : null)),
    d.obligations && d.obligations.length ? h('section', { style: 'margin-top:16px' }, h('h3', null, '款項'), h('div', { class: 'list' }, d.obligations.map((o) => h('div', { class: 'list-item' },
      h('div', { class: 'grow' }, h('div', { class: 'title' }, o.label), h('div', { class: 'meta' }, (o.direction === 'RECEIVABLE' ? '應收 ' : '應付 ') + ntd(o.total) + '　已' + (o.direction === 'RECEIVABLE' ? '收 ' : '付 ') + ntd(o.paid))),
      stateBadge({ OPEN: '未結清', PARTIAL: '部分', SETTLED: '已結清', CANCELLED: '已取消' }[o.state] || o.state, o.state === 'SETTLED' ? 'ok' : o.state === 'CANCELLED' ? '' : 'warn'),
      canPost && ['OPEN', 'PARTIAL'].includes(o.state) && /^SERVICE_/.test(o.category || '') ? h('button', { class: 'btn sm', onclick: () => payForm(o, reload) }, o.direction === 'RECEIVABLE' ? '登記收款' : '登記付款') : null)))) : null,
    d.siblings.length ? h('section', { style: 'margin-top:16px' }, h('h3', null, '相關索賠單'), h('div', { class: 'list' }, d.siblings.map((x) => h('a', { class: 'list-item entity-row', href: '#/service?id=' + encodeURIComponent(x.service_id), style: 'text-decoration:none;color:inherit' }, h('div', { class: 'grow' }, x.display_no + '　' + (x.service_type === 'WARRANTY' ? '保固／索賠' : x.service_type)), stateBadge(x.state_label))))) : null);
}

function claim(s, reload) {
  const w = s.warranty;
  formDialog({ title: '開保固／索賠單', lead: w ? (w.state === 'EXPIRED' ? '原工單保固已過期，仍要開單需勾選確認。' : '原工單保固至 ' + w.until + '。') : '原工單沒有設定保固期限，仍要開單需勾選確認。', submitText: '建立索賠單',
    fields: [{ name: 'reason', label: '索賠原因', type: 'text', required: true }, { name: 'cost_bearer', label: '成本由誰負擔', type: 'chips', value: 'VENDOR', options: BEARERS }, { name: 'date', label: '預約日', type: 'date' },
      !w || w.state === 'EXPIRED' ? { name: 'confirm_out_of_warranty', label: '超出保固', type: 'check', checkLabel: '我確認仍要開索賠單' } : null].filter(Boolean),
    onSubmit: async (v, key) => { const r = await api('service.claim', { service_id: s.service_id, reason: v.reason, cost_bearer: v.cost_bearer || undefined, date: v.date || undefined, confirm_out_of_warranty: !!v.confirm_out_of_warranty }, key); toast('已建立', 'ok'); location.hash = '#/service?id=' + encodeURIComponent(r.service.service_id); } });
}

export async function render(el, ctx) {
  const id = ctx.query.get('id');
  if (id) return detail(el, ctx, id);
  return warrantyBoard(el, ctx);
}

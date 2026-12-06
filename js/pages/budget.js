/**
 * 預算（§21.7）：月／年／單車預算、已使用、未執行承諾、可用；追加、調撥、凍結、結轉；超支授權紀錄。
 * 公式固定顯示，避免「可用」被誤解。預算額度由使用者自訂，系統不預設任何數字。
 */
import { h, mount, loading, errorState, empty, dialog, toast, confirmDanger, newKey, busy, icon, fmtDateTime } from '../ui.js';
import { api } from '../api.js';
import { financeTabs, ntd, meter, applyMeters, formDialog, monthPicker, thisMonth, todayStr } from '../finance-ui.js';

export const title = '預算';
export const perm = ['finance', 'read'];

const SCOPE = [['MONTH', '當月'], ['YEAR', '全年'], ['VEHICLE', '單一車輛']];
const BASIS = [['CONSUMPTION', '消耗（交付時認列）'], ['CASH', '現金付款（付款時認列）']];

function budgetCard(b, onOpen) {
  const s = b.stats;
  return h('button', { class: 'card clickable budget-card', type: 'button', onclick: () => onOpen(b) },
    h('div', { class: 'row' }, h('strong', { class: 'grow' }, b.name || b.category),
      b.frozen ? h('span', { class: 'badge' }, '已凍結') : null, s.overrun > 0 ? h('span', { class: 'badge bad' }, '超支') : s.used_ratio !== null && s.used_ratio >= 80 ? h('span', { class: 'badge warn' }, '快用完') : null),
    h('div', { class: 'meta' }, [b.category, b.scope_type === 'VEHICLE' ? (b.scope_label || '單車') : b.scope_type === 'YEAR' ? b.period + ' 全年' : b.period, b.basis_label].join('　')),
    meter(s.consumed, s.commitments, s.authorized),
    h('div', { class: 'row between' }, h('span', null, '可用 ', h('strong', { class: s.available < 0 ? 'neg' : null }, ntd(s.available))), h('span', { class: 'meta' }, '核定 ' + ntd(s.authorized))));
}

export async function render(el, ctx) {
  const mp = monthPicker(thisMonth(), () => load());
  const box = h('div');
  let canManage = false, categories = [];

  function editForm(b) {
    formDialog({
      title: b ? '修改預算' : '新增預算', lead: '額度完全由你設定；同範圍、同分類、同口徑只能有一筆。', submitText: '儲存',
      fields: [
        { name: 'category', label: '分類', type: 'chips', options: categories.map((c) => [c, c]), required: true, value: b ? b.category : categories[0] },
        { name: 'scope_type', label: '範圍', type: 'chips', options: SCOPE, required: true, value: b ? b.scope_type : 'MONTH' },
        { name: 'period', label: '月份（全年請填該年任一月）', type: 'month', value: b && b.scope_type !== 'VEHICLE' ? (b.scope_type === 'YEAR' ? b.period + '-01' : b.period) : mp.value, showIf: (v) => v.scope_type !== 'VEHICLE' },
        { name: 'scope_id', label: '車輛', type: 'fk', ref: 'vehicles', value: b ? b.scope_id : null, label_value: b ? b.scope_label : null, showIf: (v) => v.scope_type === 'VEHICLE' },
        { name: 'amount', label: '核定金額（元）', type: 'number', min: 0, required: true, value: b ? b.amount : null },
        { name: 'basis', label: '口徑', type: 'chips', options: BASIS, required: true, value: b ? b.basis : 'CONSUMPTION', hint: '消耗：贈品交付時才算用掉。現金：廠商月結付款時才算。同一筆預算不可混用。' },
        { name: 'name', label: '名稱（選填）', type: 'text', value: b ? b.name : null },
        { name: 'carry_forward', label: '結轉', type: 'check', checkLabel: '關帳時，把剩餘額度結轉到下個月', value: b ? b.carry_forward : false, showIf: (v) => v.scope_type === 'MONTH' },
        { name: 'note', label: '備註', type: 'textarea', value: b ? b.note : null }
      ],
      onSubmit: async (v, key) => {
        const payload = { category: v.category, scope_type: v.scope_type, amount: v.amount, basis: v.basis, name: v.name || undefined, note: v.note || undefined, carry_forward: !!v.carry_forward };
        if (v.scope_type === 'VEHICLE') payload.scope_id = v.scope_id; else payload.period = v.scope_type === 'YEAR' ? String(v.period).slice(0, 4) : v.period;
        if (b) { payload.budget_id = b.budget_id; payload.expected_row_version = b.row_version; payload.reason = '修改預算'; }
        await api('budget.save', payload, key); toast('已儲存預算', 'ok'); load();
      }
    });
  }

  function money(label, name) { return { name, label, type: 'number', min: 1, required: true }; }

  async function openDetail(b0) {
    let d;
    try { d = await api('budget.get', { budget_id: b0.budget_id }); } catch (e) { toast(e.message, 'bad'); return; }
    const b = d.budget, s = b.stats;
    const act = (fn) => async () => { try { await fn(); } catch (e) { toast(e.message, 'bad'); } };
    const actions = canManage ? [
      h('button', { class: 'btn', onclick: () => { dlg.close(); editForm(b); } }, '修改額度'),
      h('button', { class: 'btn', onclick: () => { dlg.close(); formDialog({ title: '追加預算', lead: '追加不會改動原核定額，會另記一筆調整並留下原因。', fields: [money('追加金額（元）', 'amount'), { name: 'reason', label: '原因', type: 'text', required: true }],
        onSubmit: async (v, key) => { await api('budget.adjust', { budget_id: b.budget_id, amount: v.amount, reason: v.reason }, key); toast('已追加', 'ok'); load(); } }); } }, '追加'),
      h('button', { class: 'btn', onclick: act(async () => {
        const list = (await api('budget.list', { period: b.period === 'ALL' ? mp.value : b.period.length === 4 ? mp.value : b.period })).budgets.filter((x) => x.budget_id !== b.budget_id && !x.frozen && x.basis === b.basis);
        if (!list.length) { toast('沒有可調入的預算（需同月份、同口徑、未凍結）', 'bad'); return; }
        dlg.close();
        formDialog({ title: '調撥到其他預算', lead: '可調撥上限為目前可用額度 ' + ntd(Math.max(0, s.available)) + '。',
          fields: [{ name: 'to', label: '調入預算', type: 'chips', options: list.map((x) => [x.budget_id, (x.name || x.category) + '（' + x.period + '）']), required: true }, money('金額（元）', 'amount'), { name: 'reason', label: '原因', type: 'text', required: true }],
          onSubmit: async (v, key) => { await api('budget.transfer', { from_budget_id: b.budget_id, to_budget_id: v.to, amount: v.amount, reason: v.reason }, key); toast('已調撥', 'ok'); load(); } });
      }) }, '調撥'),
      h('button', { class: 'btn', onclick: act(async () => { await api('budget.freeze', { budget_id: b.budget_id, frozen: !b.frozen, reason: b.frozen ? '解除凍結' : '手動凍結' }, newKey('bf')); toast(b.frozen ? '已解除凍結' : '已凍結', 'ok'); dlg.close(); load(); }) }, b.frozen ? '解除凍結' : '凍結'),
      b.scope_type === 'MONTH' && s.available > 0 ? h('button', { class: 'btn', onclick: act(async () => { const r = await api('budget.carryForward', { budget_id: b.budget_id }, newKey('bc')); toast('已結轉 ' + ntd(r.amount) + ' 到下個月', 'ok'); dlg.close(); load(); }) }, '結轉剩餘') : null
    ] : [];
    const dlg = dialog({ title: b.name || b.category, drawer: true, body: h('div', { class: 'stack' },
      h('dl', { class: 'facts' },
        h('dt', null, '範圍'), h('dd', null, b.scope_type === 'VEHICLE' ? (b.scope_label || '單車') : b.period), h('dt', null, '口徑'), h('dd', null, b.basis_label),
        h('dt', null, '原核定'), h('dd', null, ntd(s.approved)), h('dt', null, '追加／調撥'), h('dd', null, ntd(s.adjustments)),
        h('dt', null, '已使用'), h('dd', null, ntd(s.consumed)), h('dt', null, '未執行承諾'), h('dd', null, ntd(s.commitments) + '（' + s.active_commitments + ' 筆）'),
        h('dt', null, '可用'), h('dd', null, h('strong', null, ntd(s.available))), s.overrun_approved ? [h('dt', null, '已授權超支'), h('dd', null, ntd(s.overrun_approved))] : null),
      meter(s.consumed, s.commitments, s.authorized),
      b.carried_from ? h('p', { class: 'meta' }, '含自上月結轉的額度') : null,
      d.reservations.length ? h('div', null, h('h3', null, '占用紀錄'), d.reservations.map((r) => h('div', { class: 'list-item' }, h('div', { class: 'grow' }, h('div', { class: 'title' }, r.label),
        h('div', { class: 'meta' }, fmtDateTime(r.created_at) + '　' + (r.state === 'ACTIVE' ? '承諾中' : r.state === 'CONSUMED' ? '已使用' : '已釋放') + (r.release_reason ? '：' + r.release_reason : ''))),
        h('div', null, ntd(r.consumed || r.reserved)),
        r.state === 'ACTIVE' && ctx.can('finance', 'post') ? h('button', { class: 'btn ghost', onclick: act(async () => { const c = await confirmDanger({ title: '釋放承諾', impact: '釋放後這筆金額會回到可用額度；來源單據不會被刪除。', confirmText: '釋放', requireReason: true }); if (!c.ok) return; await api('budget.releaseCommitment', { budget_reservation_id: r.budget_reservation_id, reason: c.reason }, newKey('br')); toast('已釋放', 'ok'); dlg.close(); load(); }) }, '釋放') : null))) : empty('還沒有占用紀錄'),
      d.adjustments.length ? h('div', null, h('h3', null, '調整紀錄'), d.adjustments.map((a) => h('div', { class: 'list-item' }, h('div', { class: 'grow' }, h('div', { class: 'title' }, { ADD: '追加', TRANSFER_IN: '調入', TRANSFER_OUT: '調出', OVERRUN_APPROVAL: '授權超支' }[a.type] || a.type), h('div', { class: 'meta' }, a.reason + '　' + (a.approved_by || '') + '　' + fmtDateTime(a.created_at))), h('div', null, ntd(a.amount))))) : null,
      h('div', { class: 'row wrap' }, actions)),
    actions: [h('button', { class: 'btn ghost', onclick: () => dlg.close() }, '關閉')] });
  }

  async function commitFlow() {
    let items = [];
    try { const r = await api('entity.list', { type: 'commitments', page_size: 50 }); items = r.items.filter((c) => !['FULFILLED', 'CANCELLED'].includes(c.state) && !c.budget_reservation_id); } catch (e) { toast(e.message, 'bad'); return; }
    if (!items.length) { toast('沒有尚未保留預算的承諾事項', 'ok'); return; }
    formDialog({ title: '為承諾事項保留預算', lead: '保留只是預留額度，不會動庫存或帳；之後實際交付才算「已使用」。',
      fields: [{ name: 'commitment_id', label: '承諾事項', type: 'chips', required: true, options: items.map((c) => [c.commitment_id, (c.content || '').slice(0, 24) + (c._labels && c._labels.customer_id ? '｜' + c._labels.customer_id : '')]) },
        { name: 'category', label: '預算分類', type: 'chips', options: categories.map((c) => [c, c]), value: categories[0] }, { name: 'amount', label: '預估金額（元）', type: 'number', min: 1, required: true }],
      onSubmit: async (v, key) => { await runCommit({ commitment_id: v.commitment_id, category: v.category, amount: v.amount }, key); } });
  }
  async function runCommit(payload, key) {
    try { await api('budget.commit', payload, key); }
    catch (e) {
      if (e.details && e.details.budget_overrun && e.details.can_approve) {
        const c = await confirmDanger({ title: '超出預算', impact: e.message + '。Owner 可填寫原因授權超支。', confirmText: '授權並保留', requireReason: true, danger: false });
        if (!c.ok) throw new Error('已取消');
        await api('budget.commit', { ...payload, overrun_reason: c.reason }, newKey('bcm'));
      } else throw e;
    }
    toast('已保留預算', 'ok'); load();
  }

  async function load() {
    mount(box, loading());
    let r, cm;
    try { [r, cm] = await Promise.all([api('budget.list', { period: mp.value }), api('budget.commitments', {})]); } catch (e) { mount(box, errorState(e, load)); return; }
    canManage = r.can_manage; categories = r.categories;
    const t = r.totals;
    mount(box,
      h('div', { class: 'grid cols-2-sm cols-4' }, [['核定', t.authorized], ['已使用', t.consumed], ['未執行承諾', t.commitments], ['可用', t.available]].map(([k, v]) => h('div', { class: 'card' }, h('h3', null, k), h('div', { class: 'big' }, ntd(v))))),
      r.overrun_mode === 'WARN' ? h('div', { class: 'notice' }, '目前設定：超支只警示，不阻擋（可到系統設定改為需 Owner 授權）。') : null,
      h('p', { class: 'meta' }, r.formula),
      r.budgets.length ? h('div', { class: 'grid cols-1 cols-2-md' }, r.budgets.map((b) => budgetCard(b, openDetail)))
        : h('div', { class: 'state' }, h('p', null, r.period + ' 還沒有預算'), canManage ? h('button', { class: 'btn primary', onclick: () => editForm(null) }, icon('plus'), '建立預算') : h('p', { class: 'meta' }, '預算由 Owner 設定')),
      cm.length ? h('section', { style: 'margin-top:20px' }, h('h3', null, '未執行承諾（全部月份）'), cm.map((c) => h('div', { class: 'list-item' }, h('div', { class: 'grow' }, h('div', { class: 'title' }, c.label), h('div', { class: 'meta' }, (c.budget_name || '') + '　' + c.category)), h('strong', null, ntd(c.outstanding))))) : null);
    applyMeters(box);
  }

  mount(el, financeTabs('/budget', ctx.can), h('div', { class: 'page-head' }, h('h2', null, '預算'), mp.el,
    ctx.can('finance', 'post') ? h('button', { class: 'btn', onclick: commitFlow }, '保留承諾') : null,
    ctx.can('finance', 'close') ? h('button', { class: 'btn primary', onclick: () => editForm(null) }, icon('plus'), '新增預算') : null), box);
  load();
}

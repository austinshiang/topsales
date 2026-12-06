/**
 * 廠商月結：選廠商與月份產生對帳單 → 逐筆填入廠商金額（一鍵全部相符）→ 確認 → 付款沖銷。
 */
import { h, mount, loading, errorState, toast, newKey, busy, empty } from '../ui.js';
import { api } from '../api.js';
import { fkPicker, dateAfter } from '../forms.js';
import { docsSection } from './view.js';

export const title = '廠商月結';
export const perm = ['gifts', 'purchase'];
const ntd = (v) => 'NT$ ' + Math.round(v || 0).toLocaleString('zh-TW');
const STATE = { DRAFT: ['對帳中', 'warn'], CONFIRMED: ['已確認', 'ok'], SUPERSEDED: ['已取代', ''] };

export async function render(el, ctx) {
  const box = h('div');
  const st = { vendor_id: null };
  const month = h('input', { type: 'month', value: dateAfter(0).slice(0, 7), 'aria-label': '月份' });
  const gen = h('button', { class: 'btn primary', onclick: () => busy(gen, async () => {
    if (!st.vendor_id) { toast('請選擇廠商', 'bad'); return; }
    try { const s = await api('statements.generate', { vendor_id: st.vendor_id, period: month.value }, newKey('stg')); location.hash = '#/statement?id=' + encodeURIComponent((s.replayed ? s.data : s).statement_id); } catch (e) { toast(e.message, 'bad'); }
  }) }, h('span', { class: 'lbl' }, '產生對帳單'));
  mount(el, h('div', { class: 'page-head' }, h('h2', null, '廠商月結')),
    h('div', { class: 'card stack' }, h('div', { class: 'field' }, h('label', null, '廠商'), fkPicker('vendors', null, null, (v) => { st.vendor_id = v; })), h('div', { class: 'field' }, h('label', null, '月份'), month), gen),
    h('h3', null, '對帳單'), box);
  mount(box, loading());
  try {
    const list = await api('statements.list', {});
    mount(box, list.length ? h('div', { class: 'list' }, list.map((s) => h('a', { class: 'list-item entity-row', href: '#/statement?id=' + encodeURIComponent(s.statement_id) },
      h('div', { class: 'grow' }, h('div', { class: 'title' }, s.vendor + '｜' + s.period), h('div', { class: 'meta' }, '期末未付 ' + ntd(s.ending) + '　本期付款 ' + ntd(s.paid))), h('span', { class: 'badge ' + STATE[s.state][1] }, STATE[s.state][0])))) : empty('尚無對帳單'));
  } catch (e) { mount(box, errorState(e)); }
}

export async function renderDetail(el, ctx) {
  const id = ctx.query.get('id');
  const reload = () => renderDetail(el, ctx);
  mount(el, loading());
  let s;
  try { s = await api('statements.get', { statement_id: id }); } catch (e) { mount(el, errorState(e, reload)); return; }
  const draft = s.state === 'DRAFT';
  const rows = s.items.map((i) => ({ i, v: h('input', { type: 'number', inputmode: 'numeric', value: i.vendor_amount ?? '', placeholder: '廠商金額', disabled: !draft || null, 'aria-label': i.description }) }));
  const allMatch = h('button', { class: 'btn ghost', onclick: () => rows.forEach((r) => { r.v.value = r.i.amount; }) }, '全部與系統相符');
  const save = h('button', { class: 'btn', onclick: () => busy(save, async () => {
    const lines = rows.filter((r) => r.v.value !== '').map((r) => ({ statement_item_id: r.i.statement_item_id, vendor_amount: Number(r.v.value) }));
    try { await api('statements.reconcile', { statement_id: id, lines }, newKey('str')); toast('已儲存對帳結果', 'ok'); reload(); } catch (e) { toast(e.message, 'bad'); }
  }) }, h('span', { class: 'lbl' }, '儲存對帳'));
  const reason = h('input', { placeholder: '有差異時必填，例如：廠商多算運費，已請對方更正', 'aria-label': '確認原因' });
  const confirm = h('button', { class: 'btn primary', onclick: () => busy(confirm, async () => {
    try { await api('statements.confirm', { statement_id: id, reason: reason.value.trim() || undefined }, newKey('stc')); toast('已確認對帳', 'ok'); reload(); } catch (e) { toast(e.message, 'bad'); }
  }) }, h('span', { class: 'lbl' }, '確認對帳'));
  const due = Math.max(0, s.state === 'CONFIRMED' && s.open_amount !== null && s.open_amount !== undefined ? s.open_amount : s.ending);
  const amt = h('input', { type: 'number', inputmode: 'numeric', value: String(due), 'aria-label': '付款金額' });
  const paidOn = h('input', { type: 'date', value: dateAfter(0), 'aria-label': '付款日' });
  const method = h('input', { placeholder: '匯款／現金', 'aria-label': '付款方式' });
  const pay = h('button', { class: 'btn primary', onclick: () => busy(pay, async () => {
    try { await api('statements.pay', { statement_id: id, amount: Number(amt.value), paid_on: paidOn.value, method: method.value.trim() || undefined }, newKey('stp')); toast('已付款沖銷', 'ok'); reload(); } catch (e) { toast(e.message, 'bad'); }
  }) }, h('span', { class: 'lbl' }, '登記付款'));
  const badge = { UNMATCHED: ['未核對', ''], MATCHED: ['相符', 'ok'], DISPUTED: ['有差異', 'bad'] };
  mount(el, h('a', { class: 'back', href: '#/statements' }, '← 廠商月結'),
    h('header', { class: 'entity-hero' }, h('div', { class: 'row' }, h('h2', { class: 'spacer' }, s.vendor + '｜' + s.period), h('span', { class: 'badge ' + STATE[s.state][1] }, STATE[s.state][0])),
      h('dl', { class: 'facts' }, h('dt', null, '上期未付'), h('dd', null, ntd(s.opening)), h('dt', null, '本期採購'), h('dd', null, ntd(s.additions)), h('dt', null, '退貨折讓'), h('dd', null, ntd(s.credits)),
        h('dt', null, '本期付款'), h('dd', null, ntd(s.paid)), h('dt', null, '期末未付'), h('dd', null, h('strong', null, ntd(s.ending))),
        h('dt', null, '尚未對帳'), h('dd', { class: s.unreconciled ? 'overdue' : '' }, ntd(s.unreconciled)), h('dt', null, '已對帳未付'), h('dd', null, ntd(s.reconciled_unpaid)),
        h('dt', null, '待到貨（承諾，另列）'), h('dd', null, ntd(s.pending_arrival)), h('dt', null, '應收返佣（另列，不自動抵銷）'), h('dd', null, ntd(s.rebate_receivable)))),
    s.items.length ? h('div', { class: 'list' }, rows.map((r) => h('div', { class: 'list-item' }, h('div', { class: 'grow' }, h('div', { class: 'title' }, r.i.description), h('div', { class: 'meta' }, r.i.date + '　系統 ' + ntd(r.i.amount))),
      h('div', { class: 'row' }, r.v, h('span', { class: 'badge ' + badge[r.i.match_status][1] }, badge[r.i.match_status][0]))))) : empty('此月份沒有待結帳款'),
    docsSection('VendorStatements', id, ctx.can('gifts', 'purchase'), false, (s.vendor || '') + s.period),
    draft ? h('div', { class: 'stack', style: 'margin-top:16px' }, h('div', { class: 'row' }, allMatch, save), h('div', { class: 'field' }, reason), confirm) : null,
    s.state === 'CONFIRMED' && due > 0 && ctx.can('finance', 'reconcile') ? h('div', { class: 'card stack', style: 'margin-top:16px' }, h('h3', null, '付款'), h('div', { class: 'row' }, amt, paidOn, method), pay,
      h('p', { class: 'meta' }, '先以退貨折讓抵銷，再由舊到新沖銷應付（含較早月份尚未付清的款項）；付款不會再記一次費用；廠商返佣不會自動抵銷。')) : null);
}

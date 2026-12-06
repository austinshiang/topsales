/**
 * 領用單：依狀態提供下一步（預留→出庫→交付），可退回或取消；顯示鎖定成本（有權限時）。
 */
import { h, mount, loading, errorState, toast, dialog, confirmDanger, newKey, busy } from '../ui.js';
import { api } from '../api.js';
import { STATE, PAYER } from './gifts.js';
import { dateAfter } from '../forms.js';

export const title = '領用單';

export async function render(el, ctx) {
  const id = ctx.query.get('id');
  const reload = () => render(el, ctx);
  mount(el, loading());
  let g;
  try { g = await api('gifts.get', { gift_issue_id: id }); } catch (e) { mount(el, errorState(e, reload)); return; }
  const act = (label, action, payload, cls) => { const b = h('button', { class: 'btn ' + (cls || 'primary'), onclick: () => busy(b, async () => {
    try { await api(action, Object.assign({ gift_issue_id: id }, payload || {}), newKey(action)); toast(label + '完成', 'ok'); reload(); } catch (e) { toast(e.message, 'bad'); }
  }) }, h('span', { class: 'lbl' }, label)); return b; };
  const flow = ['PLANNED', 'RESERVED', 'ISSUED_PENDING', 'DELIVERED'];
  const returnBtn = h('button', { class: 'btn', onclick: () => {
    const rows = g.items.filter((i) => i.qty - (i.returned_qty || 0) > 0).map((i) => ({ i, q: h('input', { type: 'number', inputmode: 'numeric', min: '0', max: String(i.qty - (i.returned_qty || 0)), value: '0', 'aria-label': i.product }) }));
    const reason = h('input', { id: 'ret-r', maxlength: '200' });
    const b = h('button', { class: 'btn primary', onclick: () => busy(b, async () => {
      const lines = rows.map((r) => ({ gift_issue_item_id: r.i.gift_issue_item_id, qty: Number(r.q.value) })).filter((l) => l.qty > 0);
      if (!lines.length) { toast('請輸入退回數量', 'bad'); return; }
      try { await api('gifts.return', { gift_issue_id: id, lines, reason: reason.value.trim() }, newKey('ret')); toast('已退回入庫', 'ok'); d.close(); reload(); } catch (e) { toast(e.message, 'bad'); }
    }) }, h('span', { class: 'lbl' }, '確認退回'));
    const d = dialog({ title: '退回贈品', body: h('div', { class: 'stack' }, rows.map((r) => h('div', { class: 'row' }, h('span', { class: 'spacer' }, r.i.product + '（可退 ' + (r.i.qty - (r.i.returned_qty || 0)) + '）'), r.q)),
      h('div', { class: 'field' }, h('label', { for: 'ret-r', class: 'req' }, '原因'), reason), h('p', { class: 'meta' }, '已交付者會以出庫時的成本沖回費用。')), actions: [h('button', { class: 'btn ghost', onclick: () => d.close() }, '取消'), b] });
  } }, '退回');
  const cancelBtn = h('button', { class: 'btn danger', onclick: async () => {
    const c = await confirmDanger({ title: '取消領用單', impact: '釋放已預留的庫存', confirmText: '取消領用', requireReason: true });
    if (!c.ok) return;
    try { await api('gifts.cancel', { gift_issue_id: id, reason: c.reason }, newKey('gcancel')); toast('已取消', 'ok'); reload(); } catch (e) { toast(e.message, 'bad'); }
  } }, '取消領用');
  mount(el,
    h('a', { class: 'back', href: '#/gifts' }, '← 贈品領用'),
    h('header', { class: 'entity-hero' }, h('div', { class: 'row' }, h('h2', { class: 'spacer' }, g.customer + '｜' + g.purpose), h('span', { class: 'badge ' + STATE[g.state][1] }, STATE[g.state][0])),
      h('p', { class: 'meta' }, [g.display_no, PAYER[g.payer] + '負擔' + (g.payer === 'SHARED' ? '（本人 NT$ ' + (g.personal_share || 0).toLocaleString('zh-TW') + '）' : ''), g.vehicle].filter(Boolean).join('　'))),
    h('ol', { class: 'steps' }, flow.map((s) => h('li', { class: g.state === s ? 'on' : (flow.indexOf(g.state) > flow.indexOf(s) ? 'done' : '') }, STATE[s][0].split('／')[0]))),
    h('div', { class: 'list' }, g.items.map((i) => h('div', { class: 'list-item' }, h('div', { class: 'grow' }, h('div', { class: 'title' }, i.product), h('div', { class: 'meta' }, [i.inventory_type === 'STOCKED' ? '可用 ' + i.available : '廠商直送／服務', i.returned_qty ? '已退 ' + i.returned_qty : null, i.locked_cost ? '成本 NT$ ' + Math.round(Number(i.locked_cost)).toLocaleString('zh-TW') : null].filter(Boolean).join('　'))),
      h('strong', null, '× ' + i.qty + ' ' + (i.unit || ''))))),
    g.total_cost !== undefined && g.total_cost ? h('p', null, '成本合計 NT$ ' + g.total_cost.toLocaleString('zh-TW')) : null,
    h('div', { class: 'row', style: 'margin-top:20px' },
      g.state === 'PLANNED' ? act('預留庫存', 'gifts.reserve') : null,
      g.state === 'RESERVED' ? act('出庫', 'gifts.issue') : null,
      g.state === 'ISSUED_PENDING' ? act('交付客戶', 'gifts.deliver', { delivery_date: dateAfter(0) }) : null,
      ['ISSUED_PENDING', 'DELIVERED'].includes(g.state) ? returnBtn : null,
      ['PLANNED', 'RESERVED'].includes(g.state) ? cancelBtn : null),
    h('p', { class: 'meta', style: 'margin-top:20px' }, '出庫時鎖定當下平均成本；交付時才認列費用。採購付款不會再算一次費用。'));
}

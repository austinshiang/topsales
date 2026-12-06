/**
 * 採購單：清單、新增（廠商、商品、數量、單價）、詳情（確認、分批入庫、退貨、取消）。
 */
import { h, mount, loading, errorState, toast, dialog, confirmDanger, newKey, busy, icon, empty } from '../ui.js';
import { api } from '../api.js';
import { fkPicker } from '../forms.js';
import { docsSection } from './view.js';

export const title = '採購單';
export const perm = ['gifts', 'purchase'];
const STATE = { DRAFT: ['草稿', ''], CONFIRMED: ['已下單', 'info'], PARTIAL_RECEIVED: ['部分到貨', 'warn'], RECEIVED: ['已到貨', 'ok'], CANCELLED: ['已取消', ''], CLOSED: ['結案', 'ok'] };
const ntd = (v) => 'NT$ ' + Math.round(v || 0).toLocaleString('zh-TW');

function newPO() {
  const st = { vendor_id: null };
  const rows = h('div', { class: 'list' });
  const lines = [];
  const products = api('stock.overview', {});
  const addLine = async () => {
    const list = await products;
    const sel = h('select', { 'aria-label': '商品' }, h('option', { value: '' }, '選擇商品'), list.map((o) => h('option', { value: o.product_id }, o.name)));
    const qty = h('input', { type: 'number', inputmode: 'numeric', min: '1', value: '1', 'aria-label': '數量' });
    const price = h('input', { type: 'number', inputmode: 'numeric', min: '0', placeholder: '單價（元）', 'aria-label': '單價' });
    const line = { sel, qty, price };
    lines.push(line);
    rows.appendChild(h('div', { class: 'list-item' }, h('div', { class: 'grow field' }, sel), h('div', { class: 'row' }, qty, price,
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': '移除', onclick: (e) => { lines.splice(lines.indexOf(line), 1); e.currentTarget.closest('.list-item').remove(); } }, icon('close')))));
  };
  addLine();
  const ship = h('input', { type: 'number', inputmode: 'numeric', min: '0', placeholder: '運費（元，選填）', id: 'po-ship' });
  const banner = h('div');
  const key = newKey('po');
  const btn = h('button', { class: 'btn primary', onclick: () => busy(btn, async () => {
    banner.replaceChildren();
    const items = lines.filter((l) => l.sel.value).map((l) => ({ product_id: l.sel.value, qty: Number(l.qty.value), unit_price: Number(l.price.value) }));
    if (!st.vendor_id) { mount(banner, h('div', { class: 'danger-box' }, '請選擇廠商')); return; }
    if (!items.length || items.some((i) => !Number.isInteger(i.qty) || i.qty < 1 || !Number.isInteger(i.unit_price) || i.unit_price < 0)) { mount(banner, h('div', { class: 'danger-box' }, '請確認每一行的商品、數量與單價（整數）')); return; }
    try { const r = await api('po.create', { vendor_id: st.vendor_id, items, shipping: ship.value ? Number(ship.value) : undefined }, key); d.close(); location.hash = '#/purchase?id=' + encodeURIComponent((r.replayed ? r.data : r).purchase_id); }
    catch (e) { mount(banner, h('div', { class: 'danger-box' }, e.message)); }
  }) }, h('span', { class: 'lbl' }, '建立草稿'));
  const d = dialog({ title: '新增採購單', drawer: true, body: h('div', { class: 'stack' }, banner,
    h('div', { class: 'field' }, h('label', { class: 'req' }, '廠商'), fkPicker('vendors', null, null, (v) => { st.vendor_id = v; })),
    h('h3', null, '商品'), rows, h('button', { type: 'button', class: 'btn ghost', onclick: addLine }, icon('plus'), '再加一項'),
    h('div', { class: 'field' }, h('label', { for: 'po-ship' }, '運費'), ship)), actions: [h('button', { class: 'btn ghost', onclick: () => d.close() }, '取消'), btn] });
}

export async function render(el) {
  const box = h('div');
  mount(el, h('div', { class: 'page-head' }, h('h2', null, '採購單'), h('a', { class: 'btn', href: '#/inventory?tab=replenish' }, '補貨建議'), h('button', { class: 'btn primary', onclick: newPO }, icon('plus'), '新增')), box);
  mount(box, loading());
  let list;
  try { list = await api('po.list', {}); } catch (e) { mount(box, errorState(e)); return; }
  mount(box, list.length ? h('div', { class: 'list' }, list.map((p) => h('a', { class: 'list-item entity-row', href: '#/purchase?id=' + encodeURIComponent(p.purchase_id) },
    h('div', { class: 'grow' }, h('div', { class: 'title' }, p.vendor + '｜' + p.display_no), h('div', { class: 'meta' }, p.order_date + '　' + p.items.length + ' 項　' + ntd(p.total))),
    h('span', { class: 'badge ' + STATE[p.state][1] }, STATE[p.state][0])))) : empty('尚無採購單'));
}

export async function renderDetail(el, ctx) {
  const id = ctx.query.get('id');
  const reload = () => renderDetail(el, ctx);
  mount(el, loading());
  let p;
  try { p = await api('po.get', { purchase_id: id }); } catch (e) { mount(el, errorState(e, reload)); return; }
  const receiving = ['CONFIRMED', 'PARTIAL_RECEIVED'].includes(p.state);
  const inputs = p.items.map((i) => ({ i, q: h('input', { type: 'number', inputmode: 'numeric', min: '0', max: String(i.remaining), value: String(i.remaining), 'aria-label': i.product + ' 本次入庫' }) }));
  const confirmBtn = h('button', { class: 'btn primary', onclick: () => busy(confirmBtn, async () => { try { await api('po.confirm', { purchase_id: id, expected_row_version: p.row_version }, newKey('poc')); toast('已下單', 'ok'); reload(); } catch (e) { toast(e.message, 'bad'); } }) }, h('span', { class: 'lbl' }, '確認下單'));
  const recvBtn = h('button', { class: 'btn primary', onclick: () => busy(recvBtn, async () => {
    const lines = inputs.map((x) => ({ purchase_item_id: x.i.purchase_item_id, accepted_qty: Number(x.q.value) || 0 })).filter((l) => l.accepted_qty > 0);
    if (!lines.length) { toast('請輸入入庫數量', 'bad'); return; }
    try { await api('po.receive', { purchase_id: id, lines }, newKey('por')); toast('已入庫，並建立應付帳款', 'ok'); reload(); } catch (e) { toast(e.message, 'bad'); }
  }) }, h('span', { class: 'lbl' }, '入庫'));
  const cancelBtn = h('button', { class: 'btn danger', onclick: async () => {
    const c = await confirmDanger({ title: '取消採購單', impact: p.display_no, confirmText: '取消採購', requireReason: true });
    if (!c.ok) return;
    try { await api('po.cancel', { purchase_id: id, expected_row_version: p.row_version, reason: c.reason }, newKey('pox')); reload(); } catch (e) { toast(e.message, 'bad'); }
  } }, '取消採購');
  const returnDlg = (r, name) => {
    const q = h('input', { type: 'number', inputmode: 'numeric', min: '1', max: String(r.accepted_qty - r.returned), value: '1', id: 'rt-q' });
    const reason = h('input', { id: 'rt-r', maxlength: '200', placeholder: '例如：瑕疵' });
    const b = h('button', { class: 'btn primary', onclick: () => busy(b, async () => {
      try { await api('po.return', { receipt_item_id: r.receipt_item_id, qty: Number(q.value), reason: reason.value.trim() }, newKey('port')); toast('已退貨並建立廠商折讓', 'ok'); d.close(); reload(); } catch (e) { toast(e.message, 'bad'); }
    }) }, h('span', { class: 'lbl' }, '確認退貨'));
    const d = dialog({ title: '退貨：' + name, body: h('div', { class: 'stack' }, h('div', { class: 'field' }, h('label', { for: 'rt-q' }, '數量'), q), h('div', { class: 'field' }, h('label', { for: 'rt-r', class: 'req' }, '原因'), reason)), actions: [h('button', { class: 'btn ghost', onclick: () => d.close() }, '取消'), b] });
  };
  mount(el,
    h('a', { class: 'back', href: '#/purchases' }, '← 採購單'),
    h('header', { class: 'entity-hero' }, h('div', { class: 'row' }, h('h2', { class: 'spacer' }, p.vendor), h('span', { class: 'badge ' + STATE[p.state][1] }, STATE[p.state][0])),
      h('p', { class: 'meta' }, p.display_no + '　' + p.order_date + '　合計 ' + ntd(p.total) + (p.shipping ? '（含運費 ' + ntd(p.shipping) + '）' : ''))),
    h('div', { class: 'list' }, inputs.map((x) => h('div', { class: 'list-item' },
      h('div', { class: 'grow' }, h('div', { class: 'title' }, x.i.product), h('div', { class: 'meta' }, `訂 ${x.i.qty}　已到 ${x.i.received}　單價 ${ntd(x.i.unit_price)}　小計 ${ntd(x.i.line_total)}`),
        x.i.receipts.filter((r) => r.accepted_qty - r.returned > 0).map((r) => h('button', { class: 'btn ghost sm', onclick: () => returnDlg(r, x.i.product) }, '退貨（此批 ' + (r.accepted_qty - r.returned) + '）'))),
      receiving && x.i.remaining > 0 ? h('div', { class: 'row' }, h('span', { class: 'meta' }, '本次入庫'), x.q) : null))),
    h('div', { class: 'row', style: 'margin-top:20px' }, p.state === 'DRAFT' ? confirmBtn : null, receiving ? recvBtn : null, ['DRAFT', 'CONFIRMED'].includes(p.state) ? cancelBtn : null),
    docsSection('PurchaseOrders', id, ctx.can('gifts', 'purchase'), false, p.display_no || '採購單'),
    h('p', { class: 'meta', style: 'margin-top:16px' }, '入庫會增加庫存與庫存資產，並建立應付廠商帳款；月底在「廠商月結」對帳付款。'));
}

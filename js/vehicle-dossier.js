/**
 * 車輛檔案（§09）：一台車的所有紀錄分頁彙整。
 * 資料來自 vehicles.dossier；每個分頁的權限由後端決定，沒有權限的分頁不會顯示（而不是顯示空白）。
 */
import { h, mount, loading, errorState } from './ui.js';
import { api } from './api.js';
import { ENUMS } from './entity-config.js';

const money = (n) => (n === null || n === undefined ? '—' : 'NT$ ' + Number(n).toLocaleString('zh-TW'));
const TYPE_LABEL = { order: '交易', quote: '報價', insurance: '保險', service: '維修', gift: '贈品', care: '關懷', interaction: '互動', history: '車籍' };
const OSTATE = { SIGNED: '已簽約', ALLOCATED: '已配車', REGISTERED: '已領牌', DELIVERED: '已交車', CANCELLED: '已取消' };

function rowList(rows, empty, render) {
  if (!rows || !rows.length) return h('p', { class: 'meta' }, empty);
  return h('div', { class: 'list' }, rows.map(render));
}
function item(title, meta, badge, href) {
  return h(href ? 'a' : 'div', { class: 'list-item' + (href ? ' entity-row' : ''), href: href || null },
    h('div', { class: 'grow' }, h('div', { class: 'title' }, title || '—'), meta ? h('div', { class: 'meta' }, meta) : null), badge ? h('span', { class: 'badge' }, badge) : null);
}

export function dossierSection(ctx, vehicleId) {
  const box = h('section', { class: 'dossier' });
  let data = null, tab = 'timeline';
  const tabs = () => {
    const t = [['timeline', '時間軸'], ['orders', '原始交易']];
    if (data.quotes) t.push(['quotes', '報價']);
    t.push(['insurance', '保險'], ['service', '維修'], ['gifts', '贈品及關懷']);
    if (data.finance) t.push(['finance', '財務']);
    return t;
  };
  function body() {
    const d = data;
    switch (tab) {
      case 'orders': return rowList(d.orders, '沒有這台車的交易紀錄', (o) => item((o.customer || '') + '　' + (o.display_no || ''),
        '簽約 ' + o.signed_on + (o.registered_on ? '　領牌 ' + o.registered_on : '') + (o.delivered_on ? '　交車 ' + o.delivered_on : '') + (o.deal_price !== undefined ? '　成交 ' + money(o.deal_price) : ''), OSTATE[o.state] || o.state, '#/order?id=' + encodeURIComponent(o.order_id)));
      case 'quotes': return rowList(d.quotes, '沒有報價紀錄', (q) => item((q.display_no || '') + ' v' + q.version, q.validity ? '有效至 ' + q.validity : '', q.status, '#/quote?id=' + encodeURIComponent(q.id)));
      case 'insurance': return rowList(d.insurance, '沒有保險紀錄', (i) => item(i.insurer || '保單', (i.start_date || '') + ' ～ ' + (i.end_date || ''), i.state, '#/view?type=insurance&id=' + encodeURIComponent(i.id)));
      case 'service': return rowList(d.service, '沒有維修或保養紀錄', (s) => item((ENUMS.service_type && ENUMS.service_type[s.type]) || s.type, [s.date, s.mileage ? s.mileage + ' km' : '', s.warranty_until ? '保固至 ' + s.warranty_until : ''].filter(Boolean).join('　'),
        (ENUMS.service_state && ENUMS.service_state[s.state]) || s.state, '#/view?type=service&id=' + encodeURIComponent(s.id)));
      case 'gifts': return h('div', { class: 'stack' },
        d.gifts ? rowList(d.gifts, '沒有贈品紀錄', (g) => item(g.purpose, g.display_no + (g.date ? '　' + g.date : ''), g.state, '#/gift?id=' + encodeURIComponent(g.id))) : h('p', { class: 'meta' }, '你的角色看不到贈品資料'),
        h('h4', null, '關懷'), rowList(d.care, '沒有關懷紀錄', (c) => item(c.type, c.date, c.workflow, '#/view?type=care&id=' + encodeURIComponent(c.id))));
      case 'finance': return h('dl', { class: 'facts' }, h('dt', null, '帳本筆數'), h('dd', null, String(d.finance.entries)), h('dt', null, '收入'), h('dd', null, money(d.finance.income)),
        h('dt', null, '支出'), h('dd', null, money(d.finance.expense)), h('dt', null, '淨額'), h('dd', { class: d.finance.net < 0 ? 'neg' : '' }, money(d.finance.net)));
      default: return rowList(d.timeline, '還沒有任何紀錄', (e) => item(e.label, e.date, TYPE_LABEL[e.type] || e.type, e.ref && e.ref.entity === 'orders' ? '#/order?id=' + encodeURIComponent(e.ref.id) : null));
    }
  }
  function draw() {
    const nav = h('div', { class: 'ftabs', role: 'tablist', 'aria-label': '車輛檔案分頁' }, tabs().map(([k, label]) => h('button', {
      type: 'button', class: 'ftab', role: 'tab', 'aria-selected': String(k === tab), 'aria-current': k === tab ? 'page' : null, onclick: () => { tab = k; draw(); } }, label)));
    mount(box, h('h3', null, '車輛檔案'), nav, h('div', { role: 'tabpanel' }, body()));
  }
  mount(box, loading());
  api('vehicles.dossier', { vehicle_id: vehicleId }).then((d) => { data = d; draw(); }).catch((e) => mount(box, errorState(e, () => dossierSection(ctx, vehicleId))));
  return box;
}

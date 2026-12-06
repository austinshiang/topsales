import { h, mount, loading, errorState } from '../ui.js';
import { api } from '../api.js';
import { TYPES } from '../entity-config.js';

export const title = '搜尋';

export async function render(el, ctx) {
  const input = h('input', { type: 'search', value: ctx.query.get('q') || '', placeholder: '姓名、電話末碼、車牌（含舊車牌）、車型、單號、文件名稱', 'aria-label': '搜尋', autofocus: true });
  const box = h('div');
  let t = null;
  async function run() {
    const q = input.value.trim();
    if (!q) { mount(box, h('p', { class: 'meta' }, '輸入關鍵字開始搜尋')); return; }
    mount(box, loading());
    let r;
    try { r = await api('search.query', { q }); } catch (e) { mount(box, errorState(e, run)); return; }
    const simple = (label, items, f) => group(label, (items || []).map((x) => { const [href, t, m] = f(x); return h('a', { class: 'list-item entity-row', href }, h('div', { class: 'grow' }, h('div', { class: 'title' }, t), m ? h('div', { class: 'meta' }, m) : null)); }));
    const group = (label, items) => items.length ? h('section', null, h('h3', null, label), h('div', { class: 'list' }, items)) : null;
    const res = [
      group('客戶', r.customers.map((c) => h('a', { class: 'list-item entity-row', href: '#/view?type=customers&id=' + encodeURIComponent(c.customer_id) }, h('div', { class: 'grow' }, h('div', { class: 'title' }, TYPES.customers.title(c)), h('div', { class: 'meta' }, TYPES.customers.sub(c)))))),
      group('車輛', r.vehicles.map((v) => h('a', { class: 'list-item entity-row', href: '#/view?type=vehicles&id=' + encodeURIComponent(v.vehicle_id) }, h('div', { class: 'grow' }, h('div', { class: 'title' }, TYPES.vehicles.title(v)), h('div', { class: 'meta' }, [TYPES.vehicles.sub(v), v._matched_by].filter(Boolean).join('　')))))),
      group('車型', r.models.map((m) => h('a', { class: 'list-item entity-row', href: '#/model?id=' + encodeURIComponent(m.model_id) }, h('div', { class: 'grow title' }, m.name)))),
      simple('訂單', r.orders, (x) => ['#/order?id=' + encodeURIComponent(x.order_id), x.display_no, x.customer]),
      simple('報價', r.quotes, (x) => ['#/quote?id=' + encodeURIComponent(x.quote_version_id), x.display_no + '（第 ' + x.version + ' 版）', x.customer]),
      simple('售後工單', r.service, (x) => ['#/view?type=service&id=' + encodeURIComponent(x.service_id), x.display_no, x.vehicle]),
      simple('贈品領用', r.gifts, (x) => ['#/gift?id=' + encodeURIComponent(x.gift_issue_id), x.display_no, x.customer]),
      simple('採購單', r.purchases, (x) => ['#/purchase?id=' + encodeURIComponent(x.purchase_id), x.display_no, x.vendor]),
      simple('廠商', r.vendors, (x) => ['#/view?type=vendors&id=' + encodeURIComponent(x.vendor_id), x.name, '']),
      simple('文件', r.documents, (x) => ['#/view?type=' + x.entity_type + '&id=' + encodeURIComponent(x.entity_id), x.name, [x.kind, x.entity_label].filter(Boolean).join('　')]),
    ].filter(Boolean);
    mount(box, res.length ? res : h('div', { class: 'state' }, '找不到「' + q + '」'));
  }
  input.addEventListener('input', () => { clearTimeout(t); t = setTimeout(run, 300); });
  mount(el, h('div', { class: 'page-head' }, h('h2', null, '搜尋')), h('div', { class: 'field' }, input), box);
  run();
}

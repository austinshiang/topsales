/**
 * 新車訂單（§14）：以車為主圖的訂單牆、狀態篩選；建立訂單表單（可由客戶頁或成交試算帶入）。
 */
import { h, mount, loading, errorState, toast, dialog, newKey, busy, icon } from '../ui.js';
import { api } from '../api.js';
import { carVisual, carPicker } from '../car-visual.js';
import { fkPicker, dateAfter, wan } from '../forms.js';

export const title = '新車訂單';
export const STATE = { SIGNED: ['已簽約', ''], ALLOCATED: ['已配車', ''], REGISTERED: ['已領牌', 'warn'], DELIVERED: ['已交車', 'ok'], CANCELLED: ['已取消', 'bad'] };
const ntd = (v) => (v === null || v === undefined ? '—' : 'NT$ ' + Math.round(v).toLocaleString('zh-TW'));

/**
 * 建立訂單。prefill：{ customer_id, customer_label, variant_id, variant, color, deal_price, promotion_ids, extras }
 */
export function openOrderForm(prefill) {
  prefill = prefill || {};
  const st = { customer_id: prefill.customer_id || null, variant_id: prefill.variant_id || null, color: prefill.color || null, confirmBelow: false };
  const cust = prefill.customer_id ? h('div', { class: 'fk-current' }, prefill.customer_label || '已選客戶') : fkPicker('customers', null, null, (id) => { st.customer_id = id; });
  const carShown = h('div', { class: 'fk-current' }, [prefill.color, prefill.variant].filter(Boolean).join('　') || '請點選車型、顏色與版本');
  const picker = carPicker({ variant_id: st.variant_id, color: st.color }, (s) => { st.variant_id = s.variant_id; st.color = s.color; carShown.textContent = [s.color, s.variant].filter(Boolean).join('　') || '請點選版本'; });
  const price = h('input', { id: 'o-price', type: 'number', inputmode: 'numeric', step: '1000', min: '0', value: prefill.deal_price ?? '' });
  const priceHint = h('span', { class: 'meta' }, prefill.deal_price ? wan(prefill.deal_price) : '');
  price.addEventListener('input', () => { priceHint.textContent = wan(price.value); });
  const signed = h('input', { id: 'o-signed', type: 'date', value: dateAfter(0), max: dateAfter(0) });
  const deposit = h('input', { id: 'o-dep', type: 'number', inputmode: 'numeric', step: '1000', min: '0', placeholder: '可留空' });
  const arrival = h('input', { id: 'o-arr', type: 'date' });
  const banner = h('div');
  const key = newKey('order');
  async function save() {
    banner.replaceChildren();
    if (!st.customer_id) { mount(banner, h('div', { class: 'danger-box' }, '請選擇客戶')); return; }
    if (!st.variant_id) { mount(banner, h('div', { class: 'danger-box' }, '請點選車型版本')); return; }
    if (!price.value) { mount(banner, h('div', { class: 'danger-box' }, '請輸入成交價')); price.focus(); return; }
    const p = { customer_id: st.customer_id, variant_id: st.variant_id, color: st.color || undefined, deal_price: Math.round(Number(price.value)), signed_on: signed.value,
      deposit: deposit.value ? Math.round(Number(deposit.value)) : null, expected_arrival: arrival.value || undefined };
    if (prefill.promotion_ids) p.promotion_ids = prefill.promotion_ids;
    const ex = prefill.extras || {};
    ['accessories', 'gifts_cost', 'personal_subsidy', 'rebates', 'other_cost', 'bonus_special'].forEach((k) => { if (ex[k] !== undefined) p[k] = ex[k]; });
    if (st.confirmBelow) p.confirm_below_minimum = true;
    try {
      const r = await api('orders.create', p, st.confirmBelow ? key + '-below' : key);
      const o = r && r.replayed ? r.data : r;
      toast('已建立訂單 ' + o.display_no, 'ok'); d.close();
      location.hash = '#/order?id=' + encodeURIComponent(o.order_id);
    } catch (e) {
      if (e.code === 'CONFLICT' && e.details && e.details.below_minimum) {
        mount(banner, h('div', { class: 'danger-box stack' }, h('strong', null, '成交價低於公司核准底價 ' + ntd(e.details.minimum_price)),
          h('button', { type: 'button', class: 'btn', onclick: () => { st.confirmBelow = true; busy(btn, save); } }, '我已取得核准，仍要建立')));
      } else mount(banner, h('div', { class: 'danger-box' }, e.message));
    }
  }
  const btn = h('button', { class: 'btn primary', onclick: () => busy(btn, save) }, h('span', { class: 'lbl' }, '建立訂單'));
  const d = dialog({ title: '新車訂單（簽約）', drawer: true, body: h('div', { class: 'stack' }, banner,
    h('div', { class: 'field' }, h('label', { class: 'req' }, '客戶'), cust),
    h('div', { class: 'field' }, h('label', { class: 'req' }, '車型、顏色與版本'), carShown, prefill.variant_id ? h('details', null, h('summary', null, '更換車型'), picker) : picker),
    h('div', { class: 'field' }, h('label', { for: 'o-price', class: 'req' }, '成交價（元）'), h('div', { class: 'row' }, price, priceHint)),
    h('div', { class: 'field' }, h('label', { for: 'o-signed', class: 'req' }, '簽約日'), signed),
    h('details', { class: 'more-fields' }, h('summary', null, '訂金、預計到車（可之後再補）'), h('div', { class: 'stack' },
      h('div', { class: 'field' }, h('label', { for: 'o-dep' }, '訂金（元）'), deposit), h('div', { class: 'field' }, h('label', { for: 'o-arr' }, '預計到車日'), arrival))),
    prefill.promotion_ids && prefill.promotion_ids.length ? h('p', { class: 'meta' }, '會套用試算時選的 ' + prefill.promotion_ids.length + ' 項優惠並占用配額') : h('p', { class: 'meta' }, '會自動套用目前確定適用的優惠；候選優惠不會占用配額'),
    h('p', { class: 'meta' }, '建立後會保存當下的價格、優惠與試算快照；沒有車輛檔的話會自動建立（含顏色）。')),
    actions: [h('button', { class: 'btn ghost', onclick: () => d.close() }, '取消'), btn] });
  return d;
}

export async function render(el, ctx) {
  let state = ctx.query.get('state') || '';
  const box = h('div');
  async function load() {
    mount(box, loading());
    let list;
    try { list = await api('orders.list', state ? { state } : {}); } catch (e) { mount(box, errorState(e, load)); return; }
    if (!list.length) { mount(box, h('div', { class: 'state' }, h('p', null, state ? '沒有符合的訂單' : '還沒有訂單'), ctx.can('customers', 'write') ? h('button', { class: 'btn primary', onclick: () => openOrderForm({}) }, icon('plus'), '建立訂單') : null)); return; }
    mount(box, h('div', { class: 'car-cards' }, list.map((o) => h('a', { class: 'car-card', href: '#/order?id=' + encodeURIComponent(o.order_id) },
      h('div', { class: 'cc-img' }, carVisual(o._visual, { size: 'md', caption: false }), h('span', { class: 'badge cc-badge ' + STATE[o.state][1] }, STATE[o.state][0])),
      h('div', { class: 'cc-body' }, h('strong', { class: 'cc-title' }, o._labels.customer_id || '—'),
        h('div', { class: 'cc-car' }, [o.color, o._labels.variant_id].filter(Boolean).join(' ')),
        h('div', { class: 'meta' }, o.display_no + '　簽約 ' + o.signed_on.slice(5).replace('-', '/') + '　' + wan(o.deal_price)))))));
  }
  const chips = h('div', { class: 'chips' }, [['', '全部'], ...Object.entries(STATE).map(([k, v]) => [k, v[0]])].map(([k, l]) => {
    const b = h('button', { type: 'button', class: 'chip sm', 'aria-pressed': String(k === state), onclick: () => { state = k; chips.querySelectorAll('.chip').forEach((c) => c.setAttribute('aria-pressed', String(c === b))); load(); } }, l);
    return b;
  }));
  mount(el, h('div', { class: 'page-head' }, h('h2', null, '新車訂單'), ctx.can('customers', 'write') ? h('button', { class: 'btn primary', onclick: () => openOrderForm({}) }, icon('plus'), '建立') : null),
    h('div', { class: 'lobby-tools' }, chips), box);
  load();
}

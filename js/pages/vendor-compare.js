/**
 * 多廠商採購比價（§20）：選一個商品，並排看各廠商的報價、最近一次實際進價、交期與起訂量。
 * 最低價只是參考標示；沒有計入運費、稅別與起訂量。報價資料在「廠商報價」建立與維護。
 */
import { h, mount, loading, empty, errorState } from '../ui.js';
import { api } from '../api.js';
import { ntd } from '../finance-ui.js';

export const title = '廠商比價';
export const perm = ['internal_pricing', 'read'];

export async function render(el, ctx) {
  const out = h('div', { class: 'stack' });
  let products = [];
  try { products = (await api('entity.list', { type: 'products', page_size: 200 })).items.filter((p) => p.inventory_type !== 'SERVICE' || true); } catch (e) { mount(el, errorState(e)); return; }
  const sel = h('select', { id: 'cmp-product', 'aria-label': '商品' }, h('option', { value: '' }, '選擇商品'), products.map((p) => h('option', { value: p.product_id, selected: ctx.query.get('product_id') === p.product_id ? '' : null }, p.name + '（' + p.sku + '）')));
  async function load() {
    if (!sel.value) { mount(out, empty('先選一個商品')); return; }
    mount(out, loading());
    try {
      const r = await api('vendors.compare', { product_id: sel.value });
      if (!r.vendors.length) { mount(out, empty('這個商品還沒有任何廠商報價或進貨紀錄'), h('a', { class: 'btn', href: '#/list?type=vendorprices' }, '新增廠商報價')); return; }
      mount(out,
        h('p', { class: 'meta' }, '預設成本 ' + (r.product.default_cost !== null ? ntd(r.product.default_cost) : '未填') + '　最近進貨成本 ' + (r.product.last_purchase_cost !== null ? ntd(r.product.last_purchase_cost) : '未填')),
        h('div', { class: 'list' }, r.vendors.map((v) => h('div', { class: 'list-item' + (v.cheapest ? ' best' : '') },
          h('div', { class: 'grow' },
            h('div', { class: 'title' }, v.vendor + (v.is_primary ? '（主要廠商）' : '') + (v.preferred ? '（常用）' : '')),
            h('div', { class: 'meta' }, [v.quote ? '報價日 ' + (v.quote.effective_date || '未填') : '沒有報價', v.quote && v.quote.lead_time ? '交期 ' + v.quote.lead_time + ' 天' : null, v.quote && v.quote.min_qty ? '起訂 ' + v.quote.min_qty : null].filter(Boolean).join('　')),
            h('div', { class: 'meta' }, v.last_purchase ? '最近進貨 ' + v.last_purchase.date + '：' + ntd(v.last_purchase.unit_price) + ' × ' + v.last_purchase.qty + '　平均 ' + ntd(v.avg_price) + '（' + v.purchase_orders + ' 張採購單）' : '尚無進貨紀錄'),
            v.quote && v.quote.note ? h('div', { class: 'meta' }, v.quote.note) : null),
          h('div', { style: 'text-align:right' }, h('strong', null, v.quote && v.quote.cost !== null ? ntd(v.quote.cost) : '—'),
            v.cheapest ? h('div', { class: 'badge ok' }, '報價最低') : (v.diff_vs_cheapest ? h('div', { class: 'meta' }, '+' + ntd(v.diff_vs_cheapest)) : null),
            !v.active ? h('div', { class: 'badge' }, '已停用') : null)))),
        r.notes.map((t) => h('p', { class: 'meta' }, t)),
        h('div', { class: 'row' }, h('a', { class: 'btn', href: '#/list?type=vendorprices' }, '管理廠商報價'), h('a', { class: 'btn ghost', href: '#/purchases' }, '建立採購單')));
    } catch (e) { mount(out, errorState(e, load)); }
  }
  sel.addEventListener('change', load);
  mount(el, h('div', { class: 'page-head' }, h('h2', null, '廠商比價')), h('div', { class: 'field' }, h('label', { for: 'cmp-product' }, '商品'), sel), out);
  load();
}

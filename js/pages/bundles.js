/**
 * 贈品套組（§19.1）：常用贈品組合的範本，領用時一鍵帶入明細、仍可逐項調整。
 * 套組本身沒有價格；成本只依各子項計一次，不會重複入帳。
 */
import { h, mount, loading, errorState, toast, dialog, newKey, busy, icon, empty } from '../ui.js';
import { api } from '../api.js';

export const title = '贈品套組';
export const perm = ['gifts', 'read'];

function editor(bundle, products, done) {
  const st = { name: bundle ? bundle.name : '', note: bundle && bundle.note || '', qty: {} };
  if (bundle) bundle.items.forEach((i) => { st.qty[i.product_id] = i.qty; });
  const banner = h('div');
  const name = h('input', { type: 'text', maxlength: '30', value: st.name, id: 'bd-name', placeholder: '例如：交車禮包' });
  const list = h('div', { class: 'list' }, products.map((o) => {
    const n = h('span', { class: 'qty' }, String(st.qty[o.product_id] || 0));
    const set = (v) => { v = Math.max(0, Math.min(999, v)); st.qty[o.product_id] = v; n.textContent = String(v); };
    return h('div', { class: 'list-item' }, h('div', { class: 'grow' }, h('div', { class: 'title' }, o.name), h('div', { class: 'meta' }, o.unit)),
      h('div', { class: 'stepper' }, h('button', { type: 'button', class: 'icon-btn', 'aria-label': '減少 ' + o.name, onclick: () => set((st.qty[o.product_id] || 0) - 1) }, '−'), n,
        h('button', { type: 'button', class: 'icon-btn', 'aria-label': '增加 ' + o.name, onclick: () => set((st.qty[o.product_id] || 0) + 1) }, '+')));
  }));
  const key = newKey('bundle');
  const btn = h('button', { class: 'btn primary', onclick: () => busy(btn, async () => {
    const items = Object.entries(st.qty).filter(([, q]) => q > 0).map(([product_id, qty]) => ({ product_id, qty }));
    banner.replaceChildren();
    if (!name.value.trim()) { mount(banner, h('div', { class: 'danger-box' }, '請填套組名稱')); return; }
    if (!items.length) { mount(banner, h('div', { class: 'danger-box' }, '請至少選一個品項')); return; }
    try {
      await api('bundles.save', { bundle_id: bundle ? bundle.bundle_id : undefined, name: name.value.trim(), items, active: bundle ? bundle.active : true, expected_row_version: bundle ? bundle.row_version : undefined }, key);
      toast('已儲存套組', 'ok'); d.close(); done();
    } catch (e) { mount(banner, h('div', { class: 'danger-box' }, e.message)); }
  }) }, h('span', { class: 'lbl' }, '儲存'));
  const d = dialog({ title: bundle ? '修改套組' : '新增套組', drawer: true, body: h('div', { class: 'stack' }, banner,
    h('div', { class: 'field' }, h('label', { for: 'bd-name', class: 'req' }, '名稱'), name),
    h('p', { class: 'meta' }, '套組只是領用時的快速範本，本身沒有價格；成本一律依各品項的庫存成本計算一次。'), list),
    actions: [h('button', { class: 'btn ghost', onclick: () => d.close() }, '取消'), btn] });
}

export async function render(el, ctx) {
  const canEdit = ctx.can('gifts', 'purchase');
  const box = h('div');
  let products = [];
  async function load() {
    mount(box, loading());
    let list;
    try { [list, products] = await Promise.all([api('bundles.list', { all: true }), api('stock.overview', {})]); } catch (e) { mount(box, errorState(e, load)); return; }
    products = products.filter((p) => p.inventory_type !== 'MADE_TO_ORDER');
    mount(box, list.length ? h('div', { class: 'list' }, list.map((b) => h('div', { class: 'list-item' + (b.active ? '' : ' is-off') },
      h('div', { class: 'grow' }, h('div', { class: 'title' }, b.name, b.active ? null : h('span', { class: 'badge' }, '已停用')),
        h('div', { class: 'meta' }, b.items.map((i) => i.name + ' × ' + i.qty + (i.product_active ? '' : '（已停用）')).join('、'))),
      canEdit ? h('div', { class: 'row' },
        h('button', { class: 'btn ghost sm', onclick: () => editor(b, products, load) }, '修改'),
        h('button', { class: 'btn ghost sm', onclick: async () => { try { await api('bundles.setActive', { bundle_id: b.bundle_id, active: !b.active }, newKey('bundle')); load(); } catch (e) { toast(e.message, 'bad'); } } }, b.active ? '停用' : '啟用')) : null)))
      : empty('還沒有套組。新增常用的交車禮包後，領用時就能一鍵帶入。'));
  }
  mount(el, h('div', { class: 'page-head' }, h('h2', null, '贈品套組'), canEdit ? h('button', { class: 'btn primary', onclick: () => editor(null, products, load) }, icon('plus'), '新增套組') : null), box);
  load();
}

/**
 * 報價單（§13）清單與編輯表單。品項快選（商品、套組式常用項目）、自訂項目、即時金額預覽（以後端計算為準）。
 */
import { h, mount, loading, errorState, toast, dialog, newKey, busy, icon } from '../ui.js';
import { api } from '../api.js';
import { carVisual, carPicker } from '../car-visual.js';
import { fkPicker, dateAfter, wan } from '../forms.js';

export const title = '報價單';
export const perm = ['quotes', 'read'];
export const QTYPE = { NEW_CAR: '新車', REPAIR: '維修', MODIFY: '改裝', ACCESSORY: '配件', DETAILING: '美容', MAINTENANCE: '保養', INSURANCE: '保險', AGENCY: '代辦' };
export const QSTATE = { DRAFT: ['草稿', ''], SENT: ['已發送', 'warn'], ACCEPTED: ['客戶接受', 'ok'], REJECTED: ['客戶拒絕', 'bad'], EXPIRED: ['已過期', 'bad'], CANCELLED: ['已取消', ''], CONVERTED: ['已轉單', 'ok'] };
const LTYPE = { VEHICLE: '車款', ACCESSORY: '配件', SERVICE: '施工', FEE: '規費', OTHER: '其他' };
export const ntd = (v) => (v === null || v === undefined ? '—' : 'NT$ ' + Math.round(v).toLocaleString('zh-TW'));

function preview(items) {
  // 與後端相同規則的預覽（稅率以 5% 預覽；儲存後以系統設定計算）
  let total = 0;
  items.forEach((i) => { const line = Math.round((Number(i.quantity) || 0) * (Number(i.price) || 0)) + (Number(i.labor) || 0) - (Number(i.discount) || 0); total += i.tax_basis === 'EXCL' ? Math.round(line * 1.05) : line; });
  return total;
}

/** 新增／編輯報價。q 為既有草稿；prefill：{ quote_type, customer_id, customer_label, variant_id, variant, color, vehicle_id, vehicle_label } */
export function openQuoteForm({ q, prefill, canInternal, onSaved }) {
  prefill = prefill || {};
  const st = { quote_type: q ? q.quote_type : (prefill.quote_type || 'NEW_CAR'), customer_id: q ? q.customer_id : prefill.customer_id || null, vehicle_id: q ? q.vehicle_id : prefill.vehicle_id || null,
    variant_id: q ? q.variant_id : prefill.variant_id || null, color: q ? q.color : prefill.color || null, variant: prefill.variant || (q && q._labels.variant_id) || null };
  const rows = q ? q.items.map((i) => Object.assign({}, i)) : [];
  if (!rows.length && st.quote_type === 'NEW_CAR') rows.push({ line_type: 'VEHICLE', description: st.variant || '', quantity: 1, price: null, discount: null, tax_basis: 'INCL' });
  const typeChips = h('div', { class: 'chips' }, Object.entries(QTYPE).map(([k, l]) => {
    const b = h('button', { type: 'button', class: 'chip sm', 'aria-pressed': String(k === st.quote_type), disabled: q ? true : null, onclick: () => { st.quote_type = k; typeChips.querySelectorAll('.chip').forEach((c) => c.setAttribute('aria-pressed', String(c === b))); drawCar(); } }, l);
    return b;
  }));
  const cust = st.customer_id && (prefill.customer_label || (q && q._labels.customer_id)) ? h('div', { class: 'fk-current' }, prefill.customer_label || q._labels.customer_id) : fkPicker('customers', st.customer_id, null, (id) => { st.customer_id = id; });
  const carBox = h('div');
  function drawCar() {
    if (st.quote_type === 'NEW_CAR') {
      const shown = h('div', { class: 'fk-current' }, [st.color, st.variant].filter(Boolean).join('　') || '點選車型、顏色與版本');
      mount(carBox, h('div', { class: 'field' }, h('label', { class: 'req' }, '車型'), shown, carPicker({ variant_id: st.variant_id, color: st.color }, (s) => {
        st.variant_id = s.variant_id; st.color = s.color; st.variant = s.variant; shown.textContent = [s.color, s.variant].filter(Boolean).join('　') || '請點選版本';
        const veh = rows.find((r) => r.line_type === 'VEHICLE');
        if (veh && s.variant) { veh.description = s.variant + (s.color ? '（' + s.color + '）' : ''); drawRows(); }
      })));
    } else mount(carBox, h('div', { class: 'field' }, h('label', null, '車輛（轉售後工單時必填）'), fkPicker('vehicles', st.vehicle_id, prefill.vehicle_label || null, (id) => { st.vehicle_id = id; })));
  }
  const rowsBox = h('div', { class: 'stack' });
  const totalEl = h('div', { class: 'q-total' });
  const upd = () => { totalEl.textContent = '預覽合計 ' + ntd(preview(rows)) + '（儲存後依稅率設定計算）'; };
  function drawRows() {
    mount(rowsBox, rows.map((r, k) => {
      const inp = (key, attrs) => { const el = h('input', Object.assign({ value: r[key] ?? '', 'aria-label': attrs['aria-label'] }, attrs)); el.addEventListener('input', () => { r[key] = el.type === 'number' ? (el.value === '' ? null : Number(el.value)) : el.value; upd(); }); return el; };
      const lt = h('select', { 'aria-label': '類型' }, Object.entries(LTYPE).map(([v, l]) => h('option', { value: v, selected: r.line_type === v ? true : null }, l)));
      lt.addEventListener('change', () => { r.line_type = lt.value; });
      const tb = h('select', { 'aria-label': '稅' }, [['INCL', '含稅'], ['EXCL', '未稅'], ['NONE', '免稅']].map(([v, l]) => h('option', { value: v, selected: (r.tax_basis || 'INCL') === v ? true : null }, l)));
      tb.addEventListener('change', () => { r.tax_basis = tb.value; upd(); });
      return h('div', { class: 'q-row' },
        h('div', { class: 'q-row-head' }, lt, inp('description', { placeholder: '品名', maxlength: '200', 'aria-label': '品名', class: 'grow' }), h('button', { type: 'button', class: 'btn ghost sm', onclick: () => { rows.splice(k, 1); drawRows(); upd(); } }, '刪除')),
        h('div', { class: 'q-row-nums' },
          h('label', null, '數量', inp('quantity', { type: 'number', min: '1', step: '1', inputmode: 'numeric', 'aria-label': '數量' })),
          h('label', null, '單價', inp('price', { type: 'number', min: '0', step: '100', inputmode: 'numeric', 'aria-label': '單價' })),
          h('label', null, '工資', inp('labor', { type: 'number', min: '0', step: '100', inputmode: 'numeric', 'aria-label': '工資' })),
          h('label', null, '折扣', inp('discount', { type: 'number', min: '0', step: '100', inputmode: 'numeric', 'aria-label': '折扣' })),
          h('label', null, '稅', tb),
          canInternal ? h('label', { class: 'internal' }, '成本（內部）', inp('cost', { type: 'number', min: '0', step: '100', inputmode: 'numeric', 'aria-label': '成本' })) : null));
    }));
  }
  drawRows(); upd(); drawCar();
  const quickBox = h('div', { class: 'chips' });
  (async () => {
    try {
      const prods = await api('entity.list', { type: 'products', page_size: 40 });
      mount(quickBox, prods.items.filter((p) => p.active !== false).slice(0, 24).map((p) => h('button', { type: 'button', class: 'chip sm', onclick: () => {
        rows.push({ line_type: p.category === 'OUTSOURCED_SERVICE' ? 'SERVICE' : 'ACCESSORY', product_id: p.product_id, description: p.name, quantity: 1, price: p.suggested_price ?? null, cost: canInternal ? (p.default_cost ?? p.last_purchase_cost ?? null) : undefined, tax_basis: 'INCL' }); drawRows(); upd();
      } }, '＋' + p.name)));
    } catch (e) { mount(quickBox); }
  })();
  const validity = h('input', { id: 'q-valid', type: 'date', value: q ? q.validity || '' : dateAfter(7) });
  const terms = h('textarea', { id: 'q-terms', maxlength: '1000', placeholder: '例如：簽約付訂金 5 萬，交車前付清尾款' }); terms.value = q ? q.payment_terms || '' : '';
  const note = h('textarea', { id: 'q-note', maxlength: '2000' }); note.value = q ? q.note || '' : '';
  const banner = h('div');
  const key = newKey(q ? 'qupd' : 'qnew');
  const save = h('button', { class: 'btn primary', onclick: () => busy(save, async () => {
    banner.replaceChildren();
    const items = rows.map((r) => ({ line_type: r.line_type || 'OTHER', product_id: r.product_id || undefined, description: (r.description || '').trim(), quantity: Number(r.quantity) || 0, price: r.price ?? null, labor: r.labor ?? null, discount: r.discount ?? null, tax_basis: r.tax_basis || 'INCL', cost: canInternal ? r.cost ?? null : undefined }));
    const p = { customer_id: st.customer_id, vehicle_id: st.vehicle_id, variant_id: st.variant_id, color: st.color, validity: validity.value || null, payment_terms: terms.value.trim() || null, note: note.value.trim() || null, items };
    try {
      let r;
      if (q) r = await api('quotes.update', Object.assign({ quote_version_id: q.quote_version_id, expected_row_version: q.row_version }, p), key);
      else { Object.keys(p).forEach((k) => { if (p[k] === null || p[k] === undefined) delete p[k]; }); r = await api('quotes.create', Object.assign({ quote_type: st.quote_type }, p), key); }
      const out = r && r.replayed ? r.data : r;
      toast(q ? '已儲存' : '已建立報價草稿', 'ok'); d.close(); onSaved(out);
    } catch (e) { mount(banner, h('div', { class: 'danger-box' }, e.message)); banner.scrollIntoView({ block: 'center' }); }
  }) }, h('span', { class: 'lbl' }, q ? '儲存' : '建立草稿'));
  const d = dialog({ title: q ? '編輯報價 ' + q.display_no + ' V' + q.version : '新增報價', drawer: true, body: h('div', { class: 'stack' }, banner,
    h('div', { class: 'field' }, h('label', { class: 'req' }, '類型'), typeChips),
    h('div', { class: 'field' }, h('label', null, '客戶（正式發送前必填）'), cust), carBox,
    h('div', { class: 'field' }, h('label', { class: 'req' }, '品項'), rowsBox, h('button', { type: 'button', class: 'btn ghost', onclick: () => { rows.push({ line_type: 'OTHER', description: '', quantity: 1, tax_basis: 'INCL' }); drawRows(); } }, icon('plus'), '自訂項目'),
      h('div', { class: 'meta' }, '快選商品'), quickBox, totalEl),
    h('div', { class: 'field' }, h('label', { for: 'q-valid' }, '有效期限'), validity),
    h('details', { class: 'more-fields', open: q && (q.payment_terms || q.note) ? true : null }, h('summary', null, '付款條件、備註'), h('div', { class: 'stack' },
      h('div', { class: 'field' }, h('label', { for: 'q-terms' }, '付款條件'), terms), h('div', { class: 'field' }, h('label', { for: 'q-note' }, '備註（客戶看得到）'), note)))),
    actions: [h('button', { class: 'btn ghost', onclick: () => d.close() }, '取消'), save] });
}

export async function render(el, ctx) {
  let status = ctx.query.get('status') || '';
  const box = h('div');
  const canWrite = ctx.can('quotes', 'write');
  const add = () => openQuoteForm({ canInternal: ctx.can('internal_pricing', 'read'), onSaved: (q) => { location.hash = '#/quote?id=' + encodeURIComponent(q.quote_version_id); } });
  async function load() {
    mount(box, loading());
    let list;
    try { list = await api('quotes.list', status ? { status } : {}); } catch (e) { mount(box, errorState(e, load)); return; }
    if (!list.length) { mount(box, h('div', { class: 'state' }, h('p', null, status ? '沒有符合的報價' : '還沒有報價單'), canWrite ? h('button', { class: 'btn primary', onclick: add }, icon('plus'), '新增報價') : null)); return; }
    mount(box, h('div', { class: 'car-cards' }, list.map((q) => h('a', { class: 'car-card', href: '#/quote?id=' + encodeURIComponent(q.quote_version_id) },
      h('div', { class: 'cc-img' }, carVisual(q._visual, { size: 'md', caption: false }), h('span', { class: 'badge cc-badge ' + QSTATE[q.status][1] }, QSTATE[q.status][0])),
      h('div', { class: 'cc-body' }, h('strong', { class: 'cc-title' }, q._labels.customer_id || '未指定客戶'),
        h('div', { class: 'cc-car' }, QTYPE[q.quote_type] + (q._labels.variant_id ? '　' + [q.color, q._labels.variant_id].filter(Boolean).join(' ') : '')),
        h('div', { class: 'meta' }, q.display_no + ' V' + q.version + '　' + (q.totals ? wan(q.totals.total) : '') + (q.validity ? '　至 ' + q.validity.slice(5).replace('-', '/') : '')))))));
  }
  const chips = h('div', { class: 'chips' }, [['', '全部'], ...Object.entries(QSTATE).map(([k, v]) => [k, v[0]])].map(([k, l]) => {
    const b = h('button', { type: 'button', class: 'chip sm', 'aria-pressed': String(k === status), onclick: () => { status = k; chips.querySelectorAll('.chip').forEach((c) => c.setAttribute('aria-pressed', String(c === b))); load(); } }, l);
    return b;
  }));
  mount(el, h('div', { class: 'page-head' }, h('h2', null, '報價單'), canWrite ? h('button', { class: 'btn primary', onclick: add }, icon('plus'), '新增') : null), h('div', { class: 'lobby-tools' }, chips), box);
  load();
}

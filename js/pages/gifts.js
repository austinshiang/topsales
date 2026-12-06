/**
 * 贈品領用：清單＋新增（客戶、用途、負擔方、商品數量步進器顯示可用量）。庫存不足時可改建「待補貨」單。
 */
import { h, mount, loading, errorState, toast, dialog, newKey, busy, icon, empty, confirmDanger, guardDirty } from '../ui.js';
import { api } from '../api.js';
import { fkPicker, dateAfter } from '../forms.js';

export const title = '贈品領用';
export const STATE = { PLANNED: ['待補貨／待預留', 'warn'], RESERVED: ['已預留', 'info'], ISSUED_PENDING: ['已出庫待交付', 'info'], DELIVERED: ['已交付', 'ok'], RETURNED: ['已退回', ''], CANCELLED: ['已取消', ''] };
export const PAYER = { PERSONAL: '本人', COMPANY: '公司', VENDOR: '廠商', CUSTOMER: '客戶', SHARED: '共同負擔' };

export function openIssueForm(prefill, onDone) {
  const st = { customer_id: prefill.customer_id || null, purpose: '交車禮', payer: 'PERSONAL', qty: {}, bundle_id: null };
  const setters = {};
  const bundleBox = h('div');
  const share = h('input', { type: 'number', inputmode: 'numeric', min: '0', placeholder: '本人負擔金額（元）', id: 'g-share' });
  const shareBox = h('div', { class: 'field', hidden: true }, h('label', { for: 'g-share', class: 'req' }, '本人負擔'), share);
  const date = h('input', { type: 'date', value: dateAfter(3), 'aria-label': '預計交付日' });
  const prodBox = h('div', null, loading());
  const banner = h('div');
  const chipRow = (opts, cur, set) => { const w = h('div', { class: 'chips' }); Object.entries(opts).forEach(([k, t]) => { const b = h('button', { type: 'button', class: 'chip', 'aria-pressed': String(k === cur), onclick: () => { w.querySelectorAll('.chip').forEach((c) => c.setAttribute('aria-pressed', String(c === b))); set(k); } }, t); w.appendChild(b); }); return w; };
  api('stock.overview', {}).then((list) => {
    const usable = list.filter((o) => o.inventory_type !== 'MADE_TO_ORDER');
    mount(prodBox, usable.length ? h('div', { class: 'list' }, usable.map((o) => {
      const n = h('span', { class: 'qty' }, '0');
      const set = (v) => { v = Math.max(0, v); st.qty[o.product_id] = v; n.textContent = String(v); };
      setters[o.product_id] = set;
      return h('div', { class: 'list-item' }, h('div', { class: 'grow' }, h('div', { class: 'title' }, o.name), h('div', { class: 'meta' }, o.inventory_type === 'STOCKED' ? '可用 ' + o.available + ' ' + o.unit : '廠商直送／服務')),
        h('div', { class: 'stepper' }, h('button', { type: 'button', class: 'icon-btn', 'aria-label': '減少 ' + o.name, onclick: () => set((st.qty[o.product_id] || 0) - 1) }, '−'), n,
          h('button', { type: 'button', class: 'icon-btn', 'aria-label': '增加 ' + o.name, onclick: () => set((st.qty[o.product_id] || 0) + 1) }, '+')));
    })) : empty('尚無商品，請先到「商品資料」新增'));
  }).catch((e) => mount(prodBox, errorState(e)));
  api('bundles.list', {}).then((bs) => {
    if (!bs.length) return;
    const g = h('div', { class: 'chips' }, bs.map((b) => h('button', { type: 'button', class: 'chip', 'aria-pressed': 'false', title: b.items.map((i) => i.name + '×' + i.qty).join('、'), onclick: (ev) => {
      Object.keys(st.qty).forEach((k) => setters[k] && setters[k](0));
      b.items.forEach((i) => setters[i.product_id] && setters[i.product_id](i.qty));
      st.bundle_id = b.bundle_id;
      g.querySelectorAll('.chip').forEach((c) => c.setAttribute('aria-pressed', String(c === ev.currentTarget)));
    } }, b.name)));
    mount(bundleBox, h('div', { class: 'field' }, h('label', null, '套組（一鍵帶入，可再調整數量）'), g));
  }).catch(() => {});
  const key = newKey('gift');
  async function submit(reserve) {
    banner.replaceChildren();
    const items = Object.entries(st.qty).filter(([, q]) => q > 0).map(([product_id, qty]) => ({ product_id, qty }));
    if (!st.customer_id) { mount(banner, h('div', { class: 'danger-box' }, '請選擇客戶')); return; }
    if (!items.length) { mount(banner, h('div', { class: 'danger-box' }, '請至少選一項贈品')); return; }
    const payload = { customer_id: st.customer_id, purpose: st.purpose, payer: st.payer, items, planned_delivery: date.value || undefined };
    if (st.bundle_id) payload.bundle_id = st.bundle_id;
    if (prefill.vehicle_id) payload.vehicle_id = prefill.vehicle_id;
    if (prefill.order_id) payload.order_id = prefill.order_id;
    if (prefill.commitment_id) payload.commitment_id = prefill.commitment_id;
    if (st.payer === 'SHARED') payload.personal_share = Number(share.value || 0);
    if (reserve === false) payload.reserve = false;
    try { const r = await api('gifts.create', payload, reserve === false ? key + '-nr' : key); const g = r.replayed ? r.data : r; toast(g.state === 'RESERVED' ? '已建立並預留庫存' : '已建立待補貨領用單', 'ok'); submitted = true; d.close(); onDone(g); }
    catch (e) {
      if (e.details && e.details.budget_overrun) {
        const ov = e.details;
        if (!ov.can_approve) { mount(banner, h('div', { class: 'danger-box' }, e.message + '（需要 Owner 授權超支，或先到「預算」追加額度）')); return; }
        const c = await confirmDanger({ title: '超出預算', impact: e.message + '。Owner 可填寫原因授權超支；授權會記在預算的調整紀錄。', confirmText: '授權超支並建立', requireReason: true, danger: false });
        if (!c.ok) return;
        try { const r2 = await api('gifts.create', { ...payload, overrun_reason: c.reason }, newKey('gift')); const g2 = r2.replayed ? r2.data : r2; toast('已授權超支並建立領用單', 'ok'); submitted = true; d.close(); onDone(g2); }
        catch (e2) { mount(banner, h('div', { class: 'danger-box' }, e2.message)); }
        return;
      }
      if (e.code === 'OUT_OF_STOCK') mount(banner, h('div', { class: 'danger-box stack' }, h('strong', null, e.message), h('button', { class: 'btn', onclick: () => submit(false) }, '先建立領用單（不預留），補貨後再預留')));
      else mount(banner, h('div', { class: 'danger-box' }, e.message));
    }
  }
  const btn = h('button', { class: 'btn primary', onclick: () => busy(btn, () => submit(true)) }, h('span', { class: 'lbl' }, '建立並預留'));
  let submitted = false;
  const guard = guardDirty(() => !submitted && (Object.values(st.qty).some((q) => q > 0) || (!!st.customer_id && st.customer_id !== (prefill.customer_id || null))));
  const d = dialog({ title: '贈品領用', drawer: true, beforeClose: guard.beforeClose, onClose: guard.release, body: h('div', { class: 'stack' }, banner,
    h('div', { class: 'field' }, h('label', { class: 'req' }, '客戶'), fkPicker('customers', st.customer_id, prefill.customer_label, (v) => { st.customer_id = v; })),
    h('div', { class: 'field' }, h('label', null, '用途'), chipRow({ 交車禮: '交車禮', 生日: '生日', 節慶: '節慶', 補償: '補償', 其他: '其他' }, st.purpose, (v) => { st.purpose = v; })),
    h('div', { class: 'field' }, h('label', null, '誰負擔'), chipRow(PAYER, st.payer, (v) => { st.payer = v; shareBox.hidden = v !== 'SHARED'; }), h('div', { class: 'hint' }, '只有「本人」與共同負擔中的本人部分會計入你的費用')),
    shareBox, h('div', { class: 'field' }, h('label', null, '預計交付日'), date), h('h3', null, '贈品'), bundleBox, prodBox),
    actions: [h('button', { class: 'btn ghost', onclick: () => d.close() }, '取消'), btn] });
}

export async function render(el, ctx) {
  let state = '';
  const box = h('div');
  async function load() {
    mount(box, loading());
    let list;
    try { list = await api('gifts.list', state ? { state } : {}); } catch (e) { mount(box, errorState(e, load)); return; }
    mount(box, list.length ? h('div', { class: 'list' }, list.map((g) => h('a', { class: 'list-item entity-row', href: '#/gift?id=' + encodeURIComponent(g.gift_issue_id) },
      h('div', { class: 'grow' }, h('div', { class: 'title' }, g.customer + '｜' + g.purpose), h('div', { class: 'meta' }, [g.display_no, g.item_count + ' 項', PAYER[g.payer] + '負擔', g.planned_delivery ? '預計 ' + g.planned_delivery : null].filter(Boolean).join('　'))),
      h('span', { class: 'badge ' + STATE[g.state][1] }, STATE[g.state][0])))) : empty('尚無領用單'));
  }
  const chips = h('div', { class: 'chips' }, [['', '全部'], ...Object.entries(STATE).map(([k, v]) => [k, v[0]])].map(([k, t]) => {
    const b = h('button', { type: 'button', class: 'chip sm', 'aria-pressed': String(k === state), onclick: () => { state = k; chips.querySelectorAll('.chip').forEach((c) => c.setAttribute('aria-pressed', String(c === b))); load(); } }, t);
    return b;
  }));
  const add = () => openIssueForm({}, (g) => { location.hash = '#/gift?id=' + encodeURIComponent(g.gift_issue_id); });
  mount(el, h('div', { class: 'page-head' }, h('h2', null, '贈品領用'), h('div', { class: 'row' }, h('a', { class: 'btn ghost', href: '#/bundles' }, '贈品套組'), ctx.can('gifts', 'issue') ? h('button', { class: 'btn primary', onclick: add }, icon('plus'), '新增領用') : null)),
    h('div', { class: 'lobby-tools' }, chips), box);
  load();
}

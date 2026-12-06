/**
 * 批次調價（§05）：選車型 → 設定調整方式 → 預覽每個版本的新舊價 → 確認套用。
 * 只調整公開「建議售價」；會新增價格版本、保留舊價格歷史；套用前先做救援快照。
 */
import { h, mount, loading, errorState, toast, newKey, busy, confirmDanger } from '../ui.js';
import { api } from '../api.js';
import { dateAfter } from '../forms.js';

export const title = '批次調價';
export const perm = ['rules', 'manage'];
const nt = (v) => 'NT$ ' + Number(v).toLocaleString('zh-TW');

export async function render(el, ctx) {
  let models;
  mount(el, loading());
  try { models = await api('catalog.list'); } catch (e) { mount(el, errorState(e, () => render(el, ctx))); return; }
  const st = { picked: new Set(), type: 'PERCENT', round_to: 1000, plan: null };
  const value = h('input', { type: 'number', step: 'any', inputmode: 'decimal', id: 'bp-v', placeholder: '例如 2 或 -1.5', 'aria-label': '調整數值' });
  const from = h('input', { type: 'date', id: 'bp-from', value: dateAfter(0) });
  const reason = h('input', { type: 'text', id: 'bp-reason', maxlength: '200', placeholder: '例如：和泰 2026/12 價目表' });
  const out = h('div');
  const chips = (opts, get, set) => { const w = h('div', { class: 'chips' }); const paint = () => w.querySelectorAll('.chip').forEach((c, i) => c.setAttribute('aria-pressed', String(opts[i][0] === get()))); opts.forEach(([k, t]) => w.appendChild(h('button', { type: 'button', class: 'chip sm', onclick: () => { set(k); paint(); st.plan = null; out.replaceChildren(); } }, t))); paint(); return w; };
  const body = () => ({ model_ids: [...st.picked], adjust: { type: st.type, value: Number(value.value), round_to: st.round_to }, effective_from: from.value, reason: reason.value.trim() });

  async function preview() {
    out.replaceChildren();
    if (!st.picked.size) { toast('請先選擇車型', 'bad'); return; }
    if (value.value === '' || !Number.isFinite(Number(value.value))) { toast('請輸入調整數值', 'bad'); return; }
    try { st.plan = await api('catalog.batchPricePreview', body()); } catch (e) { toast(e.message, 'bad'); return; }
    const p = st.plan;
    const apply = h('button', { class: 'btn primary', disabled: !p.rows.length || null, onclick: () => busy(apply, async () => {
      const c = await confirmDanger({ title: '調整 ' + p.rows.length + ' 個版本的建議售價', impact: '會新增新的價格版本（生效日 ' + from.value + '），舊價格保留為歷史；已建立的報價與訂單不受影響。套用前系統會先做救援快照。', confirmText: '確認調價', danger: false });
      if (!c.ok) return;
      try { const r = await api('catalog.batchPriceApply', { ...body(), expected_plan_hash: p.plan_hash }, newKey('bprice')); const d = r.replayed ? r.data : r; toast('已更新 ' + d.updated + ' 個版本', 'ok'); location.hash = '#/models'; }
      catch (e) { toast(e.message, 'bad'); if (e.code === 'CONFLICT') preview(); }
    }) }, h('span', { class: 'lbl' }, '套用調價（' + p.rows.length + '）'));
    mount(out, h('section', { class: 'card stack' }, h('h3', null, '預覽'),
      p.rows.length ? h('div', { class: 'table-wrap' }, h('table', null, h('thead', null, h('tr', null, ['版本', '現行建議售價', '調整後', '差額'].map((x, i) => h('th', { class: i ? 'num' : null }, x)))),
        h('tbody', null, p.rows.map((r) => h('tr', null, h('td', null, r.label), h('td', { class: 'num' }, nt(r.old_msrp)), h('td', { class: 'num' }, nt(r.new_msrp)), h('td', { class: 'num ' + (r.delta < 0 ? 'neg' : '') }, (r.delta > 0 ? '+' : '') + r.delta.toLocaleString('zh-TW'))))))) : h('div', { class: 'state' }, '沒有會被調整的版本'),
      p.skipped.length ? h('details', null, h('summary', null, '未調整（' + p.skipped.length + '）'), h('ul', null, p.skipped.map((x) => h('li', null, x.label + '：' + x.reason)))) : null, apply));
  }

  mount(el, h('div', { class: 'page-head' }, h('h2', null, '批次調價')),
    h('div', { class: 'notice' }, '只調整公開的「建議售價」，不會改內部價格與優惠規則。請以官方價目表為依據，並填寫來源。'),
    h('section', { class: 'card stack' }, h('h3', null, '1. 選擇車型'),
      h('div', { class: 'chips' }, models.map((m) => h('button', { type: 'button', class: 'chip sm', 'aria-pressed': 'false', onclick: (e) => { const b = e.currentTarget; if (st.picked.has(m.model_id)) { st.picked.delete(m.model_id); b.setAttribute('aria-pressed', 'false'); } else { st.picked.add(m.model_id); b.setAttribute('aria-pressed', 'true'); } st.plan = null; out.replaceChildren(); } }, m.series + (m.name && m.name !== m.series ? ' ' + m.name : '')))),
      h('h3', null, '2. 調整方式'), chips([['PERCENT', '百分比（%）'], ['AMOUNT', '固定金額（元）']], () => st.type, (k) => { st.type = k; }),
      h('div', { class: 'field' }, h('label', { for: 'bp-v', class: 'req' }, '調整數值（可為負數）'), value),
      h('div', { class: 'field' }, h('label', null, '價格進位到'), chips([[1, '1 元'], [100, '百元'], [1000, '千元'], [10000, '萬元']], () => st.round_to, (k) => { st.round_to = k; })),
      h('div', { class: 'field' }, h('label', { for: 'bp-from', class: 'req' }, '生效日'), from),
      h('div', { class: 'field' }, h('label', { for: 'bp-reason', class: 'req' }, '價格依據'), reason),
      h('button', { class: 'btn', type: 'button', onclick: (e) => busy(e.currentTarget, preview) }, h('span', { class: 'lbl' }, '預覽'))), out);
}

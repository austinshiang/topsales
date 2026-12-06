/**
 * 車型比較（§09 進階）：點選 2–4 款版本並排比較，可只看差異；規格由你維護（參考資料，正式以原廠型錄為準）；
 * 可輸出 PDF 型錄（選填客戶：會存入該客戶的文件）。售價為目前有效的建議售價。
 */
import { h, mount, loading, errorState, empty, toast, newKey, busy, icon, downloadBlob, dialog } from '../ui.js';
import { api } from '../api.js';
import { carVisual, catalogList } from '../car-visual.js';
import { formDialog, ntd } from '../finance-ui.js';
import { fkPicker } from '../forms.js';

export const title = '車型比較';
export const perm = ['catalog', 'read'];

const MAX = 4;

function chooser(state, onChange) {
  const list = h('div', { class: 'cp-grid' }), variants = h('div', { class: 'stack' }), picked = h('div', { class: 'chips', 'aria-live': 'polite' });
  const drawPicked = () => mount(picked, state.items.length ? state.items.map((it) => h('span', { class: 'badge tag' }, it.label, h('button', { class: 'tag-x', type: 'button', 'aria-label': '移除 ' + it.label, onclick: () => { state.items = state.items.filter((x) => x.id !== it.id); drawPicked(); drawVariants(); onChange(); } }, '×')))
    : h('span', { class: 'meta' }, '請先點選車型，再點選要比較的版本（最多 ' + MAX + ' 款）'));
  let model = null;
  function drawVariants() {
    if (!model) { mount(variants); return; }
    mount(variants, h('div', { class: 'cp-label' }, model.series + ' 的版本'), h('div', { class: 'chips' }, model.variants.filter((v) => v.active).map((v) => {
      const on = state.items.some((x) => x.id === v.variant_id);
      return h('button', { type: 'button', class: 'chip', 'aria-pressed': String(on), onclick: () => {
        if (on) state.items = state.items.filter((x) => x.id !== v.variant_id);
        else if (state.items.length >= MAX) { toast('最多比較 ' + MAX + ' 款', 'bad'); return; }
        else state.items.push({ id: v.variant_id, label: model.series + ' ' + v.name });
        drawPicked(); drawVariants(); onChange();
      } }, v.name + (v.price && v.price.msrp ? '　' + ntd(v.price.msrp) : ''));
    })));
  }
  (async () => {
    try {
      const all = await catalogList();
      mount(list, all.map((m) => h('button', { type: 'button', class: 'cp-card', onclick: async (e) => {
        list.querySelectorAll('.cp-card').forEach((c) => c.classList.remove('on')); e.currentTarget.classList.add('on');
        try { model = await api('catalog.detail', { model_id: m.model_id }); drawVariants(); } catch (x) { toast(x.message, 'bad'); }
      } }, carVisual({ series: m.series, body_type: m.body_type, thumb: m.cover_thumb, colors: m.colors }, { size: 'sm', caption: false }), h('span', { class: 'cp-name' }, m.series))));
    } catch (e) { mount(list, h('p', { class: 'err' }, e.message)); }
  })();
  drawPicked();
  const root = h('div', { class: 'stack' }, list, variants, picked);
  root.refresh = drawPicked;
  return root;
}

function specEditor(col, reload) {
  const rows = Object.keys(col.spec || {}).map((k) => ({ key: k, value: col.spec[k] }));
  const wrap = h('div', { class: 'stack' }), errBox = h('div', { role: 'alert' });
  const draw = () => mount(wrap, rows.map((r, i) => h('div', { class: 'row' },
    h('input', { type: 'text', maxlength: '30', placeholder: '項目（例：引擎）', value: r.key, 'aria-label': '規格項目', oninput: (e) => { r.key = e.target.value; } }),
    h('input', { type: 'text', maxlength: '100', placeholder: '內容', value: r.value, 'aria-label': '規格內容', oninput: (e) => { r.value = e.target.value; } }),
    h('button', { class: 'btn ghost sm', type: 'button', onclick: () => { rows.splice(i, 1); draw(); } }, '刪除'))),
  h('div', { class: 'chips' }, ['引擎', '馬力', '扭力', '車長', '軸距', '油耗', '主動安全', '音響'].filter((k) => !rows.some((r) => r.key === k)).map((k) => h('button', { type: 'button', class: 'chip sm', onclick: () => { rows.push({ key: k, value: '' }); draw(); } }, '+ ' + k))),
  h('button', { class: 'btn ghost sm', type: 'button', onclick: () => { rows.push({ key: '', value: '' }); draw(); } }, icon('plus'), '自訂項目'));
  draw();
  const save = h('button', { class: 'btn primary', onclick: (e) => busy(e.currentTarget, async () => {
    errBox.replaceChildren();
    try { await api('catalog.setSpec', { variant_id: col.variant_id, items: rows.filter((r) => r.key.trim()), reason: '編輯規格', expected_row_version: col.row_version }, newKey('spec')); toast('已儲存', 'ok'); d.close(); reload(); }
    catch (x) { errBox.appendChild(h('div', { class: 'danger-box' }, x.message)); }
  }) }, '儲存');
  const d = dialog({ title: col.label + ' 規格', drawer: true, body: h('div', { class: 'stack' }, h('p', { class: 'meta' }, '規格是你自己維護的參考資料，正式規格以原廠型錄為準。內容清空的項目不會保留。'), errBox, wrap), actions: [h('button', { class: 'btn ghost', onclick: () => d.close() }, '取消'), save] });
}

function pdfDialog(ids) {
  formDialog({ title: '輸出 PDF 型錄', lead: '可以只下載；若選擇客戶，PDF 也會存進該客戶的文件。', submitText: '產生 PDF',
    fields: [{ name: 'customer_id', label: '存入客戶文件（選填）', type: 'fk', ref: 'customers' }, { name: 'contact', label: '型錄上的聯絡方式（選填）', type: 'text', hint: '例如你的手機或 LINE，會印在 PDF 底部。' }],
    onSubmit: async (v, key) => {
      const body = { variant_ids: ids, idempotency_key: key };
      if (v.customer_id) body.customer_id = v.customer_id; if (v.contact) body.contact = v.contact;
      const r = await api('catalog.comparePdf', body, key);
      downloadBlob(r.filename, r.mime, r.base64, true); toast(v.customer_id ? '已下載，並存入客戶文件' : '已下載', 'ok');
    } });
}

function table(cmp, ctx, state, reload) {
  const rows = state.diffOnly ? cmp.rows.filter((r) => r.different) : cmp.rows;
  const canSpec = ctx.can('rules', 'manage');
  const fmt = (r, v) => (v === null || v === undefined ? '—' : r.key === 'msrp' ? ntd(v) : String(v));
  return h('div', { class: 'cmp-wrap' }, h('table', { class: 'cmp' },
    h('thead', null, h('tr', null, h('th', { scope: 'col' }, ''), cmp.columns.map((c) => h('th', { scope: 'col' }, carVisual({ series: c.series, thumb: c.cover_thumb }, { size: 'sm', caption: false }), h('div', { class: 'title' }, c.label),
      canSpec ? h('button', { class: 'btn ghost sm', onclick: () => specEditor(c, reload) }, '編輯規格') : null)))),
    h('tbody', null, rows.length ? rows.map((r) => h('tr', { class: r.different ? 'differs' : '' }, h('th', { scope: 'row' }, r.label), r.values.map((v) => h('td', { class: r.lowest !== null && v === r.lowest ? 'low' : '' }, fmt(r, v) + (r.lowest !== null && v === r.lowest ? '　最低' : '')))))
      : h('tr', null, h('td', { colspan: String(cmp.columns.length + 1) }, '這幾款沒有差異的項目'))),
    cmp.columns.length > 1 && cmp.price_diff_from_first[1] !== null ? h('tfoot', null, h('tr', null, h('th', { scope: 'row' }, '與第一款價差'), cmp.price_diff_from_first.map((d, i) => h('td', null, i === 0 || d === null ? '—' : (d > 0 ? '+' : d < 0 ? '−' : '') + ntd(Math.abs(d)))))) : null));
}

export async function render(el, ctx) {
  const state = { items: [], diffOnly: false };
  const out = h('div');
  async function run() {
    if (state.items.length < 2) { mount(out, empty('選好至少 2 款版本，就會並排顯示。')); return; }
    mount(out, loading());
    let cmp;
    try { cmp = await api('catalog.compare', { variant_ids: state.items.map((x) => x.id) }); } catch (e) { mount(out, errorState(e, run)); return; }
    mount(out, h('div', { class: 'row' }, h('label', { class: 'row' }, h('input', { type: 'checkbox', checked: state.diffOnly, onchange: (e) => { state.diffOnly = e.target.checked; run(); } }), '只看有差異的項目'),
      h('button', { class: 'btn', onclick: () => pdfDialog(state.items.map((x) => x.id)) }, icon('download'), '輸出 PDF 型錄')),
      table(cmp, ctx, state, run), h('p', { class: 'meta' }, cmp.basis));
  }
  const pick = chooser(state, run);
  mount(el, h('div', { class: 'page-head' }, h('h2', null, '車型比較')), pick, h('div', { style: 'margin-top:16px' }, out));
  const q = ctx.query.get('v');
  if (q) {
    try { const all = await catalogList(); const ids = q.split(',').slice(0, MAX);
      for (const m of all) { const d = await api('catalog.detail', { model_id: m.model_id }); d.variants.forEach((v) => { if (ids.includes(v.variant_id) && !state.items.some((x) => x.id === v.variant_id)) state.items.push({ id: v.variant_id, label: m.series + ' ' + v.name }); }); } } catch (e) { /* 略過 */ }
    pick.refresh();
  }
  run();
}

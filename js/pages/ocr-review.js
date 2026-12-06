/**
 * 核對辨識結果：左邊原圖，右邊逐欄草稿。改過的欄位會標示「與草稿不同」；按「確認套用」才寫入，
 * 伺服器會再次驗證格式與權限，並在稽核紀錄留下「草稿→確認值」。
 */
import { h, mount, loading, errorState, toast, confirmDanger, fmtDateTime, newKey, busy, dialog } from '../ui.js';
import { api } from '../api.js';

export const title = '核對辨識結果';
export const perm = ['documents', 'read'];

const KIND = { VEHICLE_LICENSE: '行照', INSURANCE_POLICY: '保單', RECEIPT: '收據發票', OTHER: '其他' };
const DATE_FIELDS = new Set(['issue_date', 'start_date', 'end_date', 'date']);
const NUM_FIELDS = new Set(['premium', 'total']);
const TARGET = { Vehicles: (id) => '#/view?type=vehicles&id=' + id, Insurance: (id) => '#/view?type=insurance&id=' + id };

function originalPane(doc) {
  const box = h('div', { class: 'ocr-orig' }, h('div', { class: 'state' }, '載入原件…'));
  api('documents.download', { document_id: doc.document_id }, newKey('ocr-dl')).then((r) => {
    const bin = atob(r.base64); const bytes = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const url = URL.createObjectURL(new Blob([bytes], { type: r.mime }));
    if (r.mime.startsWith('image/')) mount(box, h('img', { src: url, alt: '原始文件', class: 'doc-img' }));
    else mount(box, h('div', { class: 'stack' }, h('p', { class: 'meta' }, 'PDF 無法並排顯示，請在新分頁開啟原檔對照。'), h('a', { class: 'btn', href: url, target: '_blank', rel: 'noopener' }, '開啟 PDF')));
  }).catch((e) => mount(box, h('div', { class: 'danger-box' }, '無法載入原件：' + e.message)));
  return box;
}

export async function render(el, ctx) {
  const id = ctx.query.get('id');
  const reload = () => render(el, ctx);
  mount(el, loading());
  let o;
  try { o = await api('ocr.get', { ocr_id: id }); } catch (e) { mount(el, errorState(e, reload)); return; }
  const editable = o.state === 'PENDING_REVIEW';
  const cands = Object.fromEntries((o.candidates || []).map((c) => [c.field, c]));
  const inputs = {};
  const fieldRows = o.allowed.map((f) => {
    const c = cands[f] || { value: null, alternatives: [] };
    const orig = c.value === null || c.value === undefined ? '' : String(c.value);
    const start = o.state === 'APPLIED' && o.confirmed ? (o.confirmed[f] ?? '') : orig;
    const input = inputs[f] = h('input', { id: 'f-' + f, type: DATE_FIELDS.has(f) ? 'date' : NUM_FIELDS.has(f) ? 'number' : 'text', inputmode: NUM_FIELDS.has(f) ? 'numeric' : null, value: start, disabled: editable ? null : true, autocomplete: 'off' });
    const note = h('div', { class: 'hint' });
    const mark = () => {
      const changed = editable && input.value.trim() !== orig;
      note.textContent = !orig && !input.value.trim() ? '沒有辨識到，可自行填寫或留空' : changed ? (orig ? '已修改（草稿：' + orig + '）' : '手動填寫') : orig ? '與草稿相同' : '';
      input.closest('.ocr-field') && input.closest('.ocr-field').classList.toggle('changed', !!changed);
    };
    input.addEventListener('input', mark);
    const alts = editable && c.alternatives && c.alternatives.length ? h('div', { class: 'chips', 'aria-label': '其他辨識到的值' }, c.alternatives.map((a) => h('button', { type: 'button', class: 'chip sm', onclick: () => { input.value = String(a); mark(); } }, String(a)))) : null;
    const wrap = h('div', { class: 'field ocr-field' }, h('label', { for: 'f-' + f }, (o.labels && o.labels[f]) || f), input, alts, note);
    setTimeout(mark, 0);
    return wrap;
  });

  const collect = () => {
    const out = {};
    o.allowed.forEach((f) => { const v = inputs[f].value.trim(); if (v !== '') out[f] = NUM_FIELDS.has(f) ? Number(v) : v; });
    return out;
  };
  const apply = h('button', { class: 'btn primary', onclick: () => busy(apply, async () => {
    const fields = collect();
    if (!Object.keys(fields).length) { toast('至少要填一個欄位', 'bad'); return; }
    const summary = Object.entries(fields).map(([k, v]) => ((o.labels || {})[k] || k) + '：' + v).join('；');
    const c = await confirmDanger({ title: '確認套用', impact: o.apply_hint + '。\n' + summary, confirmText: '確認套用', danger: false });
    if (!c.ok) return;
    const key = newKey('ocr-apply');
    const run = async (extra) => api('ocr.apply', Object.assign({ ocr_id: o.ocr_id, fields, expected_row_version: o.row_version }, extra || {}), key);
    try {
      let r;
      try { r = await run(); }
      catch (e) {
        if (e.code === 'CONFLICT' && e.details && e.details.duplicate) {
          const d = await confirmDanger({ title: '可能重複', impact: (e.details.matches || []).map((m) => m.label + '（' + m.reason + '）').join('；'), confirmText: '仍要套用', danger: true });
          if (!d.ok) return;
          r = await run({ confirm_duplicate: true });
        } else throw e;
      }
      toast('已套用', 'ok'); reload();
    } catch (e) { toast(e.message, 'bad'); }
  }) }, h('span', { class: 'lbl' }, '確認套用'));
  const reject = h('button', { class: 'btn ghost', onclick: async () => {
    const c = await confirmDanger({ title: '退回這筆辨識結果', impact: '退回後會清除辨識原文，原圖與文件不受影響。', confirmText: '退回', danger: false });
    if (!c.ok) return;
    try { await api('ocr.reject', { ocr_id: o.ocr_id, expected_row_version: o.row_version }, newKey('ocr-rej')); toast('已退回', 'ok'); location.hash = '#/ocr'; } catch (e) { toast(e.message, 'bad'); }
  } }, '退回');

  const done = o.state === 'APPLIED';
  mount(el,
    h('div', { class: 'page-head' }, h('h2', null, '核對：' + (KIND[o.doc_kind] || o.doc_kind)), h('a', { class: 'btn ghost', href: '#/ocr' }, '回清單')),
    editable ? h('div', { class: 'notice' }, '請對照左邊原圖逐欄核對。', o.apply_hint) : h('div', { class: 'notice ' + (done ? 'ok' : '') }, done ? '已於 ' + fmtDateTime(o.reviewed_at) + ' 套用。' : '這筆已處理（' + o.state + '）。', done && TARGET[o.apply_type] ? h('a', { href: TARGET[o.apply_type](o.apply_id), style: 'margin-left:8px' }, '前往套用的資料') : null),
    h('div', { class: 'ocr-grid' },
      originalPane(o.document),
      h('div', { class: 'stack' }, h('div', { class: 'card stack' }, fieldRows),
        editable ? h('div', { class: 'row' }, apply, reject) : null,
        o.raw_text ? h('details', { class: 'card' }, h('summary', null, '辨識出的原文'), h('pre', { class: 'ocr-raw' }, o.raw_text)) : null)));
}

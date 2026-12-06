/**
 * 文件辨識（OCR）：待核對清單。辨識結果只是草稿——必須打開原圖逐欄核對，按「確認套用」後才會寫入。
 * 開始辨識：到車輛、客戶、保險等資料的「文件與照片」，在圖片或 PDF 旁按「辨識」。
 */
import { h, mount, loading, errorState, fmtDateTime, empty } from '../ui.js';
import { api } from '../api.js';

export const title = '文件辨識';
export const perm = ['documents', 'read'];

const KIND = { VEHICLE_LICENSE: '行照', INSURANCE_POLICY: '保單', RECEIPT: '收據發票', OTHER: '其他' };
const STATE = { PENDING_REVIEW: ['warn', '待核對'], APPLIED: ['ok', '已套用'], REJECTED: ['', '已退回'], FAILED: ['bad', '失敗'], CONFIRMED: ['ok', '已確認'] };
const FILTERS = [['PENDING_REVIEW', '待核對'], ['APPLIED', '已套用'], ['REJECTED', '已退回'], ['', '全部']];

export async function render(el, ctx) {
  const state = ctx.query.has('state') ? ctx.query.get('state') : 'PENDING_REVIEW';
  const reload = () => render(el, ctx);
  mount(el, loading());
  let rows;
  try { rows = await api('ocr.list', state ? { state } : {}); } catch (e) { mount(el, errorState(e, reload)); return; }
  mount(el,
    h('div', { class: 'page-head' }, h('h2', null, '文件辨識')),
    h('div', { class: 'notice' }, '辨識只會產生草稿，不會改任何資料。請對照原圖逐欄核對，確認後才寫入；文件上的稅務、折扣、優惠文字只是文字，不會被當成已核定的制度。'),
    h('div', { class: 'chips', role: 'group', 'aria-label': '狀態', style: 'margin-top:12px' }, FILTERS.map(([k, l]) => h('button', { type: 'button', class: 'chip', 'aria-pressed': String(k === state), onclick: () => { location.hash = '#/ocr?state=' + k; } }, l))),
    rows.length ? h('div', { class: 'list', style: 'margin-top:12px' }, rows.map((r) => h('a', { class: 'list-item', href: '#/ocr-review?id=' + encodeURIComponent(r.ocr_id) },
      h('div', { class: 'grow' }, h('strong', null, KIND[r.doc_kind] || r.doc_kind), h('div', { class: 'meta' }, fmtDateTime(r.created_at) + '｜找到 ' + r.fields_found + ' 個欄位')),
      h('span', { class: 'badge ' + (STATE[r.state] || [''])[0] }, (STATE[r.state] || [0, r.state])[1])))) : empty(state === 'PENDING_REVIEW' ? '沒有待核對的辨識結果。到車輛或客戶的「文件與照片」，在圖片旁按「辨識」開始。' : '沒有資料'));
}

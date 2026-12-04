/**
 * 未實作模組說明頁：明確告知狀態與預定階段，不顯示模擬畫面或假資料（開發要求 10）。
 */
import { h, mount, badgeForState } from '../ui.js';

export function title(q) { return '模組：' + (q.get('id') || ''); }

export async function render(el, { state, query }) {
  const id = query.get('id');
  const m = (state.modules || []).find((x) => x.id === id);
  if (!m) { mount(el, h('div', { class: 'state' }, '找不到此模組')); return; }
  mount(el,
    h('div', { class: 'page-head' }, h('h2', null, m.name), badgeForState(m.status)),
    h('div', { class: 'card stack' },
      h('p', null, `規格章節：§${m.chapter}`),
      h('p', null, `預定交付：${m.release}`),
      m.note ? h('p', { class: 'meta' }, m.note) : null,
      h('div', { class: 'notice warn' }, m.status === 'SCHEMA_ONLY'
        ? '資料表結構已建立（可接受 migration 與備份），但業務功能與畫面尚未實作。此頁不提供任何操作，以免誤認為已完成。'
        : '此功能尚未實作。此頁不提供任何操作，以免誤認為已完成。')));
}

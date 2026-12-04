import { h, mount, loading, errorState, toast, fmtDateTime, empty, newKey } from '../ui.js';
import { api } from '../api.js';

export const title = '通知';

export async function render(el, ctx) {
  const reload = () => render(el, ctx);
  mount(el, loading());
  let list;
  try { list = await api('notifications.list', { include_done: false }); } catch (e) { mount(el, errorState(e, reload)); return; }
  const act = async (n, delivery) => {
    try { await api('notifications.update', { notification_id: n.notification_id, delivery, expected_row_version: n.row_version }, newKey('ntf')); reload(); } catch (e) { toast(e.message, 'bad'); }
  };
  mount(el, h('div', { class: 'page-head' }, h('h2', null, '通知中心')),
    h('div', { class: 'list' }, list.length ? list.map((n) => h('div', { class: 'list-item' },
      h('div', { class: 'grow' }, h('div', { class: 'title' }, n.severity === 'HIGH' ? h('span', { class: 'badge bad' }, '重要') : null, ' ', n.title),
        n.body ? h('div', null, n.body) : null, h('div', { class: 'meta' }, fmtDateTime(n.due_at)), n.link ? h('a', { href: n.link }, '前往') : null),
      h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => act(n, 'READ') }, '已讀'), h('button', { class: 'btn ghost', onclick: () => act(n, 'DISMISSED') }, '忽略')))) : empty('沒有未處理通知')),
    h('p', { class: 'meta' }, 'Stage 1 提供站內通知；LINE 推播、每日摘要、勿擾時段於 Stage 6 實作。'));
}

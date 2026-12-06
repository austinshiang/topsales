/**
 * 收付款紀錄（§21）：列出實際收到與付出的款項，顯示核銷到哪些應收應付、還有多少沒核銷，
 * 並可直接為每一筆附上收據、轉帳截圖等憑證（下載會留紀錄）。
 * 這裡只看與補憑證；登記收款／付款仍在代墊與訂金、費用、廠商月結等原本的流程裡，避免同一筆款項被登記兩次。
 */
import { h, mount, loading, empty, errorState, dialog, icon } from '../ui.js';
import { api } from '../api.js';
import { ntd } from '../finance-ui.js';
import { docsSection } from './view.js';

export const title = '收付款紀錄';
export const perm = ['finance', 'read'];

export async function render(el, ctx) {
  const f = { direction: '', period: new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 7), unallocated_only: false };
  const out = h('div', { class: 'stack' });
  const chip = (key, val, label) => h('button', { type: 'button', class: 'chip sm', 'aria-pressed': String(f[key] === val), onclick: () => { f[key] = val; draw(); load(); } }, label);
  const filters = h('div', { class: 'stack' });
  function draw() {
    const month = h('input', { type: 'month', id: 'pay-month', value: f.period, 'aria-label': '月份', onchange: (e) => { f.period = e.target.value; load(); } });
    mount(filters, h('div', { class: 'row' }, h('div', { class: 'chips', role: 'group', 'aria-label': '方向' }, chip('direction', '', '全部'), chip('direction', 'IN', '收款'), chip('direction', 'OUT', '付款')),
      month, h('button', { type: 'button', class: 'chip sm', 'aria-pressed': String(f.period === ''), onclick: () => { f.period = ''; draw(); load(); } }, '不限月份'),
      h('button', { type: 'button', class: 'chip sm', 'aria-pressed': String(f.unallocated_only), onclick: () => { f.unallocated_only = !f.unallocated_only; draw(); load(); } }, '只看有未核銷')));
  }
  function openReceipts(p) {
    dialog({ title: (p.direction === 'IN' ? '收款 ' : '付款 ') + ntd(p.amount) + '　' + p.paid_on, body: h('div', { class: 'stack' },
      h('p', { class: 'meta' }, [p.party, p.method, p.reference].filter(Boolean).join('　') || '—'), docsSection('Payments', p.payment_id, ctx.can('finance', 'post'), false, '付款 ' + p.paid_on)), onClose: load });
  }
  async function load() {
    mount(out, loading());
    try {
      const r = await api('payments.list', { direction: f.direction || undefined, period: f.period || undefined, unallocated_only: f.unallocated_only || undefined });
      mount(out,
        h('div', { class: 'grid cols-2-sm cols-3' },
          h('div', { class: 'tile' }, h('div', { class: 'tile-v' }, ntd(r.totals.in)), h('div', { class: 'tile-k' }, '收款合計')),
          h('div', { class: 'tile' }, h('div', { class: 'tile-v' }, ntd(r.totals.out)), h('div', { class: 'tile-k' }, '付款合計')),
          h('div', { class: 'tile' }, h('div', { class: 'tile-v' }, String(r.totals.without_receipt) + ' 筆'), h('div', { class: 'tile-k' }, '尚未附收據或憑證'))),
        r.items.length ? h('div', { class: 'list' }, r.items.map((p) => h('button', { type: 'button', class: 'list-item entity-row', style: 'width:100%;text-align:left;font:inherit;cursor:pointer;background:none', onclick: () => openReceipts(p) },
          h('div', { class: 'grow' }, h('div', { class: 'title' }, (p.direction === 'IN' ? '收　' : '付　') + ntd(p.amount) + (p.party ? '　' + p.party : '')),
            h('div', { class: 'meta' }, [p.paid_on, p.method, p.reference, p.allocations.length ? '已核銷 ' + p.allocations.map((a) => (a.category || '款項') + ' ' + ntd(a.applied)).join('、') : null].filter(Boolean).join('　'))),
          p.unallocated > 0 ? h('span', { class: 'badge warn' }, '未核銷 ' + ntd(p.unallocated)) : null,
          h('span', { class: 'badge ' + (p.documents ? 'ok' : '') }, p.documents ? icon('file') : '無憑證', p.documents ? ' ' + p.documents : '')))) : empty('這個條件下沒有收付款紀錄'),
        r.truncated ? h('p', { class: 'meta' }, '只顯示最近 300 筆，請縮小月份範圍。') : null);
    } catch (e) { mount(out, errorState(e, load)); }
  }
  mount(el, h('div', { class: 'page-head' }, h('h2', null, '收付款紀錄')), filters, out);
  draw(); load();
}

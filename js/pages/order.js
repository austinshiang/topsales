/**
 * 單一訂單：車輛主圖、進度條（簽約→配車→領牌→交車）、下一步按鈕、快照、優惠、贈品、獎金分攤、取消。
 */
import { h, mount, loading, errorState, toast, dialog, newKey, busy, confirmDanger, fmtDateTime } from '../ui.js';
import { api } from '../api.js';
import { carVisual } from '../car-visual.js';
import { dateAfter, wan } from '../forms.js';
import { STATE } from './orders.js';
import { openIssueForm, STATE as GSTATE } from './gifts.js';
import { deliveryBoard } from './delivery.js';

export function title() { return '訂單'; }
const ntd = (v) => (v === null || v === undefined ? '未設定' : (v < 0 ? '−' : '') + 'NT$ ' + Math.abs(Math.round(v)).toLocaleString('zh-TW'));
const FLOW = ['SIGNED', 'ALLOCATED', 'REGISTERED', 'DELIVERED'];
const NEXT = { SIGNED: 'ALLOCATED', ALLOCATED: 'REGISTERED', REGISTERED: 'DELIVERED' };

function stepDialog(o, to, reload) {
  const fields = [];
  const date = h('input', { id: 'os-date', type: 'date', value: dateAfter(0) });
  const vin = h('input', { id: 'os-vin', maxlength: '17', placeholder: '可之後再補', autocapitalize: 'characters' });
  const plate = h('input', { id: 'os-plate', maxlength: '12', placeholder: '例如 BZZ-1234', autocapitalize: 'characters' });
  const arrival = h('input', { id: 'os-arr', type: 'date', value: o.expected_arrival || '' });
  const reason = h('input', { id: 'os-reason', maxlength: '300', placeholder: '只有必要交車項目未完成時需要' });
  if (to === 'ALLOCATED') fields.push(h('div', { class: 'field' }, h('label', { for: 'os-vin' }, '車身號碼 VIN'), vin), h('div', { class: 'field' }, h('label', { for: 'os-arr' }, '預計到車日'), arrival));
  if (to === 'REGISTERED') fields.push(h('div', { class: 'field' }, h('label', { for: 'os-date', class: 'req' }, '領牌日'), date), h('div', { class: 'field' }, h('label', { for: 'os-plate' }, '車牌'), plate), h('div', { class: 'field' }, h('label', { for: 'os-vin' }, '車身號碼 VIN'), vin));
  if (to === 'DELIVERED') fields.push(h('div', { class: 'field' }, h('label', { for: 'os-date', class: 'req' }, '交車日'), date), h('div', { class: 'field' }, h('label', { for: 'os-reason' }, '例外交車原因（限有核准權限者，會一併核准未完成的必要項目）'), reason));
  const err = h('div', { class: 'err', role: 'alert' });
  const key = newKey('ostep');
  const btn = h('button', { class: 'btn primary', onclick: () => busy(btn, async () => {
    err.textContent = '';
    const p = { order_id: o.order_id, state: to, expected_row_version: o.row_version };
    if (to !== 'ALLOCATED') p.date = date.value;
    if (vin.value.trim()) p.vin = vin.value.trim();
    if (plate.value.trim()) p.plate = plate.value.trim();
    if (to === 'ALLOCATED' && arrival.value) p.expected_arrival = arrival.value;
    if (reason.value.trim()) p.exception_reason = reason.value.trim();
    try { await api('orders.advance', p, key); toast('已更新為「' + STATE[to][0] + '」', 'ok'); d.close(); reload(); } catch (e) { err.textContent = e.message; }
  }) }, h('span', { class: 'lbl' }, '標記為' + STATE[to][0]));
  const d = dialog({ title: STATE[to][0], body: h('div', { class: 'stack' }, fields, to === 'REGISTERED' ? h('p', { class: 'meta' }, '車牌、VIN 與領牌日會同步到車輛檔案') : null, err),
    actions: [h('button', { class: 'btn ghost', onclick: () => d.close() }, '取消'), btn] });
}

export async function render(el, ctx) {
  const id = ctx.query.get('id');
  const reload = () => render(el, ctx);
  mount(el, loading());
  let o;
  try { o = await api('orders.get', { order_id: id }); } catch (e) { mount(el, errorState(e, reload)); return; }
  const canWrite = ctx.can('customers', 'write');
  const idx = FLOW.indexOf(o.state);
  const progress = h('ol', { class: 'order-flow' + (o.state === 'CANCELLED' ? ' cancelled' : '') }, FLOW.map((s, i) => {
    const date = { SIGNED: o.signed_on, REGISTERED: o.registered_on, DELIVERED: o.delivered_on, ALLOCATED: o.expected_arrival ? '預計 ' + o.expected_arrival : null }[s];
    return h('li', { class: o.state !== 'CANCELLED' && i <= idx ? 'done' : '' }, h('span', { class: 'of-dot' }), h('span', { class: 'of-label' }, STATE[s][0]), date ? h('span', { class: 'meta' }, date.replace(/-/g, '/')) : null);
  }));
  const snap = o.calc_snapshot && o.calc_snapshot.result;
  mount(el,
    h('a', { class: 'back', href: '#/orders' }, '← 新車訂單'),
    h('header', { class: 'entity-hero with-car' },
      h('a', { class: 'hero-car', href: '#/view?type=vehicles&id=' + encodeURIComponent(o.vehicle_id || '') }, carVisual(o._visual, { size: 'lg' }),
        h('div', { class: 'hero-carline' }, [o.color, o._labels.variant_id].filter(Boolean).join(' '))),
      h('div', { class: 'row' }, h('h2', { class: 'spacer' }, h('a', { href: '#/view?type=customers&id=' + encodeURIComponent(o.customer_id), style: 'color:inherit;text-decoration:none' }, o._labels.customer_id)), h('span', { class: 'badge ' + STATE[o.state][1] }, STATE[o.state][0])),
      h('p', { class: 'meta' }, o.display_no + '　成交 ' + ntd(o.deal_price) + '（' + wan(o.deal_price) + '）' + (o.deposit ? '　訂金 ' + ntd(o.deposit) : '')),
      canWrite && NEXT[o.state] ? h('div', { class: 'row' },
        h('button', { class: 'btn primary', onclick: () => stepDialog(o, NEXT[o.state], reload) }, '下一步：' + STATE[NEXT[o.state]][0]),
        o.state === 'SIGNED' ? h('button', { class: 'btn', onclick: () => stepDialog(o, 'REGISTERED', reload) }, '直接領牌') : null,
        ctx.can('gifts', 'issue') ? h('button', { class: 'btn', onclick: () => openIssueForm({ customer_id: o.customer_id, customer_label: o._labels.customer_id, order_id: o.order_id }, () => reload()) }, '領用贈品') : null,
        h('button', { class: 'btn danger', onclick: async () => {
          const c = await confirmDanger({ title: '取消訂單', impact: '會釋放優惠配額、取消尚未出庫的贈品預留；已出庫贈品、訂金退款與已確認的台數獎金會列出待辦。訂單保留為「已取消」，不會刪除。', confirmText: '取消訂單', requireReason: true });
          if (!c.ok) return;
          try {
            const r = await api('orders.cancel', { order_id: o.order_id, reason: c.reason, expected_row_version: o.row_version }, newKey('ocancel'));
            dialog({ title: '訂單已取消', body: h('div', { class: 'stack' }, (r.cancel_notes || []).map((x) => h('div', null, '✓ ' + x)), (r.manual_followups || []).length ? h('div', { class: 'notice warn' }, h('strong', null, '請接著處理'), h('ul', null, r.manual_followups.map((x) => h('li', null, x)))) : null), actions: [] , onClose: reload });
          } catch (e) { toast(e.message, 'bad'); }
        } }, '取消訂單')) : null),
    progress,
    o.state === 'CANCELLED' ? h('div', { class: 'notice warn' }, '取消原因：' + (o.cancel_reason || '')) : null,
    o.source_quote_version_id ? h('p', { class: 'meta' }, '來源報價：', h('a', { href: '#/quote?id=' + encodeURIComponent(o.source_quote_version_id) }, '查看報價')) : null,
    h('dl', { class: 'facts' },
      [['簽約日', o.signed_on], ['預計到車', o.expected_arrival], ['領牌日', o.registered_on], ['交車日', o.delivered_on], ['公司認列日', o.recognition_date]]
        .filter(([, v]) => v).map(([k, v]) => [h('dt', null, k), h('dd', null, v.replace(/-/g, '/'))])),
    canWrite && o.state !== 'CANCELLED' ? h('details', { class: 'card' }, h('summary', null, '設定公司認列日（台數獎金以「公司確認」認列時使用）'), (() => {
      const d = h('input', { type: 'date', value: o.recognition_date || '', 'aria-label': '公司認列日' });
      const b = h('button', { class: 'btn', onclick: () => busy(b, async () => { try { await api('orders.setRecognition', { order_id: o.order_id, recognition_date: d.value, expected_row_version: o.row_version }, newKey('orec')); toast('已設定', 'ok'); reload(); } catch (e) { toast(e.message, 'bad'); } }) }, h('span', { class: 'lbl' }, '儲存'));
      return h('div', { class: 'row', style: 'margin-top:10px' }, d, b);
    })()) : null,
    o.state !== 'CANCELLED' ? deliveryBoard(o, ctx, null) : null,
    snap ? h('section', null, h('h3', null, '簽約當下試算快照'), h('div', { class: 'dr-list' },
      [['單車淨利', snap.profit], ['損益兩平價', snap.breakeven_price], ['公司核准底價', snap.minimum_price], ['你負擔（＋）／分得（−）', snap.signed_settlement]]
        .map(([k, v]) => h('div', { class: 'dr-row' }, h('span', { class: 'grow' }, k), h('strong', { class: v === null ? 'unset' : (k === '單車淨利' ? (v >= 0 ? 'profit' : 'loss') : '') }, ntd(v))))),
      h('p', { class: 'meta' }, '保存於 ' + fmtDateTime(o.calc_snapshot.at) + '，之後的價格或規則調整不會改變這份快照。')) : null,
    h('section', null, h('h3', null, '優惠'), o.promotions.length ? h('div', { class: 'list' }, o.promotions.map((p) => h('div', { class: 'list-item' },
      h('div', { class: 'grow' }, h('div', { class: 'title' }, p.name + ' v' + p.version), h('div', { class: 'meta' }, (p.snapshot && p.snapshot.reasons || []).join('；'))),
      h('strong', null, ntd(p.amount)), h('span', { class: 'badge' }, { RESERVED: '已預留', CONSUMED: '已核銷', RELEASED: '已釋放', EXPIRED: '過期' }[p.usage] || p.state)))) : h('p', { class: 'meta' }, '未套用優惠')),
    h('section', null, h('h3', null, '贈品'), o.gifts.length ? h('div', { class: 'list' }, o.gifts.map((g) => h('a', { class: 'list-item entity-row', href: '#/gift?id=' + encodeURIComponent(g.gift_issue_id) },
      h('div', { class: 'grow' }, h('div', { class: 'title' }, g.purpose), h('div', { class: 'meta' }, g.display_no)), h('span', { class: 'badge ' + GSTATE[g.state][1] }, GSTATE[g.state][0])))) : h('p', { class: 'meta' }, '尚無')),
    o.bonus.length ? h('section', null, h('h3', null, '台數獎金分攤'), h('div', { class: 'list' }, o.bonus.map((b) => h('div', { class: 'list-item' }, h('span', { class: 'grow' }, b.rule + '　' + b.period), h('strong', null, ntd(b.amount)))))) : null);
}

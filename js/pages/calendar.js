/**
 * 智慧月曆（規格 §18）：月／週／日／待辦清單。
 * 事件由客戶、車輛、保險、報價、採購、應收應付、優惠等資料即時彙整（天數皆為可設定參數）；手動行程可新增、修改、延後、完成、取消、重複。
 * 手機：月視圖日期格只顯示色點，下方列出選取日的事件；電腦：日期格內顯示事件、右側為選取日側欄。
 * 分類以「顏色＋文字」呈現，不單靠顏色。
 */
import { h, mount, loading, errorState, icon, toast, dialog, newKey } from '../ui.js';
import { api } from '../api.js';
import { openForm, dateAfter } from '../forms.js';

export const title = '月曆';
const WD = ['日', '一', '二', '三', '四', '五', '六'];

// kind → [顯示文字, 分類]
const KIND = {
  BIRTHDAY: ['生日', 'care'], BIRTHDAY_REMIND: ['生日預告', 'care'], ANNIVERSARY: ['交車週年', 'care'], POST_DELIVERY: ['購車後關懷', 'care'], CARE: ['關懷', 'care'], FESTIVAL: ['節日', 'care'],
  TEST_DRIVE: ['試乘', 'sales'], FOLLOW_UP: ['追蹤', 'sales'], LEAD: ['商機', 'sales'], COMMITMENT: ['承諾', 'sales'], QUOTE_EXPIRY: ['報價到期', 'sales'], QUOTE_EXPIRY_REMIND: ['報價預告', 'sales'],
  INSURANCE: ['保險到期', 'cover'], INSURANCE_REMIND: ['續保提醒', 'cover'], WARRANTY: ['保固到期', 'cover'], WARRANTY_REMIND: ['保固預警', 'cover'], VEHICLE_WARRANTY: ['新車保固', 'cover'], VEHICLE_WARRANTY_REMIND: ['保固預警', 'cover'],
  LOAN_END: ['貸款到期', 'cover'], LOAN_END_REMIND: ['貸款預告', 'cover'],
  PO_ARRIVAL: ['採購到貨', 'money'], RESTOCK: ['補貨', 'money'], PAYABLE_DUE: ['應付到期', 'money'], RECEIVABLE_DUE: ['應收到期', 'money'], PROMO_END: ['優惠結束', 'money'], PROMO_END_REMIND: ['優惠預告', 'money'],
  SERVICE: ['售後', 'work'], EVENT: ['行程', 'work']
};
const CAT = { care: '關懷', sales: '銷售', cover: '保險保固', money: '採購財務', work: '行程售後' };

function link(it) {
  switch (it.source_type) {
    case 'quotes': return '#/quote?id=' + encodeURIComponent(it.source_id);
    case 'purchases': return '#/purchase?id=' + encodeURIComponent(it.source_id);
    case 'promotions': return '#/promotions';
    case 'products': return '#/inventory';
    case 'obligations': return '#/cashflow';
    case 'festival': return null;
    default: return '#/view?type=' + it.source_type + '&id=' + encodeURIComponent(it.source_id);
  }
}
const cat = (it) => (KIND[it.kind] || ['', 'work'])[1];
const label = (it) => (KIND[it.kind] || [it.kind])[0];

const pad = (n) => String(n).padStart(2, '0');
const dstr = (y, m, d) => y + '-' + pad(m) + '-' + pad(d);
const parse = (s) => new Date(s + 'T00:00:00Z');
const addD = (s, n) => new Date(parse(s).getTime() + n * 86400000).toISOString().slice(0, 10);
const startOfWeek = (s) => addD(s, -parse(s).getUTCDay());
const monthStart = (s) => s.slice(0, 7) + '-01';
const addMonth = (s, n) => { const d = parse(monthStart(s)); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 10); };

function rangeFor(view, anchor, listDays) {
  if (view === 'month') { const f = startOfWeek(monthStart(anchor)); return { from: f, to: addD(f, 41) }; }
  if (view === 'week') { const f = startOfWeek(anchor); return { from: f, to: addD(f, 6) }; }
  if (view === 'day') return { from: anchor, to: anchor };
  return { from: dateAfter(0), to: dateAfter(listDays) };
}

async function eventAction(it, kind, reload) {
  try {
    const row = await api('entity.get', { type: 'events', id: it.source_id });
    if (kind === 'edit') { openForm('events', { row, onSaved: reload }); return; }
    const patch = kind === 'done' ? { state: 'DONE' } : kind === 'cancel' ? { state: 'CANCELLED' }
      : { date: addD(row.date, kind === 'snooze1' ? 1 : 7), state: 'SNOOZED' };
    await api('entity.update', { type: 'events', id: it.source_id, data: patch, expected_row_version: row.row_version }, newKey('evt'));
    toast(kind === 'done' ? '已完成' : kind === 'cancel' ? '已取消' : '已延後', 'ok');
    reload();
  } catch (e) { toast(e.message, 'bad'); }
}

function itemRow(it, canWrite, reload) {
  const href = link(it);
  const main = h(href ? 'a' : 'div', { class: 'list-item entity-row agenda-item cat-' + cat(it) + (it.done ? ' is-done' : ''), href: href || null },
    h('span', { class: 'badge cat-badge' }, label(it)),
    h('div', { class: 'grow' }, h('div', { class: 'title' }, (it.time ? it.time + '　' : '') + it.title), it.note ? h('div', { class: 'meta' }, it.note) : null,
      it.recurring ? h('div', { class: 'meta' }, '重複行程') : null));
  if (it.source_type !== 'events' || !canWrite) return main;
  return h('div', { class: 'agenda-row' }, main, h('button', { class: 'btn ghost sm', type: 'button', 'aria-label': '處理行程：' + it.title, onclick: () => {
    const d = dialog({ title: '處理行程', body: h('div', { class: 'stack' }, h('p', null, it.date + '　' + it.title),
      h('div', { class: 'chips' }, [['done', '完成'], ['snooze1', '延後 1 天'], ['snooze7', '延後 1 週'], ['edit', '修改／設定重複'], ['cancel', '取消行程']].map(([k, t]) =>
        h('button', { class: 'chip', type: 'button', onclick: () => { d.close(); eventAction(it, k, reload); } }, t)))),
      actions: [] });
  } }, '處理'));
}

const section = (heading, rows, cls) => h('section', { class: 'day' }, h('h3', { class: cls || null }, heading), h('div', { class: 'list' }, rows));
const dayTitle = (d, today) => d.slice(5).replace('-', '/') + '（' + WD[parse(d).getUTCDay()] + '）' + (d === today ? ' 今天' : '');

export async function render(el, ctx) {
  const today = dateAfter(0);
  let view = ctx.query.get('v') || 'month';
  let anchor = ctx.query.get('d') || today;
  let sel = anchor;
  let listDays = 31;
  const canWrite = ctx.can('customers', 'write');
  const box = h('div');
  const bar = h('div', { class: 'lobby-tools cal-bar' });

  async function load() {
    mount(box, loading());
    const { from, to } = rangeFor(view, anchor, listDays);
    let r;
    try { r = await api('calendar.agenda', { from, to }); } catch (e) { mount(box, errorState(e, load)); return; }
    const byDay = {};
    r.items.forEach((it) => { (byDay[it.date] = byDay[it.date] || []).push(it); });
    const rows = (list) => list.map((it) => itemRow(it, canWrite, load));
    const overdue = r.overdue.length && from <= today ? section('已逾期（' + r.overdue.length + '）', rows(r.overdue), 'overdue') : null;
    const legend = h('div', { class: 'cal-legend', 'aria-label': '分類說明' }, Object.keys(CAT).map((k) => h('span', { class: 'cal-key cat-' + k }, h('i', { class: 'dot' }), CAT[k])));
    const dayDetail = (d) => section(dayTitle(d, today), byDay[d] ? rows(byDay[d]) : [h('div', { class: 'state' }, '這天沒有行程')]);

    if (view === 'list') {
      const days = Object.keys(byDay).sort();
      mount(box, overdue, days.length ? days.map((d) => dayDetail(d)) : h('div', { class: 'state' }, '這段期間沒有行程'));
      return;
    }
    if (view === 'day') { mount(box, overdue, dayDetail(anchor)); return; }
    const first = view === 'month' ? from : startOfWeek(anchor);
    const n = view === 'month' ? 42 : 7;
    const curMonth = anchor.slice(0, 7);
    const cells = [];
    for (let i = 0; i < n; i++) {
      const d = addD(first, i), list = byDay[d] || [];
      const cell = h('button', { type: 'button', class: 'cal-cell' + (d === today ? ' is-today' : '') + (d === sel ? ' is-sel' : '') + (view === 'month' && d.slice(0, 7) !== curMonth ? ' is-out' : ''),
        'aria-label': dayTitle(d, today) + '，' + list.length + ' 件', 'aria-pressed': String(d === sel),
        onclick: () => { sel = d; paintSel(); } },
        h('span', { class: 'cal-num' }, String(Number(d.slice(8)))),
        h('span', { class: 'cal-dots' }, list.slice(0, 4).map((it) => h('i', { class: 'dot cat-' + cat(it) }))),
        h('span', { class: 'cal-chips' }, list.slice(0, view === 'week' ? 8 : 3).map((it) => h('span', { class: 'cal-chip cat-' + cat(it) }, it.title)), list.length > (view === 'week' ? 8 : 3) ? h('span', { class: 'cal-more' }, '還有 ' + (list.length - (view === 'week' ? 8 : 3)) + ' 件') : null));
      cells.push(cell);
    }
    const side = h('aside', { class: 'cal-side' });
    const paintSel = () => {
      cells.forEach((c, i) => { const on = addD(first, i) === sel; c.classList.toggle('is-sel', on); c.setAttribute('aria-pressed', String(on)); });
      mount(side, dayDetail(sel));
    };
    mount(box, overdue, legend, h('div', { class: 'cal-layout ' + view },
      h('div', { class: 'cal-grid-wrap' }, h('div', { class: 'cal-head', role: 'row' }, WD.map((w) => h('span', null, w))), h('div', { class: 'cal-grid' }, cells)), side));
    paintSel();
  }

  function titleText() {
    if (view === 'month') return anchor.slice(0, 4) + ' 年 ' + Number(anchor.slice(5, 7)) + ' 月';
    if (view === 'week') { const s = startOfWeek(anchor); return s.slice(5).replace('-', '/') + ' – ' + addD(s, 6).slice(5).replace('-', '/'); }
    if (view === 'day') return dayTitle(anchor, today);
    return '接下來 ' + listDays + ' 天';
  }
  function step(dir) {
    if (view === 'month') anchor = addMonth(anchor, dir); else if (view === 'week') anchor = addD(anchor, 7 * dir); else if (view === 'day') anchor = addD(anchor, dir);
    sel = anchor; paintBar(); load();
  }
  function paintBar() {
    mount(bar,
      h('div', { class: 'chips' }, [['month', '月'], ['week', '週'], ['day', '日'], ['list', '待辦清單']].map(([v, t]) =>
        h('button', { type: 'button', class: 'chip sm', 'aria-pressed': String(v === view), onclick: () => { view = v; if (v !== 'list') { anchor = sel || anchor; } paintBar(); load(); } }, t))),
      view === 'list'
        ? h('div', { class: 'chips' }, [[7, '一週'], [14, '兩週'], [31, '一個月'], [92, '三個月']].map(([v, t]) => h('button', { type: 'button', class: 'chip sm', 'aria-pressed': String(v === listDays), onclick: () => { listDays = v; paintBar(); load(); } }, t)))
        : h('div', { class: 'cal-nav' },
          h('button', { class: 'btn ghost sm', type: 'button', 'aria-label': '上一頁', onclick: () => step(-1) }, '‹'),
          h('strong', { class: 'cal-title', 'aria-live': 'polite' }, titleText()),
          h('button', { class: 'btn ghost sm', type: 'button', 'aria-label': '下一頁', onclick: () => step(1) }, '›'),
          h('button', { class: 'btn ghost sm', type: 'button', onclick: () => { anchor = today; sel = today; paintBar(); load(); } }, '今天')));
  }

  mount(el, h('div', { class: 'page-head' }, h('h2', null, '月曆'), canWrite ? h('button', { class: 'btn primary', onclick: () => openForm('events', { prefill: { date: sel || today }, onSaved: load }) }, icon('plus'), '新增行程') : null),
    bar, box, h('p', { class: 'meta' }, '生日、週年、保險、報價、採購、優惠等提醒由資料自動產生；提前天數可在「客戶與商機規則」調整。'));
  paintBar();
  load();
}

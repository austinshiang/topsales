/**
 * 時間投入與回報（§27）：用圖卡快速記下「今天花了多少時間做什麼」，並看區間報表。
 * 報表只用你自己登記的時間與同期簽約、交車台數；沒有任何公司績效標準。
 */
import { h, mount, loading, empty, errorState, toast, newKey, busy, confirmDanger } from '../ui.js';
import { api } from '../api.js';
import { ENUMS } from '../entity-config.js';
import { fkPicker } from '../forms.js';

export const title = '時間投入';
export const perm = ['customers', 'read'];

const MINUTES = [15, 30, 60, 90, 120, 180];
const today = () => new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
const addDays = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);
const hm = (m) => (m >= 60 ? Math.floor(m / 60) + ' 小時' + (m % 60 ? ' ' + (m % 60) + ' 分' : '') : m + ' 分鐘');

export async function render(el, ctx) {
  const st = { category: null, minutes: null, date: today(), customer: null, customer_label: '', note: '' };
  const canWrite = ctx.can('customers', 'write');
  const recent = h('div', { class: 'stack' }), report = h('div', { class: 'stack' }), msg = h('div', { class: 'err', role: 'alert' });
  let range = 7;

  const catChips = h('div', { class: 'chips', role: 'group', 'aria-label': '做了什麼' }, Object.entries(ENUMS.time_category).map(([k, t]) => h('button', { type: 'button', class: 'chip', 'aria-pressed': 'false', onclick: (e) => {
    st.category = k; catChips.querySelectorAll('.chip').forEach((c) => c.setAttribute('aria-pressed', 'false')); e.currentTarget.setAttribute('aria-pressed', 'true'); } }, t)));
  const minChips = h('div', { class: 'chips', role: 'group', 'aria-label': '花了多久' }, MINUTES.map((m) => h('button', { type: 'button', class: 'chip', 'aria-pressed': 'false', onclick: (e) => {
    st.minutes = m; minChips.querySelectorAll('.chip').forEach((c) => c.setAttribute('aria-pressed', 'false')); e.currentTarget.setAttribute('aria-pressed', 'true'); custom.value = ''; } }, hm(m))));
  const custom = h('input', { type: 'number', inputmode: 'numeric', min: '1', max: '1440', placeholder: '其他分鐘數', 'aria-label': '其他分鐘數', oninput: (e) => {
    st.minutes = e.target.value ? Number(e.target.value) : null; minChips.querySelectorAll('.chip').forEach((c) => c.setAttribute('aria-pressed', 'false')); } });
  const dateIn = h('input', { type: 'date', id: 'tl-date', value: st.date, max: today(), onchange: (e) => { st.date = e.target.value; } });
  const noteIn = h('input', { id: 'tl-note', type: 'text', maxlength: '200', oninput: (e) => { st.note = e.target.value; } });
  const custBox = h('div'); const drawCust = () => mount(custBox, fkPicker('customers', st.customer, st.customer_label, (id, label) => { st.customer = id; st.customer_label = label; }));
  drawCust();
  const key = () => newKey('timelog');
  const save = h('button', { class: 'btn primary', type: 'button', onclick: () => busy(save, async () => {
    msg.textContent = '';
    if (!st.category) { msg.textContent = '請選擇做了什麼'; return; }
    if (!Number.isInteger(st.minutes) || st.minutes < 1 || st.minutes > 1440) { msg.textContent = '請選擇或輸入 1–1440 分鐘'; return; }
    if (!st.date || st.date > today()) { msg.textContent = '日期不可晚於今天'; return; }
    try {
      const data = { date: st.date, minutes: st.minutes, category: st.category }; if (st.customer) data.customer_id = st.customer; if (st.note.trim()) data.note = st.note.trim();
      await api('entity.create', { type: 'timelogs', data }, key());
      toast('已記錄 ' + hm(st.minutes), 'ok'); st.minutes = null; st.note = ''; noteIn.value = ''; custom.value = ''; minChips.querySelectorAll('.chip').forEach((c) => c.setAttribute('aria-pressed', 'false'));
      loadRecent(); loadReport();
    } catch (e) { msg.textContent = e.message; }
  }) }, h('span', { class: 'lbl' }, '記錄'));

  async function loadRecent() {
    try {
      const r = await api('entity.list', { type: 'timelogs', page_size: 8, sort: 'date', dir: 'desc' });
      mount(recent, r.items.length ? h('div', { class: 'list' }, r.items.map((t) => h('div', { class: 'list-item' }, h('div', { class: 'grow' }, h('div', { class: 'title' }, (ENUMS.time_category[t.category] || t.category) + '　' + hm(t.minutes)),
        h('div', { class: 'meta' }, [t.date, t._labels && t._labels.customer_id, t.note].filter(Boolean).join('　'))),
        canWrite ? h('button', { class: 'btn ghost sm', type: 'button', onclick: async () => {
          const c = await confirmDanger({ title: '刪除這筆時間紀錄？', impact: '報表會立刻少算這段時間。', confirmText: '刪除', requireReason: true });
          if (!c.ok) return;
          try { await api('entity.delete', { type: 'timelogs', id: t.timelog_id, expected_row_version: t.row_version, reason: c.reason }, key()); toast('已刪除', 'ok'); loadRecent(); loadReport(); } catch (e) { toast(e.message, 'bad'); }
        } }, '刪除') : null))) : empty('還沒有任何紀錄'));
    } catch (e) { mount(recent, errorState(e, loadRecent)); }
  }
  async function loadReport() {
    mount(report, loading());
    try {
      const r = await api('timelogs.report', { from: addDays(today(), -(range - 1)), to: today() });
      const max = Math.max(1, ...r.by_category.map((c) => c.minutes));
      mount(report,
        h('div', { class: 'grid cols-2-sm cols-3' },
          h('div', { class: 'tile' }, h('div', { class: 'tile-v' }, r.total_hours + ' 小時'), h('div', { class: 'tile-k' }, '共 ' + r.entries + ' 筆，' + r.active_days + ' 天有記錄')),
          h('div', { class: 'tile' }, h('div', { class: 'tile-v' }, r.signed + ' / ' + r.delivered), h('div', { class: 'tile-k' }, '同期簽約 / 交車（台）')),
          h('div', { class: 'tile' }, h('div', { class: 'tile-v' }, r.hours_per_signed === null ? '—' : r.hours_per_signed + ' 小時'), h('div', { class: 'tile-k' }, '平均每簽約一台' + (r.hours_per_delivered !== null ? '（每交車 ' + r.hours_per_delivered + ' 小時）' : '')))),
        r.by_category.length ? h('div', { class: 'list' }, r.by_category.map((c) => h('div', { class: 'list-item' }, h('div', { class: 'grow' }, h('div', { class: 'title' }, ENUMS.time_category[c.category] || c.category),
          h('div', { class: 'meter', role: 'img', 'aria-label': c.share + '%' }, h('span', { class: 'seg ok', style: 'flex:' + c.minutes }), h('span', { style: 'flex:' + (max - c.minutes) }))), h('strong', null, hm(c.minutes) + '　' + c.share + '%')))) : empty('這段期間沒有時間紀錄'),
        r.top_customers.length ? h('div', null, h('h4', null, '花最多時間的客戶'), h('div', { class: 'list' }, r.top_customers.map((c) => h('a', { class: 'list-item entity-row', href: '#/view?type=customers&id=' + encodeURIComponent(c.customer_id) }, h('div', { class: 'grow' }, h('div', { class: 'title' }, c.customer || c.customer_id)), h('strong', null, hm(c.minutes)))))) : null,
        r.notes.map((t) => h('p', { class: 'meta' }, t)));
    } catch (e) { mount(report, errorState(e, loadReport)); }
  }
  const rangeChips = h('div', { class: 'chips', role: 'group', 'aria-label': '報表區間' }, [[7, '近 7 天'], [30, '近 30 天'], [90, '近 90 天']].map(([n, t]) => h('button', { type: 'button', class: 'chip sm', 'aria-pressed': String(n === range), onclick: (e) => {
    range = n; rangeChips.querySelectorAll('.chip').forEach((c) => c.setAttribute('aria-pressed', 'false')); e.currentTarget.setAttribute('aria-pressed', 'true'); loadReport(); } }, t)));

  mount(el, h('div', { class: 'page-head' }, h('h2', null, '時間投入與回報')),
    canWrite ? h('section', { class: 'stack', 'aria-label': '記錄時間' }, h('div', { class: 'field' }, h('label', null, '做了什麼'), catChips), h('div', { class: 'field' }, h('label', null, '花了多久'), minChips, custom),
      h('div', { class: 'field' }, h('label', { for: 'tl-date' }, '哪一天'), dateIn), h('div', { class: 'field' }, h('label', null, '客戶（選填）'), custBox), h('div', { class: 'field' }, h('label', { for: 'tl-note' }, '備註（選填）'), noteIn), msg, save) : null,
    h('h3', { style: 'margin-top:24px' }, '最近紀錄'), recent,
    h('div', { class: 'row', style: 'margin-top:24px' }, h('h3', { class: 'spacer' }, '回報'), rangeChips), report);
  loadRecent(); loadReport();
}

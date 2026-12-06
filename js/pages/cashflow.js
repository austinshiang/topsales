/**
 * 現金流預測（§21.9）：只看已登記的應收應付與預計日期，不假設沒有日期的款項。
 * 「已確認」＝已與公司核對的應收、應付；「預估」＝尚未核對的收入。可填期初現金讓系統推算缺口。
 */
import { h, mount, loading, errorState, empty, toast, newKey, icon } from '../ui.js';
import { api } from '../api.js';
import { financeTabs, ntd, barChart, formDialog, todayStr, stateBadge } from '../finance-ui.js';

export const title = '現金流';
export const perm = ['finance', 'read'];
const BUCKETS = [['overdue', '已逾期'], ['d7', '7 天內'], ['d30', '8–30 天'], ['later', '30 天後'], ['undated', '未排定日期']];

export async function render(el, ctx) {
  const box = h('div');
  async function load() {
    mount(box, loading());
    let r;
    try { r = await api('cashflow.forecast', {}); } catch (e) { mount(box, errorState(e, load)); return; }
    const hz = (x) => h('div', { class: 'card' }, h('h3', null, x.days + ' 天內'),
      h('div', { class: 'row between' }, h('span', null, '預計收入（已確認）'), h('strong', null, ntd(x.in_confirmed))), h('div', { class: 'row between' }, h('span', null, '預計收入（預估）'), h('strong', null, ntd(x.in_estimated))),
      h('div', { class: 'row between' }, h('span', null, '預計支出'), h('strong', null, ntd(x.out))), h('div', { class: 'row between' }, h('span', null, '淨額'), h('strong', { class: x.net < 0 ? 'neg' : null }, ntd(x.net))),
      x.projected_balance !== null ? h('div', { class: 'row between' }, h('span', null, '預計餘額'), h('strong', { class: x.projected_balance < 0 ? 'neg' : null }, ntd(x.projected_balance))) : null,
      x.gap ? h('div', { class: 'notice warn', style: 'margin-top:8px' }, icon('alert'), '可能缺口 ' + ntd(x.gap) + (x.gap_confirmed_only > x.gap ? '（只算已確認收入則為 ' + ntd(x.gap_confirmed_only) + '）' : '')) : null);
    mount(box,
      h('div', { class: 'card' }, h('h3', null, '目前現金'), r.current_balance !== null ? h('div', { class: 'big' }, ntd(r.current_balance)) : h('p', null, '尚未設定期初現金，所以不推算餘額與缺口。'),
        r.opening ? h('div', { class: 'meta' }, '以 ' + r.opening.as_of + ' 的 ' + ntd(r.opening.amount) + ' 為起點，加上之後實際收付') : null,
        ctx.can('system', 'manage') ? h('button', { class: 'btn', style: 'margin-top:8px', onclick: () => formDialog({ title: '設定期初現金', lead: '請填你實際的現金與存款合計，以及這個數字的日期。之後的實際收付會自動累加。',
          fields: [{ name: 'amount', label: '金額（元）', type: 'number', required: true, value: r.opening ? r.opening.amount : null }, { name: 'as_of', label: '截至日期', type: 'date', required: true, value: r.opening ? r.opening.as_of : todayStr() }],
          onSubmit: async (v, key) => { await api('settings.update', { key: 'finance.opening_cash', value: { amount: v.amount, as_of: v.as_of }, reason: '設定期初現金' }, key); toast('已設定', 'ok'); load(); } }) }, r.opening ? '修改期初現金' : '設定期初現金') : null),
      h('div', { class: 'grid cols-1 cols-2-md', style: 'margin-top:16px' }, r.horizons.map(hz)),
      h('h3', { style: 'margin-top:20px' }, '依預計日期分布'),
      h('div', { class: 'table-wrap' }, h('table', null, h('thead', null, h('tr', null, ['區間', '收入（已確認）', '收入（預估）', '支出'].map((t, i) => h('th', { class: i ? 'num' : null }, t)))),
        h('tbody', null, BUCKETS.map(([k, l]) => h('tr', null, h('td', null, l), h('td', { class: 'num' }, ntd(r.buckets[k].in_c)), h('td', { class: 'num' }, ntd(r.buckets[k].in_e)), h('td', { class: 'num' }, ntd(r.buckets[k].out))))))),
      r.undated.in || r.undated.out ? h('p', { class: 'meta' }, '「未排定日期」的款項沒有被假設到任何日期；到「代墊與訂金」頁補上預計日，才會進入預測。') : null,
      r.actual_by_month.length ? h('div', null, h('h3', { style: 'margin-top:20px' }, '近 90 天實際收付（付款日口徑）'), barChart(r.actual_by_month, 'month', [{ key: 'in', label: '實際收款' }, { key: 'out', label: '實際付款' }])) : null,
      r.items.length ? h('div', null, h('h3', { style: 'margin-top:20px' }, '明細'), h('div', { class: 'list' }, r.items.map((i) => h('div', { class: 'list-item' }, h('div', { class: 'grow' }, h('div', { class: 'title' }, i.label), h('div', { class: 'meta' }, (i.direction === 'RECEIVABLE' ? '應收' : '應付') + '　' + (i.due_date || '未排定日期'))), h('strong', null, ntd(i.amount)),
        stateBadge(i.certainty === 'CONFIRMED' ? '已確認' : '預估', i.certainty === 'CONFIRMED' ? 'ok' : 'warn'), i.bucket === 'overdue' ? stateBadge('逾期', 'bad') : null)))) : null,
      h('p', { class: 'meta', style: 'margin-top:16px' }, r.basis));
  }
  mount(el, financeTabs('/cashflow', ctx.can), h('div', { class: 'page-head' }, h('h2', null, '現金流預測')), box);
  load();
}

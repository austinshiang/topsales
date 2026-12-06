/**
 * 貸款試算（§13 進階）：本息平均攤還／本金平均攤還、寬限期、期末尾款、開辦費與年化成本。
 * 利率、期數、費用全部由你輸入；系統不內建任何銀行或公司的貸款方案，結果僅供與客戶討論，實際以核貸文件為準。
 * 純前端計算，不寫入任何資料。
 */
import { h, mount, icon, downloadBlob, toast, isMobile } from '../ui.js';
import { ntd, dataTable, dataCards, barChart } from '../finance-ui.js';
import { calc, yearly } from '../loan-calc.js';

export const title = '貸款試算';
export const perm = ['catalog', 'read'];

export async function render(el, ctx) {
  const q = ctx.query;
  const num = (k) => { const v = q.get(k); return v !== null && v !== '' && Number.isFinite(Number(v)) ? Number(v) : null; };
  const st = { price: num('price'), down: num('down') ?? 0, rate: num('rate'), months: num('months') ?? 60, method: 'ANNUITY', grace: 0, balloon: 0, fee: 0 };
  const out = h('div', { class: 'stack' });
  const field = (id, label, key, opts) => {
    const inp = h('input', { id, type: 'number', inputmode: 'decimal', min: '0', step: opts && opts.step || '1', value: st[key] ?? '' });
    inp.addEventListener('input', () => { st[key] = inp.value === '' ? null : Number(inp.value); draw(); });
    return h('div', { class: 'field' }, h('label', { for: id }, label), inp, opts && opts.hint ? h('div', { class: 'meta' }, opts.hint) : null);
  };
  function chips(label, key, options) {
    const g = h('div', { class: 'chips', role: 'group', 'aria-label': label }, options.map(([v, l]) => h('button', { type: 'button', class: 'chip', 'aria-pressed': String(st[key] === v), onclick: (e) => {
      st[key] = v; g.querySelectorAll('.chip').forEach((c) => c.setAttribute('aria-pressed', 'false')); e.currentTarget.setAttribute('aria-pressed', 'true'); draw();
    } }, l)));
    return h('div', { class: 'field' }, h('label', null, label), g);
  }
  function draw() {
    if (st.price === null || st.rate === null) { mount(out, h('p', { class: 'meta' }, '請輸入車價與年利率。利率由你輸入，系統不預設任何方案。')); return; }
    const r = calc({ price: st.price, down: st.down || 0, rate: st.rate, months: st.months, method: st.method, grace: st.grace || 0, balloon: st.balloon || 0, fee: st.fee || 0 });
    if (r.errors) { mount(out, h('div', { class: 'danger-box', role: 'alert' }, r.errors.map((e) => h('div', null, e)))); return; }
    const yr = yearly(r).map((y) => ({ label: '第 ' + y.year + ' 年', interest: y.interest, principal: y.principal }));
    mount(out,
      h('div', { class: 'tiles' },
        h('div', { class: 'tile' }, h('div', { class: 'tile-v' }, ntd(r.first_payment)), h('div', { class: 'tile-k' }, st.method === 'ANNUITY' ? '每月還款' : '第一期（最高）')),
        h('div', { class: 'tile' }, h('div', { class: 'tile-v' }, ntd(r.loan)), h('div', { class: 'tile-k' }, '貸款金額')),
        h('div', { class: 'tile' }, h('div', { class: 'tile-v' }, ntd(r.total_interest)), h('div', { class: 'tile-k' }, '利息合計')),
        h('div', { class: 'tile' }, h('div', { class: 'tile-v' }, ntd(r.total_paid + r.fee)), h('div', { class: 'tile-k' }, '還款加費用合計')),
        h('div', { class: 'tile' }, h('div', { class: 'tile-v' }, r.apr === null ? '—' : r.apr.toFixed(2) + '%'), h('div', { class: 'tile-k' }, '年化成本（含費用）'))),
      r.balloon ? h('p', { class: 'meta' }, '最後一期含尾款 ' + ntd(r.balloon) + '，最後一期共 ' + ntd(r.last_payment) + '。') : null,
      r.grace ? h('p', { class: 'meta' }, '前 ' + r.grace + ' 期只繳利息。') : null,
      yr.length > 1 ? h('section', null, h('h3', null, '每年利息與本金'), barChart(yr, 'label', [{ key: 'principal', label: '本金' }, { key: 'interest', label: '利息' }])) : null,
      h('details', null, h('summary', null, '還款明細（' + r.rows.length + ' 期）'), (() => { const t = { columns: [{ key: 'n', label: '期', type: 'int' }, { key: 'payment', label: '還款', type: 'money' }, { key: 'principal', label: '本金', type: 'money' }, { key: 'interest', label: '利息', type: 'money' }, { key: 'balance', label: '剩餘本金', type: 'money' }], rows: r.rows };
        return isMobile() ? dataCards(t) : dataTable(t); })()),
      h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => {
        const lines = ['期,還款,本金,利息,剩餘本金'].concat(r.rows.map((x) => [x.n, x.payment, x.principal, x.interest, x.balance].join(',')));
        downloadBlob('貸款試算.csv', 'text/csv;charset=utf-8', '﻿' + lines.join('\n')); toast('已下載', 'ok');
      } }, icon('download'), '下載明細 CSV')),
      h('p', { class: 'meta' }, '每期利息四捨五入到元，最後一期補足本金；年化成本是把開辦費視為撥款時就付出，用每月現金流反推的內部報酬率。僅供討論，實際以銀行或融資公司核貸文件為準。'));
  }
  mount(el, h('div', { class: 'page-head' }, h('h2', null, '貸款試算')),
    h('div', { class: 'grid cols-1 cols-2-md' },
      h('div', { class: 'card stack' }, field('l-price', '車價（元）', 'price', { step: '1000' }), field('l-down', '頭期款（元）', 'down', { step: '1000' }), field('l-rate', '年利率（%）', 'rate', { step: '0.01', hint: '由你輸入，例如與客戶討論的方案利率。' }),
        field('l-months', '期數（月）', 'months'), chips('還款方式', 'method', [['ANNUITY', '本息平均攤還'], ['PRINCIPAL', '本金平均攤還']]),
        h('details', null, h('summary', null, '進階：寬限期、尾款、開辦費'), h('div', { class: 'stack' }, field('l-grace', '只繳利息的月數', 'grace'), field('l-balloon', '期末尾款（元）', 'balloon', { step: '1000' }), field('l-fee', '開辦費／手續費（元）', 'fee')))),
      out));
  draw();
}

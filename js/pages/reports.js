/**
 * 經營報表（§23）：月度損益（認列日）與現金（付款日）分開呈現；單車損益、客戶價值、獎金、車型、優惠、贈品、廠商、漏斗。
 * 所有報表來自後端即時計算，不使用示範資料；含成本與利潤的報表在客戶展示模式下不提供。
 */
import { h, mount, loading, errorState, empty, toast, icon, isMobile, downloadBlob, dialog, newKey } from '../ui.js';
import { reportToSheets, sheetsToCsv, toXlsx, bytesToBase64 } from '../export.js';
import { api } from '../api.js';
import { financeTabs, ntd, num, barChart, dataTable, dataCards, thisMonth, stateBadge } from '../finance-ui.js';

export const title = '報表';
export const perm = ['finance', 'read'];
const LABEL = { month: '月份', income: '收入', expense: '費用', net: '淨利', estimated: '預估', label: '項目', total: '合計', order_no: '訂單', customer: '客戶', model: '車型', deal_price: '成交價', signed_on: '簽約日', delivered_on: '交車日', state: '狀態',
  reason: '原因', count: '件數', amount: '金額', stage: '階段', value: '數值', unit: '單位', note: '說明', date: '日期', category: '分類', type: '類型', service: '售後', bonus: '獎金', direction: '方向', cost: '行銷成本', customers: '新增客戶', delivered: '已交車' };
const lab = (k) => LABEL[k] || k;
const linkFor = (kind, r) => (kind === 'order' && r.order_id ? '#/order?id=' + encodeURIComponent(r.order_id) : kind === 'customer' && r.customer_id ? '#/view?type=customers&id=' + encodeURIComponent(r.customer_id) : null);

function isTable(v) { return v && typeof v === 'object' && Array.isArray(v.columns) && Array.isArray(v.rows); }
function autoTable(rows) {
  const keys = Object.keys(rows[0]).filter((k) => !/_id$/.test(k) && typeof rows[0][k] !== 'object');
  return { columns: keys.map((k) => ({ key: k, label: lab(k), type: typeof rows[0][k] === 'number' ? (/amount|price|income|cost|expense|net|total|profit|bonus|value/i.test(k) ? 'money' : 'int') : 'text' })), rows };
}
const SECTION = { units: '交車台數', profit: '淨利', renewals: '續保件數', referrals: '轉介紹人數', summary: '摘要', cash: '現金收付（付款日口徑）', table: '明細', breakdown: '分類明細', monthly: '每月', products: '商品', issuers: '領用人', stages: '階段', orders: '相關訂單', entries: '帳務明細', bonus: '台數獎金分攤', service: '售後', lost_reasons: '流失原因', conversion: '轉換', stats: '重點數字' };

function renderResult(r) {
  const out = [];
  const skip = new Set(['kind', 'title', 'range', 'basis', 'closed', 'notes', 'totals', 'vehicle']);
  if (r.closed) out.push(h('p', { class: 'meta' }, '已關帳月份：' + Object.entries(r.closed).filter(([, v]) => v).map(([k]) => k).join('、') || '無'));
  for (const [k, v] of Object.entries(r)) {
    if (skip.has(k) || v === null || v === undefined) continue;
    if (isTable(v)) {
      out.push(h('section', { style: 'margin-top:16px' }, h('h3', null, SECTION[k] || k), v.chart ? barChart(v.rows, v.chart.label, v.chart.series, { fmt: v.chart.series.length && /count|件數/.test(v.chart.series[0].label) ? num : ntd }) : null,
        isMobile() ? dataCards(v, { linkFor }) : dataTable(v, { linkFor })));
    } else if (Array.isArray(v) && v.length && typeof v[0] === 'object') {
      if (k === 'breakdown') {
        out.push(h('section', { style: 'margin-top:16px' }, h('h3', null, SECTION[k]), v.map((g) => h('div', { class: 'list-item' }, h('span', { class: 'grow' }, g.label), h('span', { class: 'meta' }, g.direction === 'INCOME' ? '收入' : '費用'), h('strong', null, ntd(g.total))))));
      } else if (k === 'conversion') {
        out.push(h('section', { style: 'margin-top:16px' }, h('h3', null, SECTION[k]), v.map((c) => h('div', { class: 'list-item' }, h('div', { class: 'grow' }, h('div', { class: 'title' }, c.label), c.note ? h('div', { class: 'meta' }, c.note) : null), h('strong', null, c.value === null ? '—' : num(c.value) + ' ' + (c.unit || ''))))));
      } else { const t = autoTable(v); out.push(h('section', { style: 'margin-top:16px' }, h('h3', null, SECTION[k] || k), isMobile() ? dataCards(t, { linkFor }) : dataTable(t, { linkFor }))); }
    } else if (k === 'stats' || k === 'days_to_close') {
      out.push(h('section', { style: 'margin-top:16px' }, h('h3', null, SECTION[k] || '平均成交天數'), h('dl', { class: 'facts' }, Object.entries(v).filter(([, x]) => typeof x !== 'object').flatMap(([a, b]) => [h('dt', null, lab(a)), h('dd', null, typeof b === 'number' ? num(b) : String(b ?? '—'))]))));
    } else if (v && typeof v === 'object' && !Array.isArray(v) && (k === 'totals' || k === 'bonus')) { /* totals 已顯示於表格 */ }
  }
  if (r.totals && !isTable(r.table) && !isTable(r.summary)) out.push(h('section', { style: 'margin-top:16px' }, h('h3', null, '合計'), h('dl', { class: 'facts' }, Object.entries(r.totals).flatMap(([a, b]) => [h('dt', null, lab(a)), h('dd', null, ntd(b))]))));
  (r.notes || []).forEach((n) => out.push(h('div', { class: 'notice warn' }, icon('alert'), n)));
  if (r.basis) out.push(h('p', { class: 'meta', style: 'margin-top:16px' }, '口徑：' + r.basis));
  return h('div', null, out);
}

export async function render(el, ctx) {
  let kind = ctx.query.get('kind') || 'monthly';
  const to = h('input', { type: 'month', value: thisMonth(), 'aria-label': '結束月份' });
  const from = h('input', { type: 'month', value: (() => { const [y, m] = thisMonth().split('-').map(Number); return new Date(Date.UTC(y, m - 6, 1)).toISOString().slice(0, 7); })(), 'aria-label': '起始月份' });
  const chips = h('div', { class: 'chips' }), box = h('div');
  let cat = [];
  let last = null, computedAt = '';
  const stamp = () => new Date().toLocaleString('zh-TW', { hour12: false, timeZone: 'Asia/Taipei' });
  const fileBase = () => (last ? last.title : '報表') + '_' + from.value + '_' + to.value;
  const exportBar = () => h('div', { class: 'row no-print report-tools' },
    h('button', { class: 'btn ghost sm', type: 'button', onclick: () => { downloadBlob(fileBase() + '.csv', 'text/csv;charset=utf-8', sheetsToCsv(reportToSheets(last, { computedAt }))); toast('已下載 CSV', 'ok'); } }, '匯出 CSV'),
    h('button', { class: 'btn ghost sm', type: 'button', onclick: () => { downloadBlob(fileBase() + '.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', bytesToBase64(toXlsx(reportToSheets(last, { computedAt }))), true); toast('已下載 Excel', 'ok'); } }, '匯出 Excel'),
    h('button', { class: 'btn ghost sm', type: 'button', onclick: () => window.print() }, '列印 A4'),
    kind === 'targets' && ctx.can('finance', 'close') ? h('button', { class: 'btn sm', type: 'button', onclick: () => targetEditor(from.value.slice(0, 4), run) }, '設定目標') : null);
  async function run() {
    mount(box, loading());
    try {
      const r = await api('reports.run', { kind, from: from.value, to: to.value });
      last = r; computedAt = stamp();
      mount(box, h('div', { class: 'print-head' }, h('strong', null, r.title), h('span', null, '期間 ' + from.value + ' ~ ' + to.value + '　計算時間 ' + computedAt + '（即時計算，未結算期間可能再變動）')),
        h('div', { class: 'row' }, h('h3', { class: 'spacer' }, r.title), exportBar()), renderResult(r));
    }
    catch (e) { mount(box, errorState(e, run)); }
  }
  function drawChips() {
    mount(chips, cat.map((c) => h('button', { type: 'button', class: 'chip sm', 'aria-pressed': String(c.kind === kind), title: c.desc, onclick: () => { kind = c.kind; drawChips(); run(); } }, c.title)));
  }
  try { cat = await api('reports.catalog', {}); } catch (e) { mount(el, financeTabs('/reports', ctx.can), errorState(e)); return; }
  if (!cat.some((c) => c.kind === kind)) kind = cat[0] ? cat[0].kind : 'monthly';
  drawChips();
  from.addEventListener('change', run); to.addEventListener('change', run);
  mount(el, financeTabs('/reports', ctx.can), h('div', { class: 'page-head' }, h('h2', null, '經營報表'), h('div', { class: 'row' }, from, '–', to)), h('div', { class: 'lobby-tools' }, chips), box);
  run();
}

const METRIC_UNIT = { UNITS: '台', PROFIT: 'NT$', RENEWALS: '件', REFERRALS: '人' };
/** 設定全年 12 個月的目標：空白 = 不設定（報表顯示「未設定」，不當成 0） */
async function targetEditor(year, done) {
  let data;
  try { data = await api('targets.list', { year }); } catch (e) { toast(e.message, 'bad'); return; }
  const have = {}; data.targets.forEach((t) => { have[t.metric + '|' + t.period] = t.value; });
  const inputs = {};
  const months = Array.from({ length: 12 }, (_, i) => year + '-' + String(i + 1).padStart(2, '0'));
  const grid = h('div', { class: 'stack' }, data.metrics.map((m) => h('fieldset', { class: 'card stack' }, h('legend', null, m.label + '（' + METRIC_UNIT[m.metric] + '）'),
    h('div', { class: 'grid cols-3 cols-4-md' }, months.map((p) => {
      const inp = h('input', { type: 'number', inputmode: 'numeric', min: '0', step: '1', value: have[m.metric + '|' + p] ?? '', 'aria-label': m.label + ' ' + p });
      inputs[m.metric + '|' + p] = inp;
      return h('label', { class: 'field' }, h('span', { class: 'meta' }, Number(p.slice(5)) + ' 月'), inp);
    })))));
  const d = dialog({ title: year + ' 年目標', drawer: true, body: h('div', { class: 'stack' }, h('p', { class: 'meta' }, '目標是你自己設定的個人目標，不是公司指標。留空代表不設定。'), grid),
    actions: [h('button', { class: 'btn ghost', onclick: () => d.close() }, '取消'), h('button', { class: 'btn primary', onclick: async () => {
      let n = 0;
      try {
        for (const [k, inp] of Object.entries(inputs)) {
          const [metric, period] = k.split('|'), raw = inp.value.trim(), old = have[k];
          if (raw === '' && old !== undefined) { await api('targets.remove', { metric, period }, newKey('tgt')); n++; }
          else if (raw !== '' && Number(raw) !== old) {
            const v = Number(raw);
            if (!Number.isInteger(v) || v < 0) { toast('目標須是 0 以上的整數', 'bad'); return; }
            await api('targets.save', { metric, period, value: v }, newKey('tgt')); n++;
          }
        }
      } catch (e) { toast(e.message, 'bad'); return; }
      d.close(); toast(n ? '已更新 ' + n + ' 筆目標' : '沒有變更', 'ok'); done();
    } }, '儲存')] });
}

/**
 * 財務總覽（§21）：本月收入（預估與已確認分開）、費用、待收待付、預算與現金概況、待辦提醒。
 * 個人損益只含本人收入與費用；代墊、代收、訂金與車款不在淨利內。
 */
import { h, mount, loading, errorState, icon } from '../ui.js';
import { api } from '../api.js';
import { financeTabs, ntd, thisMonth } from '../finance-ui.js';

export const title = '財務';
export const perm = ['finance', 'read'];
const CAT = { GIFT_COST: '贈品成本', PURCHASE_SHIPPING: '採購運費', INVENTORY_LOSS: '庫存損耗', VOLUME_BONUS: '台數獎金', DEAL_SUBSIDY: '車價補貼', SETTLEMENT_LOSS: '結算差額損失', ACCESSORY_COST: '配件成本' };
const catName = (k) => CAT[k] || (k.startsWith('MANUAL:') ? k.slice(7) : k);

function card(t, v, sub, href, tone) {
  const inner = [h('h3', null, t), h('div', { class: 'big', style: tone ? `color:var(--c-${tone})` : null }, v), sub ? h('div', { class: 'meta' }, sub) : null];
  return href ? h('a', { class: 'card clickable', href, style: 'text-decoration:none;color:inherit' }, inner) : h('div', { class: 'card' }, inner);
}

export async function render(el, ctx) {
  const month = h('input', { type: 'month', value: thisMonth(), 'aria-label': '月份' });
  const box = h('div');
  async function load() {
    mount(box, loading());
    let f, d;
    try { [f, d] = await Promise.all([api('finance.summary', { period: month.value }), api('dashboard.business', { period: month.value })]); } catch (e) { mount(box, errorState(e, load)); return; }
    const todo = [];
    if (d.closing && d.closing.overdue.length) todo.push(['有月份還沒關帳：' + d.closing.overdue.join('、'), '#/closing']);
    if (d.recon && d.recon.pending.length) todo.push(['可對帳尚未開始：' + d.recon.pending.map((x) => x.type_label).join('、'), '#/recon']);
    if (d.recon && d.recon.open) todo.push([d.recon.open + ' 份對帳還沒完成', '#/recon']);
    if (d.receivables && d.receivables.advances_overdue) todo.push([d.receivables.advances_overdue + ' 筆代墊已逾期未收', '#/advances']);
    if (d.budget && d.budget.over.length) todo.push(['預算超支：' + d.budget.over.map((x) => x.label).join('、'), '#/budget']);
    const net = d.pnl.net;
    mount(box,
      todo.length ? h('section', { class: 'stack', 'aria-label': '待辦提醒' }, todo.map(([t, href]) => h('a', { class: 'notice warn', href, style: 'display:flex;gap:8px;text-decoration:none;color:inherit' }, icon('alert'), t))) : null,
      h('div', { class: 'grid cols-2-sm cols-3', style: 'margin-top:16px' },
        card('本月收入', ntd(d.pnl.income), `已確認 ${ntd(d.pnl.income_confirmed)}　預估 ${ntd(d.pnl.income_estimated)}`, '#/reports?kind=monthly'),
        card('本月費用', ntd(d.pnl.expense), '只含本人負擔', '#/expenses'),
        card('本月淨利', ntd(net), '收入 − 費用（含預估）', '#/reports?kind=monthly', net < 0 ? 'loss' : null),
        card('待收', ntd(d.receivables.total), `公司 ${ntd(d.receivables.company)}　代墊 ${ntd(d.receivables.advances)}`, '#/cashflow'),
        card('待付', ntd(d.receivables.payables), d.receivables.overdue ? '含逾期 ' + ntd(d.receivables.overdue) : '廠商月結與其他', '#/cashflow'),
        card('代收與訂金（保管中）', ntd(d.receivables.collected_held), '不是收入，之後要轉交或退還', '#/advances')),
      d.budget.count ? h('section', { style: 'margin-top:20px' }, h('h3', null, '預算'), h('div', { class: 'grid cols-2-sm cols-4' },
        card('核定', ntd(d.budget.totals.authorized), null, '#/budget'), card('已使用', ntd(d.budget.totals.consumed), null, '#/budget'),
        card('未執行承諾', ntd(d.budget.totals.commitments), null, '#/budget'), card('可用', ntd(d.budget.totals.available), d.budget.totals.overrun ? '超支 ' + ntd(d.budget.totals.overrun) : null, '#/budget', d.budget.totals.overrun ? 'loss' : null))) : null,
      Object.keys(f.expense_by_category).length ? h('section', { style: 'margin-top:20px' }, h('h3', null, '費用分類'),
        h('div', { class: 'list' }, Object.entries(f.expense_by_category).map(([k, v]) => h('div', { class: 'list-item' }, h('span', { class: 'grow' }, catName(k)), h('strong', null, ntd(v)))))) : null,
      h('section', { style: 'margin-top:20px' }, h('h3', null, '其他'), h('div', { class: 'grid cols-2-sm cols-3' },
        card('庫存價值', ntd(f.inventory_value), '依移動平均成本', '#/inventory'), card('本月現金付款', ntd(f.cash_out), '付款只沖銷應付，不是費用'), card('他人負擔（不入損益）', ntd(f.pass_through)))),
      h('p', { class: 'meta', style: 'margin-top:16px' }, '口徑：收入與費用依「認列日」；「預估」是依成交試算快照入帳、尚未與公司核對的金額。代墊、代收、訂金與車款不在淨利內。贈品成本在交付客戶時認列，採購入庫是庫存資產。'));
  }
  month.addEventListener('change', load);
  mount(el, financeTabs('/finance', ctx.can), h('div', { class: 'page-head' }, h('h2', null, '財務總覽'), month), box);
  load();
}

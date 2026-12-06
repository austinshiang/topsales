/**
 * 代墊、代收與客戶訂金（§21.5）：這些都不是收入或費用，不進個人損益；
 * 代墊 = 先替人付錢、之後收回（資產）；代收／訂金 = 替人保管的錢、之後轉交或退還（負債）。
 * 同時列出所有未結的應收應付，可補預計日期（現金流預測用）。
 */
import { h, mount, loading, errorState, empty, toast, confirmDanger, newKey, icon, dialog } from '../ui.js';
import { docsSection } from './view.js';
import { api } from '../api.js';
import { financeTabs, ntd, formDialog, todayStr, stateBadge } from '../finance-ui.js';

export const title = '代墊與訂金';
export const perm = ['finance', 'read'];
const KINDS = [['ADVANCE_OUT', '代墊款（我先付）'], ['COLLECTED_IN', '代收款（我先收）'], ['DEPOSIT_IN', '客戶訂金']];
const PARTY = [['CUSTOMER', '客戶'], ['COMPANY', '公司'], ['VENDOR', '廠商'], ['OTHER', '其他']];
const STATE = { OPEN: ['', '未結'], PARTIAL: ['warn', '部分'], SETTLED: ['ok', '已結清'], CANCELLED: ['', '已作廢'] };

export async function render(el, ctx) {
  let kind = '', showDone = false;
  const box = h('div'), obBox = h('div');
  const canPost = ctx.can('finance', 'post');

  function createForm(preKind) {
    formDialog({ title: '新增款項', lead: '這類款項不會計入收入或費用；結清時只記一筆現金收付。',
      fields: [
        { name: 'kind', label: '類型', type: 'chips', options: KINDS, required: true, value: preKind || 'ADVANCE_OUT' },
        { name: 'party_type', label: '對象', type: 'chips', options: PARTY, required: true, value: 'CUSTOMER' },
        { name: 'customer_id', label: '客戶', type: 'fk', ref: 'customers', showIf: (v) => v.party_type === 'CUSTOMER' },
        { name: 'party_label', label: '對象名稱', type: 'text', showIf: (v) => v.party_type !== 'CUSTOMER' },
        { name: 'amount', label: '金額（元）', type: 'number', min: 1, required: true },
        { name: 'occurred_on', label: '發生日', type: 'date', required: true, value: todayStr() },
        { name: 'due_on', label: '預計結清日', type: 'date', hint: '填了才會進現金流預測；不填就列在「未排定日期」。' },
        { name: 'description', label: '說明', type: 'text', required: true, hint: '例如：代墊牌照稅、客戶訂金（紅色 UX250）' }
      ],
      onSubmit: async (v, key) => {
        const p = { kind: v.kind, party_type: v.party_type, amount: v.amount, occurred_on: v.occurred_on, description: v.description };
        if (v.party_type === 'CUSTOMER') { if (!v.customer_id) throw new Error('請選擇客戶'); p.customer_id = v.customer_id; } else { if (!v.party_label) throw new Error('請填寫對象名稱'); p.party_label = v.party_label; }
        if (v.due_on) p.due_on = v.due_on;
        await api('advances.create', p, key); toast('已新增', 'ok'); load();
      } });
  }

  function settleForm(a) {
    formDialog({ title: a.settle_verb + '：' + a.description, lead: '未結 ' + ntd(a.outstanding) + '。可分次' + a.settle_verb + '。',
      fields: [{ name: 'amount', label: '本次金額（元）', type: 'number', min: 1, required: true, value: a.outstanding }, { name: 'paid_on', label: '日期', type: 'date', required: true, value: todayStr() },
        { name: 'method', label: '方式', type: 'chips', options: [['TRANSFER', '轉帳'], ['CASH', '現金'], ['OTHER', '其他']], value: 'TRANSFER' }, { name: 'note', label: '備註', type: 'text' }],
      onSubmit: async (v, key) => {
        if (v.amount > a.outstanding) throw new Error('金額不能超過未結餘額 ' + ntd(a.outstanding));
        await api('advances.settle', { advance_id: a.advance_id, amount: v.amount, paid_on: v.paid_on, method: v.method || undefined, note: v.note || undefined }, key); toast('已記錄', 'ok'); load();
      } });
  }

  const row = (a) => h('div', { class: 'list-item' },
    h('div', { class: 'grow' }, h('div', { class: 'title' }, a.description), h('div', { class: 'meta' }, [a.kind_label, a.party_label, a.occurred_on, a.due_on ? '預計 ' + a.due_on : '未排定日期', a.vehicle].filter(Boolean).join('　')),
      a.overdue ? h('span', { class: 'badge bad' }, '逾期 ' + a.days_overdue + ' 天') : null),
    h('div', { class: 'right' }, h('strong', null, ntd(a.outstanding)), h('div', { class: 'meta' }, a.settled ? '已處理 ' + ntd(a.settled) + ' / ' + ntd(a.amount) : ntd(a.amount)), stateBadge(STATE[a.state][1], STATE[a.state][0])),
    h('div', { class: 'row' },
      h('button', { class: 'btn ghost', type: 'button', 'aria-label': '收據與憑證：' + a.description, onclick: () => dialog({ title: '收據與憑證', body: docsSection('Advances', a.advance_id, canPost, false, '代墊'), actions: [] }) }, '收據')),
    canPost && ['OPEN', 'PARTIAL'].includes(a.state) ? h('div', { class: 'row' },
      h('button', { class: 'btn', onclick: () => settleForm(a) }, a.settle_verb),
      h('button', { class: 'btn ghost', onclick: async () => { const c = await confirmDanger({ title: '作廢款項', impact: '作廢後不再列入待收待付；已記錄的收付款不會被刪除。若已有部分' + a.settle_verb + '，系統會拒絕。', confirmText: '作廢', requireReason: true }); if (!c.ok) return;
        try { await api('advances.cancel', { advance_id: a.advance_id, reason: c.reason }, newKey('ac')); toast('已作廢', 'ok'); load(); } catch (e) { toast(e.message, 'bad'); } } }, '作廢')) : null);

  async function load() {
    mount(box, loading());
    let r;
    try { r = await api('advances.list', kind ? { kind } : {}); } catch (e) { mount(box, errorState(e, load)); return; }
    const s = r.summary, items = r.items.filter((a) => showDone || ['OPEN', 'PARTIAL'].includes(a.state));
    mount(box,
      h('div', { class: 'grid cols-2-sm cols-3' },
        h('div', { class: 'card' }, h('h3', null, '代墊未收回'), h('div', { class: 'big' }, ntd(s.advance_out)), s.overdue_count ? h('div', { class: 'meta' }, '逾期 ' + s.overdue_count + ' 筆（' + ntd(s.overdue_amount) + '）') : null),
        h('div', { class: 'card' }, h('h3', null, '代收未轉交'), h('div', { class: 'big' }, ntd(s.collected))),
        h('div', { class: 'card' }, h('h3', null, '客戶訂金保管中'), h('div', { class: 'big' }, ntd(s.deposits)))),
      h('p', { class: 'meta' }, '以上不是你的收入或費用，不會出現在淨利。'),
      items.length ? h('div', { class: 'list' }, items.map(row)) : h('div', { class: 'state' }, h('p', null, '沒有未結款項'), canPost ? h('button', { class: 'btn primary', onclick: () => createForm() }, icon('plus'), '新增款項') : null));
    loadObligations();
  }

  async function loadObligations() {
    mount(obBox, loading());
    let list;
    try { list = await api('obligations.list', {}); } catch (e) { mount(obBox, errorState(e, loadObligations)); return; }
    mount(obBox, h('h3', { style: 'margin-top:24px' }, '所有未結應收／應付'), h('p', { class: 'meta' }, '補上預計日期後，會出現在現金流預測的對應區間。'),
      list.length ? h('div', { class: 'list' }, list.map((o) => {
        const inp = h('input', { type: 'date', value: o.due_date || '', 'aria-label': '預計日期：' + o.label });
        return h('div', { class: 'list-item' }, h('div', { class: 'grow' }, h('div', { class: 'title' }, o.label), h('div', { class: 'meta' }, (o.direction === 'RECEIVABLE' ? '應收' : '應付') + '　' + (o.reconciled ? '已與公司核對' : o.direction === 'RECEIVABLE' ? '預估（未核對）' : '已確認'))),
          h('strong', null, ntd(o.outstanding)), canPost ? inp : (o.due_date || '未排定日期'),
          canPost ? h('button', { class: 'btn ghost', onclick: async () => { try { await api('obligations.setDue', { obligation_id: o.obligation_id, due_date: inp.value || null }, newKey('od')); toast('已更新預計日期', 'ok'); } catch (e) { toast(e.message, 'bad'); } } }, '儲存日期') : null,
          o.overdue ? h('span', { class: 'badge bad' }, '逾期') : null);
      })) : empty('目前沒有未結應收應付'));
  }

  const chips = h('div', { class: 'chips' }, [['', '全部'], ...KINDS].map(([k, l]) => h('button', { type: 'button', class: 'chip sm', 'aria-pressed': String(k === kind), onclick: (e) => { kind = k; chips.querySelectorAll('.chip').forEach((c) => c.setAttribute('aria-pressed', 'false')); e.currentTarget.setAttribute('aria-pressed', 'true'); load(); } }, l)));
  const done = h('label', { class: 'row' }, h('input', { type: 'checkbox', onchange: (e) => { showDone = e.target.checked; load(); } }), '顯示已結清／作廢');
  mount(el, financeTabs('/advances', ctx.can), h('div', { class: 'page-head' }, h('h2', null, '代墊、代收與訂金'), canPost ? h('button', { class: 'btn primary', onclick: () => createForm() }, icon('plus'), '新增款項') : null),
    h('div', { class: 'lobby-tools' }, chips, done), box, obBox);
  load();
}

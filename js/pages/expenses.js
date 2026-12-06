/**
 * 手動費用（§21.2）：不屬於贈品或採購的費用（例如聚餐、停車、文具），記入個人損益。
 * 分類來自預算分類設定；有對應預算會先檢查額度，超支需 Owner 授權並留下原因。
 */
import { h, mount, loading, errorState, empty, toast, confirmDanger, newKey, icon, dialog } from '../ui.js';
import { docsSection } from './view.js';
import { api } from '../api.js';
import { financeTabs, ntd, formDialog, monthPicker, thisMonth, todayStr, withOverrun, stateBadge } from '../finance-ui.js';

export const title = '費用';
export const perm = ['finance', 'read'];

export async function render(el, ctx) {
  const mp = monthPicker(thisMonth(), () => load());
  let cat = '';
  const box = h('div'); let categories = [];
  const canPost = ctx.can('finance', 'post');

  function createForm() {
    formDialog({ title: '記一筆費用', lead: '會計入本月個人損益，並占用同分類預算（若有設定）。',
      fields: [
        { name: 'category', label: '分類', type: 'chips', options: categories.map((c) => [c, c]), required: true },
        { name: 'amount', label: '金額（元）', type: 'number', min: 1, required: true },
        { name: 'occurred_on', label: '日期', type: 'date', required: true, value: todayStr() },
        { name: 'description', label: '說明', type: 'text', required: true },
        { name: 'customer_id', label: '關聯客戶（選填）', type: 'fk', ref: 'customers' }
      ],
      onSubmit: async (v) => {
        const p = { category: v.category, amount: v.amount, occurred_on: v.occurred_on, description: v.description };
        if (v.customer_id) p.customer_id = v.customer_id;
        const r = await withOverrun((extra, key) => api('expenses.create', { ...p, ...extra }, key), 'exp');
        if (r === undefined) throw new Error('已取消，未建立費用');
        toast(r && r.warning ? '已記錄（' + r.warning + '）' : '已記錄費用', 'ok'); load();
      } });
  }

  async function load() {
    mount(box, loading());
    let r;
    try { r = await api('expenses.list', { period: mp.value, category: cat || undefined }); } catch (e) { mount(box, errorState(e, load)); return; }
    categories = r.categories;
    const cats = Object.entries(r.by_category);
    mount(box,
      h('div', { class: 'grid cols-2-sm cols-3' }, h('div', { class: 'card' }, h('h3', null, mp.value + ' 手動費用'), h('div', { class: 'big' }, ntd(r.total))), ...cats.map(([k, v]) => h('div', { class: 'card' }, h('h3', null, k), h('div', { class: 'big' }, ntd(v))))),
      h('p', { class: 'meta' }, '贈品成本、採購、補貼等費用由各自流程自動入帳，不在此重複記錄。'),
      r.items.length ? h('div', { class: 'list' }, r.items.map((e) => h('div', { class: 'list-item' },
        h('div', { class: 'grow' }, h('div', { class: 'title' }, e.description), h('div', { class: 'meta' }, [e.display_no, e.category, e.occurred_on, e.customer].filter(Boolean).join('　')), e.cancel_reason ? h('div', { class: 'meta' }, '作廢原因：' + e.cancel_reason) : null),
        h('strong', null, ntd(e.amount)), e.state === 'CANCELLED' ? stateBadge('已作廢') : null,
        h('button', { class: 'btn ghost', type: 'button', 'aria-label': '收據與憑證：' + e.description, onclick: () => dialog({ title: '收據與憑證　' + (e.display_no || ''), body: docsSection('Expenses', e.expense_id, canPost, false, e.display_no || '費用'), actions: [] }) }, '收據'),
        canPost && e.state === 'ACTIVE' ? h('button', { class: 'btn ghost', onclick: async () => { const c = await confirmDanger({ title: '作廢費用', impact: '會以反向分錄沖銷並釋放預算占用，原紀錄保留。若該月已關帳，沖銷會轉列到第一個未關帳月份。', confirmText: '作廢', requireReason: true }); if (!c.ok) return;
          try { await api('expenses.cancel', { expense_id: e.expense_id, reason: c.reason }, newKey('ec')); toast('已作廢', 'ok'); load(); } catch (x) { toast(x.message, 'bad'); } } }, '作廢') : null)))
        : h('div', { class: 'state' }, h('p', null, '這個月還沒有手動費用'), canPost ? h('button', { class: 'btn primary', onclick: createForm }, icon('plus'), '記一筆費用') : null));
  }

  mount(el, financeTabs('/expenses', ctx.can), h('div', { class: 'page-head' }, h('h2', null, '費用'), mp.el, canPost ? h('button', { class: 'btn primary', onclick: createForm }, icon('plus'), '記一筆費用') : null), box);
  load();
}

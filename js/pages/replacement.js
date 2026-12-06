/**
 * 換車商機（§27）：依你設定的車齡門檻列出「已交車滿 N 年」的車主。
 * 只是提醒你可以主動關心；系統不預設換車週期，未設定門檻時不產生名單。
 */
import { h, mount, loading, errorState, empty, toast, newKey, busy, isMobile } from '../ui.js';
import { api } from '../api.js';
import { openTemplateDialog } from '../template-dialog.js';

export const title = '換車商機';
export const perm = ['customers', 'read'];

export async function render(el, ctx) {
  mount(el, loading());
  let r;
  try { r = await api('leads.replacement', { limit: 100 }); } catch (e) { mount(el, errorState(e, () => render(el, ctx))); return; }
  const head = h('div', { class: 'page-head' }, h('h1', null, '換車商機'));
  if (!r.configured) {
    mount(el, head, h('div', { class: 'notice' }, r.note), ctx.can('system', 'manage') ? h('a', { class: 'btn primary', href: '#/settings-crm' }, '到「客戶與商機規則」設定') : null);
    return;
  }
  const canWrite = ctx.can('customers', 'write');
  const createLead = (it, btn) => busy(btn, async () => {
    const key = newKey('lead');
    try {
      await api('entity.create', { type: 'leads', data: { customer_id: it.customer_id, variant_id: it.variant_id || undefined, stage: 'NEW', blocker: '換車評估（車齡 ' + it.years + ' 年）' }, idempotency_key: key }, key);
      toast('已建立商機，可到「商機與月底候選」跟進', 'ok'); render(el, ctx);
    } catch (e) { toast(e.message, 'bad'); }
  });
  const actions = (it) => h('div', { class: 'row' },
    h('a', { class: 'btn ghost sm', href: '#/view?type=customers&id=' + encodeURIComponent(it.customer_id) }, '客戶'),
    h('button', { class: 'btn ghost sm', type: 'button', onclick: () => openTemplateDialog({ customer_id: it.customer_id, customer_label: it.customer, vehicle_id: it.vehicle_id }) }, '訊息'),
    canWrite ? h('button', { class: 'btn sm', type: 'button', onclick: (e) => createLead(it, e.currentTarget) }, h('span', { class: 'lbl' }, '建立商機')) : null);
  const body = !r.items.length ? empty('目前沒有符合的車主。車齡門檻為 ' + r.min_years + ' 年；已有進行中商機或訂單的客戶（' + r.skipped_busy + ' 位）不列入。')
    : isMobile() ? h('div', { class: 'list' }, r.items.map((it) => h('div', { class: 'list-item' }, h('div', { class: 'grow' },
      h('div', { class: 'title' }, it.customer + '　' + (it.plate || '')), h('div', { class: 'meta' }, [it.vehicle, '車齡 ' + it.years + ' 年', it.insurance_end ? '保險到 ' + it.insurance_end : null, it.last_contact ? '上次聯絡 ' + it.last_contact : '尚無聯絡紀錄'].filter(Boolean).join('　')),
      actions(it))))) :
      h('div', { class: 'table-wrap' }, h('table', null, h('thead', null, h('tr', null, ['客戶', '車牌', '車型', '車齡（年）', '交車日', '保險到期', '上次聯絡', ''].map((t) => h('th', null, t)))),
        h('tbody', null, r.items.map((it) => h('tr', null, h('td', null, h('strong', null, it.customer)), h('td', null, it.plate || '—'), h('td', null, it.vehicle || '—'), h('td', null, String(it.years)),
          h('td', null, it.delivered_on), h('td', null, it.insurance_end || '—'), h('td', null, it.last_contact || '—'), h('td', null, actions(it)))))));
  mount(el, head, h('p', { class: 'meta' }, '車齡門檻 ' + r.min_years + ' 年（可在設定調整）　共 ' + r.total + ' 位' + (r.skipped_busy ? '　已排除進行中的客戶 ' + r.skipped_busy + ' 位' : '')), body, h('p', { class: 'meta' }, r.note));
}

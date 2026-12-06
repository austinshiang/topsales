/**
 * 訊息範本套用：選範本與客戶 → 用真實資料帶入欄位 → 複製。
 * 只產生文字，不會自動寄出；缺資料的欄位保留 {欄位} 原樣並提醒，不猜測。
 */
import { h, mount, dialog, toast, icon, empty } from './ui.js';
import { api } from './api.js';

export function openTemplateDialog({ customer_id = null, customer_label = '', template_id = null, vehicle_id = null } = {}) {
  const body = h('div', { class: 'stack' });
  const state = { customer_id, customer_label, template_id };
  const dlg = dialog({ title: '套用訊息範本', body, actions: [h('button', { class: 'btn', onclick: () => dlg.close() }, '關閉')] });

  async function step() {
    if (!state.template_id) return pickTemplate();
    if (!state.customer_id) return pickCustomer();
    return show();
  }

  async function pickTemplate() {
    mount(body, h('p', { class: 'meta' }, '載入範本…'));
    let r;
    try { r = await api('entity.list', { type: 'templates', page: 1, page_size: 50 }); } catch (e) { mount(body, h('p', { class: 'error' }, e.message)); return; }
    const items = r.items.filter((t) => t.active !== false);
    if (!items.length) { mount(body, empty('還沒有訊息範本。到「訊息範本」新增後，就能一鍵帶入客戶資料。')); return; }
    mount(body, h('p', { class: 'meta' }, '選一個範本'), h('div', { class: 'list' }, items.map((t) => h('button', { class: 'list-item entity-row', type: 'button',
      onclick: () => { state.template_id = t.template_id; step(); } }, h('div', { class: 'grow' }, h('div', { class: 'title' }, t.name), h('div', { class: 'meta' }, t.category || ''))))));
  }

  async function pickCustomer() {
    const q = h('input', { type: 'search', placeholder: '輸入客戶姓名、電話或車牌', 'aria-label': '搜尋客戶' });
    const res = h('div', { class: 'list' });
    let t = null;
    q.addEventListener('input', () => {
      clearTimeout(t);
      t = setTimeout(async () => {
        const v = q.value.trim(); if (v.length < 1) { mount(res); return; }
        try {
          const r = await api('entity.list', { type: 'customers', q: v, page: 1, page_size: 8 });
          mount(res, r.items.length ? r.items.map((c) => h('button', { class: 'list-item entity-row', type: 'button', onclick: () => { state.customer_id = c.customer_id; state.customer_label = c.name; step(); } },
            h('div', { class: 'grow' }, h('div', { class: 'title' }, c.name), h('div', { class: 'meta' }, c.phone || '')))) : h('p', { class: 'meta' }, '沒有符合的客戶'));
        } catch (e) { mount(res, h('p', { class: 'error' }, e.message)); }
      }, 250);
    });
    mount(body, h('p', { class: 'meta' }, '要傳給誰？'), q, res);
    q.focus();
  }

  async function show() {
    mount(body, h('p', { class: 'meta' }, '產生中…'));
    let r;
    try { r = await api('templates.render', { template_id: state.template_id, customer_id: state.customer_id, vehicle_id: vehicle_id || undefined }); }
    catch (e) { mount(body, h('p', { class: 'error' }, e.message)); return; }
    const ta = h('textarea', { rows: '8', 'aria-label': '訊息內容' }); ta.value = r.text;
    mount(body, h('p', { class: 'meta' }, r.name + '　→　' + (state.customer_label || '客戶')), ta,
      r.note ? h('div', { class: 'notice warn' }, r.note) : null,
      h('div', { class: 'row' },
        h('button', { class: 'btn primary', type: 'button', onclick: async () => {
          try { await navigator.clipboard.writeText(ta.value); toast('已複製，可貼到 LINE 或簡訊', 'ok'); } catch (_) { ta.select(); toast('請長按或按 Ctrl+C 複製', 'ok'); }
        } }, icon('check'), '複製'),
        h('button', { class: 'btn', type: 'button', onclick: () => { state.template_id = null; step(); } }, '換一個範本')),
      h('p', { class: 'meta' }, '內容可以直接修改後再複製；修改不會存回範本。'));
  }
  step();
}

/**
 * 個資管理（Owner）：保存期限、可檢視名單、匯出客戶資料（JSON）／客戶清單（CSV）、匿名化。
 * 匿名化不可還原；一定先預覽、輸入客戶編號確認、寫原因，並重新用 LINE 確認身分。
 * 保存期限由你依公司與法規自行設定，系統不預設。
 */
import { h, mount, loading, errorState, empty, toast, busy, downloadBlob, dialog } from '../ui.js';
import { api } from '../api.js';
import { formDialog, stateBadge } from '../finance-ui.js';

export const title = '個資管理';
export const perm = ['privacy', 'read'];

async function exportCustomer(id, name) {
  const r = await api('privacy.exportCustomer', { customer_id: id });
  downloadBlob(r.filename, r.mime, r.content); toast('已下載 ' + (name || '') + ' 的資料', 'ok');
}

async function anonymize(c, reload) {
  let pv;
  try { pv = await api('privacy.anonymizePreview', { customer_id: c.customer_id }); } catch (e) { toast(e.message, 'bad'); return; }
  const w = pv.will_clear, code = pv.display_no || pv.customer_id;
  if (pv.blockers.length) {
    const d = dialog({ title: '目前無法匿名化', body: h('div', { class: 'stack' }, h('p', null, pv.name + '還有進行中的事項：'), h('ul', null, pv.blockers.map((b) => h('li', null, b))), h('p', { class: 'meta' }, '處理完或結案後再回來。')),
      actions: [h('button', { class: 'btn', onclick: () => d.close() }, '知道了')] });
    return;
  }
  formDialog({ title: '匿名化：' + pv.name, submitText: '永久匿名化',
    lead: `會清除姓名、電話、LINE、地址等個資，以及 ${w.tags} 個標籤、${w.interaction_notes} 筆互動備註、${w.care_notes} 筆關懷備註、${w.events} 個行程、${w.documents} 份文件的關聯。${pv.will_keep}${pv.caveat}`,
    fields: [{ name: 'reason', label: '原因', type: 'text', required: true, hint: '例如：客戶來函要求刪除個資。' },
      { name: 'delete_documents', label: '附件文件', type: 'check', checkLabel: '同時刪除這位客戶的附件文件（' + w.documents + ' 份，Drive 檔案移到垃圾桶）' },
      { name: 'confirm_text', label: '請輸入客戶編號「' + code + '」確認', type: 'text', required: true }],
    onSubmit: async (v, key) => {
      if (v.confirm_text !== code) throw new Error('客戶編號不符');
      const r = await api('privacy.anonymize', { customer_id: c.customer_id, reason: v.reason, confirm_text: v.confirm_text, delete_documents: !!v.delete_documents, idempotency_key: key }, key);
      toast('已匿名化。' + r.caveat, 'ok'); reload();
    } });
}

function row(c, reload, canManage, blocked) {
  return h('div', { class: 'list-item', style: 'flex-wrap:wrap' },
    h('div', { class: 'grow' }, h('div', { class: 'title' }, c.name), h('div', { class: 'meta' }, (c.display_no || '') + '　最後往來 ' + c.last_activity + '（約 ' + c.idle_months + ' 個月）' + (c.retention_state === 'MERGED' ? '　已合併' : ''))),
    blocked ? h('div', { class: 'meta' }, '不能匿名化：' + c.blockers.join('；')) : null,
    canManage ? h('div', { class: 'row' }, h('button', { class: 'btn sm ghost', onclick: (e) => busy(e.currentTarget, async () => { try { await exportCustomer(c.customer_id, c.name); } catch (x) { toast(x.message, 'bad'); } }) }, '匯出資料'),
      !blocked ? h('button', { class: 'btn sm', onclick: () => anonymize(c, reload) }, '匿名化…') : null) : null);
}

export async function render(el, ctx) {
  const canManage = ctx.can('privacy', 'manage');
  const box = h('div', { class: 'stack' });
  async function load() {
    mount(box, loading());
    let st, cand;
    try { [st, cand] = await Promise.all([api('privacy.status', {}), api('privacy.candidates', {})]); } catch (e) { mount(box, errorState(e, load)); return; }
    mount(box,
      h('div', { class: 'grid cols-1 cols-2-md' },
        h('div', { class: 'card' }, h('h3', null, '保存期限'), h('div', { class: 'big' }, st.configured ? st.retention_months + ' 個月' : '尚未設定'), h('p', { class: 'meta' }, st.basis),
          h('a', { class: 'btn ghost', href: '#/settings-crm' }, '設定保存期限')),
        h('div', { class: 'card' }, h('h3', null, '目前狀況'), h('dl', { class: 'facts' }, h('dt', null, '客戶總數'), h('dd', null, st.customers), h('dt', null, '已匿名化'), h('dd', null, st.anonymized), h('dt', null, '已合併'), h('dd', null, st.merged)))),
      canManage ? h('section', null, h('h3', null, '匯出與依要求處理'), h('p', { class: 'meta' }, '客戶要求查閱自己的資料，或要求刪除時使用。匯出前需用 LINE 重新確認身分。'),
        h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => formDialog({ title: '匯出客戶資料', lead: '產生這位客戶的完整資料（JSON），不含內部成本與帳務金額以外的內部欄位。', submitText: '匯出',
          fields: [{ name: 'customer', label: '客戶', type: 'fk', ref: 'customers', required: true }], onSubmit: async (v) => { await exportCustomer(v.customer); } }) }, '匯出單一客戶'),
        h('button', { class: 'btn', onclick: () => formDialog({ title: '匯出客戶清單', lead: '客戶清單 CSV（Excel 可直接開啟）；內容含個資，請妥善保管。', submitText: '匯出',
          fields: [], onSubmit: async () => { const r = await api('privacy.exportList', {}); downloadBlob(r.filename, r.mime, r.content); toast('已匯出 ' + r.rows + ' 位客戶', 'ok'); } }) }, '匯出客戶清單 CSV'),
        h('button', { class: 'btn ghost', onclick: () => formDialog({ title: '依要求匿名化', submitText: '下一步', fields: [{ name: 'customer', label: '客戶', type: 'fk', ref: 'customers', required: true }],
          onSubmit: async (v) => { anonymize({ customer_id: v.customer }, load); } }) }, '依要求匿名化…'))) : null,
      h('section', null, h('h3', null, '可檢視名單（' + cand.items.length + '）'), h('p', { class: 'meta' }, cand.note || ''),
        cand.items.length ? h('div', { class: 'list' }, cand.items.map((c) => row(c, load, canManage, false))) : empty(st.configured ? '沒有超過保存期限的客戶' : '設定保存期限後才會列出')),
      cand.blocked.length ? h('section', null, h('h3', null, '超過期限但有進行中事項（' + cand.blocked.length + '）'), h('div', { class: 'list' }, cand.blocked.map((c) => row(c, load, canManage, true)))) : null,
      h('p', { class: 'meta' }, '匿名化會清除個資但保留交易與帳務（已去識別）。備份中仍有原資料，直到你清除舊備份；Drive 檔案刪除是盡力而為。'));
  }
  mount(el, h('div', { class: 'page-head' }, h('h2', null, '個資管理')), box);
  load();
}

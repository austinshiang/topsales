/**
 * 交車 SOP（§15）：範本管理；訂單頁的交車檢核板（deliveryBoard）。
 */
import { h, mount, loading, errorState, toast, dialog, newKey, busy, icon } from '../ui.js';
import { api } from '../api.js';
import { openForm } from '../forms.js';
import { openIssueForm, STATE as GSTATE } from './gifts.js';

export const title = '交車 SOP';
const REQ = { REQUIRED: '必須', OPTIONAL: '選配', NA: '不適用' };
const TSTATE = { DONE: ['完成', 'ok'], OPEN: ['未完成', ''], NA: ['不適用', ''], EXCEPTION_PENDING: ['例外待核准', 'warn'], EXCEPTION_APPROVED: ['例外已核准', 'warn'] };
const CSTATE = { OPEN: ['未完成', 'warn'], RESERVED: ['已預留', ''], FULFILLED: ['已兌現', 'ok'], CANCELLED: ['取消', ''] };

function templateForm(t, onSaved) {
  t = t || {};
  const rows = (t.items || [{ title: '', requirement: 'REQUIRED' }]).map((x) => Object.assign({}, x));
  const name = h('input', { id: 'dt-name', maxlength: '60', value: t.name || '', placeholder: '例如：一般交車流程' });
  const def = h('input', { type: 'checkbox', id: 'dt-def', checked: t.is_default ? true : null });
  const box = h('div', { class: 'stack' });
  const draw = () => mount(box, rows.map((r, i) => {
    const title = h('input', { value: r.title, maxlength: '80', 'aria-label': '第 ' + (i + 1) + ' 項名稱' });
    title.addEventListener('input', () => { r.title = title.value; });
    const req = h('div', { class: 'chips' }, Object.entries(REQ).map(([k, l]) => { const b = h('button', { type: 'button', class: 'chip sm', 'aria-pressed': String(r.requirement === k), onclick: () => { r.requirement = k; req.querySelectorAll('.chip').forEach((c) => c.setAttribute('aria-pressed', String(c === b))); } }, l); return b; }));
    const att = h('input', { type: 'checkbox', checked: r.needs_attachment ? true : null, 'aria-label': '需附照片或文件' });
    att.addEventListener('change', () => { r.needs_attachment = att.checked; });
    return h('div', { class: 'tpl-row' }, h('div', { class: 'row' }, h('span', { class: 'meta' }, String(i + 1)), title,
      h('button', { type: 'button', class: 'btn ghost sm', disabled: i === 0 ? true : null, onclick: () => { [rows[i - 1], rows[i]] = [rows[i], rows[i - 1]]; draw(); }, 'aria-label': '上移' }, '↑'),
      h('button', { type: 'button', class: 'btn ghost sm', onclick: () => { rows.splice(i, 1); draw(); } }, '刪除')),
      h('div', { class: 'row' }, req, h('label', { class: 'check' }, att, ' 需附照片／文件')));
  }));
  draw();
  const err = h('div', { class: 'err', role: 'alert' });
  const key = newKey('dtpl');
  const save = h('button', { class: 'btn primary', onclick: () => busy(save, async () => {
    err.textContent = '';
    try { await api('delivery.saveTemplate', { template_id: t.template_id, name: name.value.trim(), is_default: def.checked, items: rows.filter((r) => r.title.trim()), expected_row_version: t.row_version }, key); toast('已儲存範本', 'ok'); d.close(); onSaved(); }
    catch (e) { err.textContent = e.message; }
  }) }, h('span', { class: 'lbl' }, '儲存'));
  const d = dialog({ title: t.template_id ? '編輯交車範本' : '新增交車範本', drawer: true, body: h('div', { class: 'stack' },
    h('div', { class: 'field' }, h('label', { for: 'dt-name', class: 'req' }, '範本名稱'), name), h('label', { class: 'check' }, def, ' 設為預設範本（新訂單套用）'),
    h('div', { class: 'field' }, h('label', null, '項目'), box, h('button', { type: 'button', class: 'btn ghost', onclick: () => { rows.push({ title: '', requirement: 'OPTIONAL' }); draw(); } }, icon('plus'), '新增項目')),
    h('p', { class: 'meta' }, '已套用到訂單的項目不會因修改範本而改變。'), err),
    actions: [h('button', { class: 'btn ghost', onclick: () => d.close() }, '取消'), save] });
}

export async function render(el, ctx) {
  const reload = () => render(el, ctx);
  const canManage = ctx.can('rules', 'manage');
  mount(el, loading());
  let list;
  try { list = await api('delivery.templates'); } catch (e) { mount(el, errorState(e, reload)); return; }
  mount(el, h('div', { class: 'page-head' }, h('h2', null, '交車 SOP'), canManage ? h('button', { class: 'btn primary', onclick: () => templateForm(null, reload) }, icon('plus'), '新增範本') : null),
    h('p', { class: 'meta' }, '範本套用到訂單後成為交車檢核表；「必須」項目未完成（或例外未核准）不能標記交車。'),
    list.length ? h('div', { class: 'list' }, list.map((t) => h('div', { class: 'list-item' },
      h('div', { class: 'grow' }, h('div', { class: 'title' }, t.name, t.is_default ? h('span', { class: 'badge ok', style: 'margin-left:8px' }, '預設') : null),
        h('div', { class: 'meta' }, t.items.length + ' 項　必須 ' + t.items.filter((i) => i.requirement === 'REQUIRED').length + ' 項'), h('div', { class: 'meta' }, t.items.map((i) => i.title).join('、'))),
      canManage ? h('button', { class: 'btn ghost sm', onclick: () => templateForm(t, reload) }, '編輯') : null)))
      : h('div', { class: 'state' }, h('p', null, '還沒有交車範本。'), canManage ? h('button', { class: 'btn', onclick: async (e) => busy(e.currentTarget, async () => { try { await api('delivery.loadSuggested', {}, newKey('dsug')); toast('已建立建議範本，可再依公司流程調整', 'ok'); reload(); } catch (x) { toast(x.message, 'bad'); } }) }, h('span', { class: 'lbl' }, '載入規格建議範本（12 項）')) : null));
}

/** 訂單頁的交車檢核板 */
export function deliveryBoard(order, ctx, onChange) {
  const box = h('section', { class: 'dv-board' }, h('h3', null, '交車檢核'), loading());
  const canWrite = ctx.can('customers', 'write') && order.state !== 'CANCELLED' && order.state !== 'DELIVERED';
  async function load() {
    let b;
    try { b = await api('delivery.board', { order_id: order.order_id }); } catch (e) { mount(box, h('h3', null, '交車檢核'), h('p', { class: 'meta' }, e.message)); return; }
    const pct = b.summary.total ? Math.round(b.summary.done / b.summary.total * 100) : 0;
    const task = (t) => {
      const [label, cls] = TSTATE[t.state];
      const fileId = 'dv-f-' + t.task_id;
      const file = h('input', { type: 'file', class: 'sr-only', id: fileId, accept: 'image/*,application/pdf' });
      file.addEventListener('change', async () => {
        const f = file.files[0]; if (!f) return;
        if (f.size > 8 * 1024 * 1024) { toast('單檔上限 8MB', 'bad'); return; }
        const base64 = await new Promise((res, rej) => { const rd = new FileReader(); rd.onload = () => res(String(rd.result).split(',')[1]); rd.onerror = rej; rd.readAsDataURL(f); });
        const k = newKey('dvup');
        try { await api('documents.upload', { entity_type: 'DeliveryTasks', entity_id: t.task_id, filename: f.name, mime: f.type || 'application/octet-stream', base64, kind: '交車', idempotency_key: k }, k); toast('已上傳', 'ok'); load(); }
        catch (e) { toast(e.message, 'bad'); }
      });
      return h('div', { class: 'dv-task ' + t.state.toLowerCase() },
        canWrite && t.required !== 'NA' ? h('button', { class: 'dv-check', 'aria-pressed': String(t.state === 'DONE'), 'aria-label': (t.state === 'DONE' ? '取消完成：' : '完成：') + t.title, onclick: async (e) => busy(e.currentTarget, async () => {
          try { await api('delivery.updateTask', { task_id: t.task_id, done: t.state !== 'DONE', expected_row_version: t.row_version }, newKey('dvt')); load(); onChange && onChange(); } catch (x) { toast(x.message, 'bad'); }
        }) }) : h('span', { class: 'dv-check static', 'aria-hidden': 'true' }),
        h('div', { class: 'grow' }, h('div', { class: 'title' }, t.title, ' ', h('small', { class: 'meta' }, REQ[t.required])),
          h('div', { class: 'meta' }, [t.done_at ? '完成 ' + t.done_at.slice(5, 16).replace('T', ' ') + (t.done_by_label ? '　' + t.done_by_label : '') : null, t.needs_attachment ? '附件 ' + t.attachments + (t.attachments ? '' : '（必須）') : (t.attachments ? '附件 ' + t.attachments : null), t.exception_reason ? '例外：' + t.exception_reason : null].filter(Boolean).join('　'))),
        h('span', { class: 'badge ' + cls }, label),
        canWrite ? h('div', { class: 'row' }, h('label', { class: 'btn ghost sm', for: fileId }, '附件'), file,
          t.required === 'REQUIRED' && t.state === 'OPEN' ? h('button', { class: 'btn ghost sm', onclick: () => exceptionDialog(t) }, '例外') : null,
          t.state === 'EXCEPTION_PENDING' && b.can_approve ? h('button', { class: 'btn sm', onclick: async (e) => busy(e.currentTarget, async () => { try { await api('delivery.approve', { task_id: t.task_id, expected_row_version: t.row_version }, newKey('dva')); toast('已核准例外', 'ok'); load(); } catch (x) { toast(x.message, 'bad'); } }) }, h('span', { class: 'lbl' }, '核准')) : null) : null);
    };
    function exceptionDialog(t) {
      const reason = h('input', { id: 'dv-reason', maxlength: '300', placeholder: '例如：保險公司系統延遲，次日補上' });
      const err = h('div', { class: 'err' });
      const btn = h('button', { class: 'btn primary', onclick: () => busy(btn, async () => {
        try { const r = await api('delivery.exception', { task_id: t.task_id, reason: reason.value.trim(), expected_row_version: t.row_version }, newKey('dve')); toast(r.state === 'EXCEPTION_APPROVED' ? '已記錄並核准例外' : '已送出，等待核准', 'ok'); d.close(); load(); } catch (e) { err.textContent = e.message; }
      }) }, h('span', { class: 'lbl' }, '送出'));
      const d = dialog({ title: '例外：' + t.title, body: h('div', { class: 'stack' }, h('div', { class: 'field' }, h('label', { for: 'dv-reason', class: 'req' }, '原因'), reason), h('p', { class: 'meta' }, '必要項目的例外需由具規則管理權限的人核准，並保留原因。'), err),
        actions: [h('button', { class: 'btn ghost', onclick: () => d.close() }, '取消'), btn] });
    }
    const addTask = () => {
      const t = h('input', { id: 'dv-new', maxlength: '80', placeholder: '例如：客戶指定交車禮車貼' });
      const btn = h('button', { class: 'btn primary', onclick: () => busy(btn, async () => { try { await api('delivery.addTask', { order_id: order.order_id, title: t.value.trim(), required: 'OPTIONAL' }, newKey('dvadd')); d.close(); load(); } catch (e) { toast(e.message, 'bad'); } }) }, h('span', { class: 'lbl' }, '新增'));
      const d = dialog({ title: '新增交車項目', body: h('div', { class: 'field' }, h('label', { for: 'dv-new' }, '項目'), t), actions: [h('button', { class: 'btn ghost', onclick: () => d.close() }, '取消'), btn] });
    };
    mount(box, h('div', { class: 'row' }, h('h3', { class: 'spacer' }, '交車檢核'), b.tasks.length ? h('span', { class: 'meta' }, b.summary.done + ' / ' + b.summary.total + ' 完成') : null),
      b.tasks.length ? h('div', { class: 'dv-progress', role: 'progressbar', 'aria-valuenow': String(pct), 'aria-valuemin': '0', 'aria-valuemax': '100' }, h('span', { style: 'width:' + pct + '%' })) : null,
      !b.tasks.length ? h('div', { class: 'stack' }, h('p', { class: 'meta' }, '尚未套用交車範本。'), canWrite ? h('button', { class: 'btn', onclick: async (e) => busy(e.currentTarget, async () => { try { await api('delivery.apply', { order_id: order.order_id }, newKey('dvap')); load(); } catch (x) { toast(x.message, 'bad'); } }) }, h('span', { class: 'lbl' }, '套用預設交車範本')) : null)
        : h('div', { class: 'dv-list' }, b.tasks.map(task)),
      b.tasks.length ? (b.summary.ready ? h('div', { class: 'notice' }, '必要項目已完成，可以標記交車') : h('div', { class: 'notice warn' }, '還有 ' + b.summary.required_open + ' 項必要項目未完成' + (b.summary.pending_exceptions ? '（' + b.summary.pending_exceptions + ' 項例外待核准）' : ''))) : null,
      canWrite && b.tasks.length ? h('button', { class: 'btn ghost', onclick: addTask }, icon('plus'), '新增項目') : null,
      h('div', { class: 'row', style: 'margin-top:16px' }, h('h3', { class: 'spacer' }, '承諾事項'),
        ctx.can('customers', 'write') ? h('button', { class: 'btn ghost sm', onclick: () => openForm('commitments', { prefill: { customer_id: order.customer_id, order_id: order.order_id, vehicle_id: order.vehicle_id, _labels: { customer_id: order._labels.customer_id } }, onSaved: load }) }, icon('plus'), '新增承諾') : null),
      b.commitments.length ? h('div', { class: 'list' }, b.commitments.map((c) => h('div', { class: 'list-item' },
        h('div', { class: 'grow' }, h('div', { class: 'title' }, c.content), h('div', { class: 'meta' }, [c.due_date ? '期限 ' + c.due_date : null, c.estimated_cost ? '估計成本 ' + c.estimated_cost.toLocaleString('zh-TW') : null, c.gift ? '贈品 ' + c.gift.display_no + '（' + GSTATE[c.gift.state][0] + '）' : null].filter(Boolean).join('　'))),
        h('span', { class: 'badge ' + CSTATE[c.state][1] }, CSTATE[c.state][0]),
        c.state === 'OPEN' && !c.gift && ctx.can('gifts', 'issue') ? h('button', { class: 'btn ghost sm', onclick: () => openIssueForm({ customer_id: order.customer_id, customer_label: order._labels.customer_id, order_id: order.order_id, commitment_id: c.commitment_id }, () => load()) }, '領用贈品') : null)))
        : h('p', { class: 'meta' }, '沒有承諾事項'));
  }
  load();
  return box;
}

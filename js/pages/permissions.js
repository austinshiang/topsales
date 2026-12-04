/**
 * 角色權限矩陣（Owner）。鎖定項目（system.manage、backup.*）不可授與其他角色；後端同樣強制。
 */
import { h, mount, loading, errorState, toast, confirmDanger, newKey } from '../ui.js';
import { api } from '../api.js';

export const title = '角色權限';
export const perm = ['system', 'manage'];

const SCOPE_LABEL = { all: '全域', own: '自己', assigned: '自己或分派', grant: '未授權（需開啟）', none: '禁止' };
const RES_LABEL = { customers: '客戶／車輛', catalog: '車型與公開優惠', quotes: '報價／行程', internal_pricing: '內部底價及個人利潤', gifts: '贈品領用及採購',
  rules: '獎金規則／優惠設定', finance: '財務入帳及月結', documents: '私有文件', audit: '稽核', backup: '備份／復原', system: '角色及系統設定' };
const ACT_LABEL = { read: '讀取', write: '寫入', issue: '領用', purchase: '採購', approve: '核准', manage: '管理', post: '入帳', reconcile: '對帳', close: '月結', export: '匯出', create: '建立', restore: '復原' };

export async function render(el, ctx) {
  const reload = () => render(el, ctx);
  mount(el, loading());
  let m;
  try { m = await api('permissions.matrix'); } catch (e) { mount(el, errorState(e, reload)); return; }
  const roles = m.roles.filter((r) => r.id !== 'OWNER');
  const keys = [...new Set(m.rows.map((r) => r.resource + '|' + r.action))];
  const locked = new Set(m.locked);
  const cell = (role, key) => {
    const row = m.rows.find((r) => r.role_id === role && r.resource + '|' + r.action === key);
    if (!row) return h('td', null, '—');
    const isLocked = locked.has(key);
    const sel = h('select', { 'aria-label': `${role} ${key}`, disabled: isLocked || null }, m.scopes.map((s) => h('option', { value: s, selected: s === row.scope || null }, SCOPE_LABEL[s])));
    sel.addEventListener('change', async () => {
      const c = await confirmDanger({ title: '變更權限', impact: `${role}：${RES_LABEL[row.resource]}／${ACT_LABEL[row.action]} → ${SCOPE_LABEL[sel.value]}。此角色所有帳號需重新登入。`, confirmText: '確認', requireReason: true, danger: false });
      if (!c.ok) { sel.value = row.scope; return; }
      try { await api('permissions.update', { permission_id: row.permission_id, scope: sel.value, reason: c.reason, expected_row_version: row.row_version }, newKey('perm')); toast('已更新', 'ok'); reload(); }
      catch (e) { toast(e.message, 'bad'); sel.value = row.scope; }
    });
    return h('td', null, sel, isLocked ? h('div', { class: 'meta' }, '僅限 Owner') : null);
  };
  mount(el,
    h('div', { class: 'page-head' }, h('h2', null, '角色權限矩陣')),
    h('div', { class: 'notice' }, 'Owner 擁有全部權限且不可修改。「未授權」代表預設關閉，需由 Owner 明確開啟。前端隱藏不是授權；每次讀寫皆由後端檢查。'),
    h('div', { class: 'table-wrap', style: 'margin-top:12px' }, h('table', null,
      h('thead', null, h('tr', null, h('th', null, '功能'), roles.map((r) => h('th', null, r.name)))),
      h('tbody', null, keys.map((k) => {
        const [res, act] = k.split('|');
        return h('tr', null, h('th', { scope: 'row' }, RES_LABEL[res] + '／' + ACT_LABEL[act]), roles.map((r) => cell(r.id, k)));
      })))));
}

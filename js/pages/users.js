/**
 * 帳號與邀請（Owner）：邀請碼、角色、停權、撤銷登入。
 */
import { h, mount, icon, loading, errorState, toast, dialog, confirmDanger, fmtDateTime, newKey, busy, empty } from '../ui.js';
import { api } from '../api.js';

export const title = '帳號與邀請';
export const perm = ['system', 'manage'];

const ROLES = [['OWNER', 'Owner'], ['SALES', '業務'], ['ASSISTANT', '助理'], ['FINANCE', '財務協作者'], ['READONLY', '唯讀']];
const roleName = (r) => (ROLES.find((x) => x[0] === r) || [r, r])[1];

function chips(options, value, onChange) {
  const wrap = h('div', { class: 'chips', role: 'group' });
  options.forEach(([v, label]) => {
    const b = h('button', { class: 'chip', type: 'button', 'aria-pressed': String(v === value), onclick: () => {
      wrap.querySelectorAll('.chip').forEach((c) => c.setAttribute('aria-pressed', 'false'));
      b.setAttribute('aria-pressed', 'true'); onChange(v);
    } }, label);
    wrap.appendChild(b);
  });
  return wrap;
}

function inviteDialog(reload) {
  let role = 'SALES';
  const hours = h('input', { id: 'inv-h', type: 'number', inputmode: 'numeric', min: '1', max: '336', value: '72' });
  const uses = h('input', { id: 'inv-u', type: 'number', inputmode: 'numeric', min: '1', max: '20', value: '1' });
  const aliasHint = h('input', { id: 'inv-a', maxlength: '40' });
  const key = newKey('invite');
  const btn = h('button', { class: 'btn primary', onclick: () => busy(btn, async () => {
    try {
      const r = await api('invites.create', { role, hours: Number(hours.value), max_uses: Number(uses.value), alias_hint: aliasHint.value.trim() || undefined }, key);
      const out = r.replayed ? r.data : r;
      d.close();
      const show = dialog({ title: '邀請碼（只顯示這一次）', body: h('div', { class: 'stack' },
        h('div', { class: 'code' }, out.code),
        h('p', { class: 'meta' }, `角色：${roleName(out.role)}；到期：${fmtDateTime(out.expires_at)}；可用次數：${out.max_uses}`),
        h('div', { class: 'notice warn' }, '請以私訊交給對方，勿貼在群組。關閉後無法再次查看，只能撤銷並重發。')),
        actions: [h('button', { class: 'btn', onclick: async () => { try { await navigator.clipboard.writeText(out.code); toast('已複製', 'ok'); } catch (e) { toast('無法複製，請手動選取', 'bad'); } } }, '複製'),
          h('button', { class: 'btn primary', onclick: () => show.close() }, '完成')] });
      reload();
    } catch (e) { toast(e.message, 'bad'); }
  }) }, h('span', { class: 'lbl' }, '建立邀請碼'));
  const d = dialog({ title: '新增邀請', body: h('div', { class: 'stack' },
    h('div', { class: 'field' }, h('label', null, '角色'), chips(ROLES, role, (v) => { role = v; })),
    h('div', { class: 'grid cols-2' },
      h('div', { class: 'field' }, h('label', { for: 'inv-h' }, '有效時數'), hours),
      h('div', { class: 'field' }, h('label', { for: 'inv-u' }, '可使用次數'), uses)),
    h('div', { class: 'field' }, h('label', { for: 'inv-a' }, '名稱提示（選填）'), aliasHint)),
  actions: [h('button', { class: 'btn ghost', onclick: () => d.close() }, '取消'), btn] });
}

function editUser(u, reload) {
  let role = u.role;
  const alias = h('input', { id: 'u-alias', maxlength: '40', value: u.alias });
  const key = newKey('user');
  const save = h('button', { class: 'btn primary', onclick: () => busy(save, async () => {
    const payload = { user_id: u.user_id, expected_row_version: u.row_version };
    if (alias.value.trim() !== u.alias) payload.alias = alias.value.trim();
    if (role !== u.role) {
      const c = await confirmDanger({ title: '變更角色', impact: `${u.alias}：${roleName(u.role)} → ${roleName(role)}；該帳號所有登入會立即失效。`, confirmText: '確認變更', requireReason: true, danger: false });
      if (!c.ok) return;
      payload.role = role; payload.reason = c.reason;
    }
    try { await api('users.update', payload, key); toast('已儲存', 'ok'); d.close(); reload(); } catch (e) { toast(e.message, 'bad'); }
  }) }, h('span', { class: 'lbl' }, '儲存'));
  const d = dialog({ title: '編輯帳號', drawer: true, body: h('div', { class: 'stack' },
    h('div', { class: 'field' }, h('label', { for: 'u-alias' }, '別名'), alias),
    h('div', { class: 'field' }, h('label', null, '角色'), chips(ROLES, role, (v) => { role = v; })),
    h('p', { class: 'meta' }, '最後登入：' + fmtDateTime(u.last_login))),
  actions: [h('button', { class: 'btn ghost', onclick: () => d.close() }, '取消'), save] });
}

async function toggleEnabled(u, reload) {
  const disabling = u.enabled;
  const c = await confirmDanger({ title: disabling ? '停權帳號' : '恢復帳號', impact: disabling ? `${u.alias} 將無法登入，所有登入立即失效；歷史操作紀錄保留。` : `${u.alias} 將可再次登入。`,
    confirmText: disabling ? '停權' : '恢復', requireReason: true, danger: disabling });
  if (!c.ok) return;
  try { await api('users.update', { user_id: u.user_id, enabled: !u.enabled, reason: c.reason, expected_row_version: u.row_version }, newKey('user')); toast('已更新', 'ok'); reload(); }
  catch (e) { toast(e.message, 'bad'); }
}

async function revoke(u, reload) {
  const c = await confirmDanger({ title: '撤銷所有登入', impact: `${u.alias} 的所有裝置需重新登入。`, confirmText: '撤銷', requireReason: true });
  if (!c.ok) return;
  try { const r = await api('users.revokeSessions', { user_id: u.user_id, reason: c.reason }, newKey('revoke')); toast(`已撤銷 ${r.sessions_revoked} 個登入`, 'ok'); reload(); }
  catch (e) { toast(e.message, 'bad'); }
}

export async function render(el, ctx) {
  const reload = () => render(el, ctx);
  mount(el, loading());
  let users, invites;
  try { [users, invites] = await Promise.all([api('users.list'), api('invites.list')]); } catch (e) { mount(el, errorState(e, reload)); return; }
  const me = ctx.state.me.user.user_id;
  const userItems = users.map((u) => h('div', { class: 'list-item' },
    h('div', { class: 'grow' }, h('div', { class: 'title' }, u.alias, u.user_id === me ? '（我）' : ''),
      h('div', { class: 'meta' }, roleName(u.role), '｜', u.enabled ? '啟用' : '已停權', '｜最後登入 ', fmtDateTime(u.last_login))),
    u.user_id === me ? null : h('div', { class: 'row' },
      h('button', { class: 'btn', onclick: () => editUser(u, reload) }, '編輯'),
      h('button', { class: 'btn', onclick: () => revoke(u, reload) }, '撤銷登入'),
      h('button', { class: 'btn ' + (u.enabled ? 'danger' : ''), onclick: () => toggleEnabled(u, reload) }, u.enabled ? '停權' : '恢復'))));
  const now = new Date().toISOString();
  const inviteItems = invites.map((i) => {
    const st = i.revoked_at ? '已撤銷' : i.used_count >= i.max_uses ? '已用完' : i.expires_at < now ? '已過期' : '有效';
    return h('div', { class: 'list-item' },
      h('div', { class: 'grow' }, h('div', { class: 'title' }, roleName(i.role), i.alias_hint ? '｜' + i.alias_hint : ''),
        h('div', { class: 'meta' }, `${st}｜使用 ${i.used_count}/${i.max_uses}｜到期 ${fmtDateTime(i.expires_at)}`)),
      st === '有效' ? h('button', { class: 'btn', onclick: async () => {
        const c = await confirmDanger({ title: '撤銷邀請碼', impact: '此邀請碼將立即失效。', confirmText: '撤銷' });
        if (!c.ok) return;
        try { await api('invites.revoke', { invite_id: i.invite_id, expected_row_version: i.row_version }, newKey('inv-revoke')); toast('已撤銷', 'ok'); reload(); } catch (e) { toast(e.message, 'bad'); }
      } }, '撤銷') : null);
  });
  mount(el,
    h('div', { class: 'page-head' }, h('h2', null, '帳號'), h('button', { class: 'btn primary', onclick: () => inviteDialog(reload) }, icon('plus'), '新增邀請')),
    h('div', { class: 'split' },
      h('section', null, h('h3', null, '使用者'), h('div', { class: 'list' }, userItems.length ? userItems : empty())),
      h('section', null, h('h3', null, '邀請碼'), h('div', { class: 'list' }, inviteItems.length ? inviteItems : empty('尚無邀請碼')))));
}

import { h, mount, toast, newKey } from '../ui.js';
import { api, setDisplayMode } from '../api.js';
import { Session, loadLiff } from '../auth.js';
import { CONFIG } from '../config.js';

export const title = '我的帳號';
const ROLE = { OWNER: 'Owner', SALES: '業務', ASSISTANT: '助理', FINANCE: '財務協作者', READONLY: '唯讀' };

export async function render(el, { state }) {
  const u = state.me.user;
  const modeSel = h('select', { id: 'dmode' }, h('option', { value: '' }, '一般（依權限）'), h('option', { value: 'customer' }, '客戶展示模式'));
  modeSel.value = sessionStorage.getItem('sos.displayMode') || '';
  modeSel.addEventListener('change', () => { sessionStorage.setItem('sos.displayMode', modeSel.value); setDisplayMode(modeSel.value); toast(modeSel.value ? '已啟用客戶展示模式（後端會移除內部欄位）' : '已恢復一般模式'); });
  mount(el, h('div', { class: 'page-head' }, h('h2', null, '我的帳號')),
    h('div', { class: 'card stack' },
      h('div', null, h('strong', null, u.alias), '｜', ROLE[u.role] || u.role),
      h('div', { class: 'meta' }, '登入有效至：' + new Date(state.me.session_expires_at).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' })),
      h('div', { class: 'field' }, h('label', { for: 'dmode' }, '顯示模式'), modeSel, h('div', { class: 'hint' }, '客戶展示模式由後端過濾內部底價、成本與利潤；前端無法取回這些欄位。')),
      h('button', { class: 'btn danger', onclick: async () => {
        try { await api('auth.logout', {}, newKey('logout')); } catch (e) { /* 仍清除本機 */ }
        Session.clear(); sessionStorage.removeItem('sos.displayMode');
        try { const liff = await loadLiff(); if (liff.isInClient()) { liff.closeWindow(); return; } if (liff.isLoggedIn()) liff.logout(); } catch (e) { /* 忽略 */ }
        location.replace('./');
      } }, '登出'),
      h('p', { class: 'meta' }, '版本 ' + CONFIG.APP_VERSION)));
}

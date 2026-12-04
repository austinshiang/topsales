/**
 * 首頁（Stage 1）：只顯示已實作模組的真實資料（系統健康、備份、稽核、通知），
 * 經營 KPI 區塊明確標示「待模組上線」，不顯示假數字。
 */
import { h, mount, icon, loading, errorState, badgeForState, fmtDateTime } from '../ui.js';
import { api } from '../api.js';

export const title = '首頁';

function kpi(label, value, sub, href, ic, tone) {
  const inner = [h('h3', null, icon(ic), label), h('div', { class: 'big', style: tone ? `color:var(--c-${tone})` : null }, value), sub ? h('div', { class: 'meta' }, sub) : null];
  return href ? h('a', { class: 'card clickable', href, style: 'text-decoration:none;color:inherit' }, inner) : h('div', { class: 'card' }, inner);
}

const PLANNED = [
  ['經營總覽', '台數、目標、認列、預估／確認淨利、實際現金流', 'finance'],
  ['台數獎金', '當前級距、下一門檻、下一台增量', 'bonus'],
  ['預算', '已支付、未支付承諾、可用額度', 'budget'],
  ['待收待付', '公司獎金、返佣、代墊、贈品月結', 'finance'],
  ['贈品中心', '低庫存、缺貨、預留、待補貨', 'gifts'],
  ['今日工作', '行程、追蹤、生日、保險、交車', 'calendar'],
  ['商機', '洽談中、月底可能認列', 'leads']
];

export async function render(el, { state, can }) {
  mount(el, loading());
  let d;
  try { d = await api('dashboard.summary'); } catch (e) { mount(el, errorState(e, () => render(el, { state, can }))); return; }
  const cards = [];
  if (d.backup) {
    const last = d.backup.last;
    cards.push(kpi('最近備份', last ? fmtDateTime(last.created_at) : '尚無備份', last ? null : '請立即建立第一份備份', '#/backup', 'archive', last ? null : 'loss'));
    cards.push(h('a', { class: 'card clickable', href: '#/backup', style: 'text-decoration:none;color:inherit' },
      h('h3', null, icon('shield'), '備份狀態'), last ? badgeForState(last.state) : h('span', { class: 'badge bad' }, '無'),
      h('div', { class: 'meta' }, '最近已驗證：' + (d.backup.last_verified ? fmtDateTime(d.backup.last_verified.created_at) : '無')),
      d.backup.failed_recent ? h('div', { class: 'meta', style: 'color:var(--c-loss)' }, `近 14 份中 ${d.backup.failed_recent} 份失敗`) : null));
  }
  cards.push(kpi('未讀通知', String(d.notifications_unread), null, '#/notifications', 'bell'));
  if (d.users) cards.push(kpi('啟用帳號', String(d.users.active), null, '#/users', 'users'));
  if (d.audit_24h) cards.push(kpi('24 小時拒絕／失敗', `${d.audit_24h.denied} / ${d.audit_24h.failed}`, '登入拒絕、權限拒絕、操作失敗', '#/audit', 'alert', (d.audit_24h.denied + d.audit_24h.failed) ? 'warn' : null));
  if (d.pending_operations !== undefined) cards.push(kpi('待處理操作', String(d.pending_operations), '中斷或需人工確認的寫入', '#/backup', 'refresh', d.pending_operations ? 'loss' : null));
  if (d.maintenance) cards.unshift(h('div', { class: 'notice warn', role: 'alert' }, '系統維護模式中：暫停寫入、通知與排程'));

  mount(el,
    h('div', { class: 'page-head' }, h('h2', null, '經營主頁'), h('span', { class: 'meta' }, '資料時間 ' + fmtDateTime(d.generated_at))),
    h('section', { 'aria-labelledby': 'sys-h' }, h('h3', { id: 'sys-h', class: 'sr-only' }, '系統狀態'), h('div', { class: 'grid cols-2-sm cols-3 cols-4' }, cards)),
    h('section', { class: 'stack', style: 'margin-top:24px', 'aria-labelledby': 'biz-h' },
      h('h3', { id: 'biz-h' }, '經營決策區塊'),
      h('div', { class: 'notice' }, '以下區塊依開發階段上線；在對應模組完成前不顯示任何數字，避免把未實作或預估資料誤認為正式結果。'),
      h('div', { class: 'grid cols-2-sm cols-3' }, PLANNED.map(([t, desc, mod]) => {
        const m = (d.modules || []).find((x) => x.id === mod) || {};
        return h('a', { class: 'card clickable', href: '#/module?id=' + mod, style: 'text-decoration:none;color:inherit' },
          h('h3', null, t), h('div', { class: 'meta' }, desc), h('div', { style: 'margin-top:8px' }, badgeForState(m.status), ' ', h('span', { class: 'meta' }, m.release || '')));
      }))),
    h('p', { class: 'meta', style: 'margin-top:16px' }, '計算口徑：' + d.basis));
}

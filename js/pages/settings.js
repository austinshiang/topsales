/**
 * 系統設定（Owner）：只有白名單技術參數；公司商業規則各有版本化設定頁（Stage 3 起），此處不放。
 */
import { h, mount, loading, errorState, toast, confirmDanger, fmtDateTime, newKey } from '../ui.js';
import { api } from '../api.js';

export const title = '系統設定';
export const perm = ['system', 'manage'];
const DEDICATED = /^(insurance\.|service\.warranty|crm\.|leads\.|privacy\.|line\.|quota\.|audit\.archive|ocr\.)/;

const LABELS = {
  'security.session_ttl_minutes': ['登入有效時間（分鐘）', 'number'],
  'security.session_idle_minutes': ['閒置逾時（分鐘）', 'number'],
  'security.reauth_window_minutes': ['敏感操作重新驗證有效（分鐘）', 'number'],
  'security.invite_default_hours': ['邀請碼預設有效（小時）', 'number'],
  'backup.retention_daily': ['保留日備份份數', 'number'],
  'backup.retention_weekly': ['保留週備份份數', 'number'],
  'backup.retention_monthly': ['保留月備份份數', 'number'],
  'backup.daily_hour_taipei': ['每日備份時間（台灣時區，時）', 'number'],
  'backup.include_attachments': ['備份包含附件實際副本', 'bool'],
  'backup.attachment_batch_size': ['每批複製附件數', 'number'],
  'audit.log_sensitive_reads': ['記錄敏感讀取', 'bool'],
  'integrity.pending_operation_alert_minutes': ['未完成操作警示（分鐘）', 'number'],
  'ui.date_format': ['日期格式', 'fixed'],
  'calendar.feb29_birthday_rule': ['2/29 生日於非閏年提醒日', 'feb29'],
  'business.bonus_rules_configured': ['台數獎金規則已設定（狀態旗標）', 'bool']
};

export async function render(el, ctx) {
  const reload = () => render(el, ctx);
  mount(el, loading());
  let list;
  try { list = await api('settings.list'); } catch (e) { mount(el, errorState(e, reload)); return; }
  mount(el,
    h('div', { class: 'page-head' }, h('h2', null, '系統設定')),
    h('div', { class: 'notice' }, '公司實際的價格、折扣、台數獎金與結算規則不在此處，也不寫死於程式；將於對應模組以版本化規則由授權前端設定。'),
    h('div', { class: 'row', style: 'margin-top:12px' }, h('a', { class: 'btn', href: '#/settings-crm' }, '客戶與商機規則'), h('span', { class: 'meta' }, '保險提醒、客戶分級、商機評分、個資保存期限在這裡以圖形化方式設定。')),
    h('div', { class: 'list', style: 'margin-top:12px' }, list.filter((s) => !DEDICATED.test(s.key)).map((s) => {
      const [label, type] = LABELS[s.key] || [s.key, (s.value !== null && typeof s.value === 'object') ? 'readonly' : 'text'];
      if (type === 'readonly') return h('div', { class: 'list-item' }, h('div', { class: 'grow field' }, h('label', null, label), h('div', { class: 'meta' }, '結構化設定，請在對應的功能頁面修改（目前版本 ' + s.version + '）。')));
      let input;
      if (type === 'number') input = h('input', { type: 'number', inputmode: 'numeric', min: '0', value: s.value ?? '' });
      else if (type === 'bool') input = h('select', null, h('option', { value: 'true', selected: s.value === true || null }, '是'), h('option', { value: 'false', selected: s.value === false || null }, '否'));
      else if (type === 'feb29') input = h('select', null, h('option', { value: '', selected: s.value === null || null }, '未設定（需業主決定）'), h('option', { value: 'FEB28', selected: s.value === 'FEB28' || null }, '2/28'), h('option', { value: 'MAR1', selected: s.value === 'MAR1' || null }, '3/1'));
      else input = h('input', { value: s.value ?? '', disabled: type === 'fixed' || null });
      const id = 'set-' + s.key.replace(/\W/g, '-');
      input.id = id;
      const save = h('button', { class: 'btn', disabled: type === 'fixed' || null, onclick: async () => {
        let v = input.value;
        if (type === 'number') { v = Number(v); if (!Number.isInteger(v) || v < 0) { toast('請輸入 0 以上整數', 'bad'); return; } }
        else if (type === 'bool') v = v === 'true';
        else if (type === 'feb29') v = v || null;
        const c = await confirmDanger({ title: '變更設定', impact: `${label}：${JSON.stringify(s.value)} → ${JSON.stringify(v)}`, confirmText: '儲存', requireReason: true, danger: false });
        if (!c.ok) return;
        try { await api('settings.update', { key: s.key, value: v, reason: c.reason, expected_row_version: s.row_version ?? undefined }, newKey('set')); toast('已儲存', 'ok'); reload(); }
        catch (e) { toast(e.message, 'bad'); }
      } }, '儲存');
      return h('div', { class: 'list-item' }, h('div', { class: 'grow field' }, h('label', { for: id }, label), input,
        h('div', { class: 'hint' }, `版本 ${s.version}｜更新 ${fmtDateTime(s.updated_at)}`)), save);
    })));
}

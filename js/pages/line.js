/**
 * LINE 小幫手（規格 §25）：指令說明、個人推播開關；Owner 另有推播與指令設定、近期指令紀錄。
 * 小幫手是規則式指令（不使用 AI 解析）；只有已註冊的 LINE 帳號能用；新增資料一律先預覽、回覆確認碼才寫入；
 * 記帳、報價、庫存異動、刪除等敏感操作只在 ERP 內進行。
 */
import { h, mount, loading, errorState, toast, fmtDateTime, newKey, busy, isMobile, icon } from '../ui.js';
import { api } from '../api.js';
import { formDialog, dataTable, dataCards } from '../finance-ui.js';

export const title = 'LINE 小幫手';

const CMD_STATE = { DONE: '完成', DENIED: '無權限', ERROR: '錯誤', UNKNOWN: '看不懂', PENDING: '待確認', CONFIRMED: '已確認寫入', CANCELLED: '已取消', EXPIRED: '已逾時', RATE_LIMITED: '太頻繁' };
const section = (t, hint, ...body) => h('section', { class: 'card stack', style: 'margin-top:14px' }, h('h3', null, t), hint ? h('p', { class: 'meta' }, hint) : null, ...body);

const COMMANDS = [
  ['查詢', [['今日／明日／本週', '行程、生日、追蹤、保險到期'], ['查 關鍵字', '客戶、車牌、車型（例如：查 ABC-1234）'], ['庫存 關鍵字', '贈品可用量、預留、在途'], ['應付 [廠商]', '未付廠商款項（需採購權限）'], ['待辦', '未讀通知']]],
  ['新增（會先預覽，回覆確認碼才寫入）', [['提醒 12/9 內容', '加到行事曆；也可以寫「下週三提醒王先生續保」'], ['記事 客戶姓名或車牌 內容', '加到客戶的互動紀錄'], ['確認 碼／取消', '10 分鐘內有效，只能用一次，綁你的 LINE 帳號']]],
  ['其他', [['連結', '開啟 ERP'], ['說明', '列出指令']]]
];

function personalCard(me, reload) {
  const on = !!me.user.line_push;
  return section('我的 LINE 推播', '推播只提醒你打開 ERP：每日摘要只有數量、不含客戶姓名與金額；重要通知可在勿擾時段送出。',
    h('div', { class: 'row' }, h('strong', { class: 'spacer' }, on ? '已開啟' : '已關閉'),
      (() => { const b = h('button', { class: 'btn' + (on ? ' ghost' : ' primary'), onclick: () => busy(b, async () => {
        try { await api('line.setPush', { enabled: !on }, newKey('lpush')); toast(on ? '已關閉推播' : '已開啟推播', 'ok'); reload(); } catch (e) { toast(e.message, 'bad'); }
      }) }, h('span', { class: 'lbl' }, on ? '關閉' : '開啟')); return b; })()),
    h('p', { class: 'meta' }, '推播還需要 Owner 開啟總開關，並在 Apps Script 設定 LINE 官方帳號權杖（見安裝說明）。'));
}

function commandsCard() {
  return section('可以對官方帳號說什麼', '只處理你主動傳給官方帳號的訊息；群組與聊天室的內容不會被讀取。',
    h('div', { class: 'stack' }, COMMANDS.map(([group, items]) => h('div', { class: 'stack' }, h('strong', null, group),
      h('div', { class: 'list' }, items.map(([cmd, desc]) => h('div', { class: 'list-item' }, h('code', { class: 'grow' }, cmd), h('span', { class: 'meta' }, desc))))))),
    h('div', { class: 'notice' }, '記帳、報價發布、庫存異動、採購、刪除、權限與還原等敏感操作不在 LINE 內進行，請回到 ERP。'));
}

function settingsCard(list, reload) {
  const get = (k) => (list.find((s) => s.key === k) || {}).value;
  const q = get('line.quiet_hours') || { start: 22, end: 7 };
  return section('推播與指令設定（Owner）', '這些是你自己的提醒偏好，不是公司制度。',
    h('div', { class: 'row', style: 'flex-wrap:wrap' }, h('strong', { class: 'spacer' }, get('line.push_enabled') ? '推播總開關：已開啟' : '推播總開關：關閉'),
      h('button', { class: 'btn', onclick: () => formDialog({ title: '推播與指令設定', fields: [
        { name: 'enabled', label: '推播總開關', type: 'check', checkLabel: '開啟 LINE 主動推播', value: !!get('line.push_enabled') },
        { name: 'hour', label: '每日摘要時刻（0–23 時，台灣時間）', type: 'number', min: 0, max: 23, required: true, value: get('line.push_hour') },
        { name: 'qs', label: '勿擾開始（時）', type: 'number', min: 0, max: 23, required: true, value: q.start },
        { name: 'qe', label: '勿擾結束（時）', type: 'number', min: 0, max: 23, required: true, value: q.end },
        { name: 'mask', label: '回覆與推播中的客戶姓名', type: 'chips', options: [['MASK', '遮罩（王○明）'], ['FULL', '顯示完整姓名']], value: get('line.name_mask') },
        { name: 'nonprod', label: '非正式環境', type: 'check', checkLabel: '測試／開發環境也實際推播（預設不推）', value: !!get('line.push_in_nonprod') },
        { name: 'monthly', label: '每月推播額度（依你的 LINE 官方帳號方案填寫，留空＝不判斷）', type: 'number', min: 1, value: get('line.monthly_push_limit') ?? '' },
        { name: 'rate', label: '每人 10 分鐘內最多指令數', type: 'number', min: 3, max: 200, required: true, value: get('line.command_rate_per_10min') }],
      submitText: '儲存', onSubmit: async (v) => {
        const next = { 'line.push_enabled': v.enabled, 'line.push_hour': v.hour, 'line.quiet_hours': { start: v.qs, end: v.qe }, 'line.name_mask': v.mask, 'line.push_in_nonprod': v.nonprod, 'line.monthly_push_limit': v.monthly, 'line.command_rate_per_10min': v.rate };
        for (const [k, val] of Object.entries(next)) if (JSON.stringify(val) !== JSON.stringify(get(k) ?? null)) await api('settings.update', { key: k, value: val, reason: '調整 LINE 設定' }, newKey('lset'));
        toast('已儲存', 'ok'); reload();
      } }) }, '修改設定')),
    h('dl', { class: 'facts' },
      h('dt', null, '每日摘要'), h('dd', null, get('line.push_hour') + ' 點'),
      h('dt', null, '勿擾時段'), h('dd', null, q.start + ' 點 – ' + q.end + ' 點（重要通知不受限）'),
      h('dt', null, '客戶姓名'), h('dd', null, get('line.name_mask') === 'FULL' ? '顯示完整' : '遮罩'),
      h('dt', null, '月額度'), h('dd', null, get('line.monthly_push_limit') ?? '未設定（只統計）')),
    h('div', { class: 'row' }, h('a', { class: 'btn ghost', href: '#/ops?tab=env' }, '環境檢查與測試推播')));
}

function commandsLog(rows) {
  const t = { columns: [{ key: 'at', label: '時間', type: 'text' }, { key: 'user', label: '使用者', type: 'text' }, { key: 'cmd', label: '指令', type: 'text' }, { key: 'state', label: '結果', type: 'text' }, { key: 'reply', label: '回覆', type: 'text' }],
    rows: rows.map((r) => ({ at: fmtDateTime(r.at), user: r.user, cmd: r.cmd + (r.args ? '（' + r.args + '）' : ''), state: CMD_STATE[r.state] || r.state, reply: r.reply_state === 'SENT' ? '已送出' : r.reply_state === 'NO_TOKEN' ? '未設定權杖' : r.reply_state === 'FAILED' ? '失敗' : '—' })) };
  return section('近期指令紀錄', '只記指令種類與結果，不保存你說的內容（待確認的暫存內容在完成或逾時後也會清除）。',
    rows.length ? (isMobile() ? dataCards(t) : dataTable(t)) : h('div', { class: 'state' }, '還沒有人用 LINE 下過指令'));
}

export async function render(el, ctx) {
  const reload = () => render(el, ctx);
  mount(el, loading());
  const isOwner = ctx.can('system', 'manage');
  let me, settings = null, cmds = [];
  try {
    me = await api('auth.me');
    if (isOwner) [settings, cmds] = await Promise.all([api('settings.list'), api('line.commands', { limit: 30 })]);
  } catch (e) { mount(el, errorState(e, reload)); return; }
  mount(el, h('div', { class: 'page-head' }, h('h2', null, 'LINE 小幫手')),
    personalCard(me, reload), commandsCard(),
    isOwner ? [settingsCard(settings, reload), commandsLog(cmds)] : null);
}

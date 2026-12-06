/**
 * 客戶報價頁（不需登入）：網址 q.html#t=<token>。
 * 權杖放在 # 後面，不會出現在伺服器紀錄或 Referer；畫面只顯示建立連結當下的客戶版快照。
 */
import { h, mount, toast } from './ui.js';
import { api } from './api.js';
import { quoteSheet } from './pages/quote.js';

const root = document.getElementById('root');
const token = new URLSearchParams(location.hash.slice(1)).get('t');

async function load() {
  if (!token) { mount(root, h('div', { class: 'state' }, '連結不完整，請向業務重新索取報價連結')); return; }
  let v;
  try { v = await api('quotes.public', { token }, null, { silent: true }); }
  catch (e) { mount(root, h('div', { class: 'state' }, h('p', null, e.message || '無法載入報價'), h('p', { class: 'meta' }, '如果連結已過期或已有新版本，請向業務索取最新報價。'))); return; }
  const status = { SENT: null, ACCEPTED: '您已確認這份報價', EXPIRED: '這份報價已超過有效期限', CANCELLED: '這份報價已取消', REJECTED: '這份報價已結束', CONVERTED: '這份報價已轉為正式訂單' }[v.status];
  const ackBox = h('div', { class: 'q-ack' });
  if (v.superseded) mount(ackBox, h('div', { class: 'notice warn' }, '業務已提供新版本（V' + v.superseded + '），這份報價僅供參考，請向業務索取最新連結。'));
  else if (v.can_ack) {
    const name = h('input', { id: 'ack-name', maxlength: '40', autocomplete: 'name', placeholder: '您的姓名' });
    const btn = h('button', { class: 'btn primary block', onclick: async () => {
      if (!name.value.trim()) { name.focus(); return; }
      btn.disabled = true;
      try { await api('quotes.publicAck', { token, name: name.value.trim() }, 'ack-' + token.slice(0, 24), { silent: true }); toast('已送出確認，業務會與您聯繫', 'ok'); load(); }
      catch (e) { btn.disabled = false; toast(e.message, 'bad'); }
    } }, '我已確認這份報價');
    mount(ackBox, h('div', { class: 'card stack' }, h('div', { class: 'field' }, h('label', { for: 'ack-name' }, '確認人'), name), btn,
      h('p', { class: 'meta' }, '按下確認只代表您已閱讀並同意此報價內容，正式條件以雙方簽訂的合約為準。')));
  } else if (status) mount(ackBox, h('div', { class: 'notice' }, status + (v.acknowledged ? '（' + v.acknowledged.name + '）' : '')));
  mount(root, h('div', { class: 'q-public-wrap' }, quoteSheet(v), ackBox, h('p', { class: 'meta', style: 'text-align:center;margin:24px 0' }, '此連結有效至 ' + new Date(v.expires_at).toLocaleString('zh-TW', { hour12: false }))));
  document.title = (v.title || '報價單') + ' ' + v.display_no;
}
load();

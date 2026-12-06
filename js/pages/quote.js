/**
 * 單一報價：A4 預覽（與客戶看到的一致）、內部毛利面板、發送、分享（LINE／複製，需使用者確認）、PDF、列印、
 * 客戶接受／拒絕、建立新版本、轉訂單／工單、版本紀錄。
 */
import { h, mount, loading, errorState, toast, dialog, newKey, busy, confirmDanger, fmtDateTime, icon } from '../ui.js';
import { api } from '../api.js';
import { carVisual } from '../car-visual.js';
import { dateAfter } from '../forms.js';
import { openQuoteForm, QSTATE, QTYPE, ntd } from './quotes.js';
import { loadLiff, inLineApp } from '../auth.js';

export function title() { return '報價單'; }

/** 客戶版 A4 版面（PDF、列印、分享頁共用同一份外部資料） */
export function quoteSheet(v, opts) {
  opts = opts || {};
  return h('article', { class: 'q-sheet' },
    h('header', { class: 'qs-head' }, h('div', null, h('h1', null, v.title), h('div', { class: 'meta' }, v.display_no + '　V' + v.version + '　' + v.type_label)),
      h('div', { class: 'qs-right' }, h('span', { class: 'qs-seal', 'aria-hidden': 'true' }, '販'), h('div', { class: 'meta' }, '開立 ' + (v.issued_on || '')), h('div', { class: 'meta' }, '有效至 ' + (v.validity || '—')))),
    opts.visual ? h('div', { class: 'qs-car' }, opts.visual) : null,
    h('dl', { class: 'qs-who' }, h('dt', null, '客戶'), h('dd', null, v.customer || '—'),
      v.variant ? [h('dt', null, '車型'), h('dd', null, [v.color, v.variant].filter(Boolean).join(' '))] : null, v.plate ? [h('dt', null, '車牌'), h('dd', null, v.plate)] : null),
    h('div', { class: 'table-wrap' }, h('table', { class: 'qs-table' },
      h('thead', null, h('tr', null, ['品項', '數量', '單價', '工資', '折扣', '小計'].map((t, i) => h('th', { class: i ? 'num' : null }, t)))),
      h('tbody', null, v.items.map((i) => h('tr', null, h('td', null, i.description), h('td', { class: 'num' }, String(i.quantity)), h('td', { class: 'num' }, i.price === null ? '' : ntd(i.price)),
        h('td', { class: 'num' }, i.labor ? ntd(i.labor) : ''), h('td', { class: 'num' }, i.discount ? '−' + ntd(i.discount) : ''), h('td', { class: 'num' }, ntd(i.line_total))))))),
    h('div', { class: 'qs-items-m' }, v.items.map((i) => h('div', { class: 'qs-item' }, h('div', { class: 'qs-item-name' }, i.description),
      h('div', { class: 'qs-item-nums' }, h('span', { class: 'meta' }, [i.quantity + ' × ' + (i.price === null ? '—' : ntd(i.price)), i.labor ? '工資 ' + ntd(i.labor) : null, i.discount ? '折扣 −' + ntd(i.discount) : null].filter(Boolean).join('　')),
        h('strong', null, ntd(i.line_total)))))),
    h('div', { class: 'qs-tot' }, h('div', null, h('span', null, '未稅金額'), h('span', null, ntd(v.totals.net))), h('div', null, h('span', null, '營業稅（' + v.totals.vat_percent + '%）'), h('span', null, ntd(v.totals.tax))),
      h('div', { class: 'qs-grand' }, h('span', null, '合計'), h('strong', null, ntd(v.totals.total)))),
    v.candidate_promotions && v.candidate_promotions.length ? h('section', null, h('h3', null, '候選優惠（需符合資格、依實際核准為準）'), h('ul', null, v.candidate_promotions.map((x) => h('li', null, x.name + '　' + ntd(x.amount) + (x.effective_to ? '（至 ' + x.effective_to + '）' : ''))))) : null,
    v.payment_terms ? h('section', null, h('h3', null, '付款條件'), h('p', { class: 'pre' }, v.payment_terms)) : null,
    v.note ? h('section', null, h('h3', null, '備註'), h('p', { class: 'pre' }, v.note)) : null,
    h('section', null, h('h3', null, '聯絡'), h('p', null, [v.contact.name, v.contact.text].filter(Boolean).join('　') || '—')),
    h('p', { class: 'meta qs-disc' }, v.disclaimer));
}

/** 簡單文字輸入對話框；取消回傳 null */
function askText(title, label, placeholder) {
  return new Promise((resolve) => {
    const input = h('input', { id: 'ask-text', maxlength: '100', placeholder, value: '' });
    let done = false;
    const d = dialog({ title, body: h('div', { class: 'field' }, h('label', { for: 'ask-text' }, label), input, h('div', { class: 'hint' }, '客戶確認只是紀錄，不等同正式合約')),
      actions: [h('button', { class: 'btn ghost', onclick: () => { d.close(); } }, '取消'), h('button', { class: 'btn primary', onclick: () => { done = true; d.close(); resolve(input.value.trim() || '客戶同意'); } }, '確認')],
      onClose: () => { if (!done) resolve(null); } });
    setTimeout(() => input.focus(), 50);
  });
}

function shareUrl(token) { return location.origin + location.pathname.replace(/[^/]*$/, '') + 'q.html#t=' + encodeURIComponent(token); }

async function shareFlow(q) {
  let r;
  try { r = await api('quotes.share', { quote_version_id: q.quote_version_id }, newKey('qshare')); } catch (e) { toast(e.message, 'bad'); return; }
  const url = shareUrl(r.token);
  const text = (q.customer_view.customer ? q.customer_view.customer + ' 您好，' : '') + '這是您的報價單 ' + q.display_no + '（有效至 ' + (q.validity || '') + '）：\n' + url;
  const status = h('p', { class: 'meta' }, '連結有效至 ' + fmtDateTime(r.expires_at) + '。連結只顯示客戶版內容，可隨時撤銷。');
  const box = h('input', { value: url, readonly: true, 'aria-label': '分享連結' });
  const d = dialog({ title: '分享報價', body: h('div', { class: 'stack' }, box, status,
    h('div', { class: 'row' },
      h('button', { class: 'btn primary', onclick: async () => {
        try {
          const liff = await loadLiff().catch(() => null);
          if (liff && inLineApp() && liff.isApiAvailable && liff.isApiAvailable('shareTargetPicker')) {
            const res = await liff.shareTargetPicker([{ type: 'text', text }]);
            if (res) { toast('已傳送', 'ok'); d.close(); } return;
          }
          if (navigator.share) { await navigator.share({ title: '報價單 ' + q.display_no, text, url }); d.close(); return; }
          await navigator.clipboard.writeText(text); toast('已複製訊息與連結，可貼到 LINE', 'ok');
        } catch (e) { if (e && e.name !== 'AbortError') toast('無法開啟分享，請改用「複製」', 'bad'); }
      } }, '傳給客戶（LINE）'),
      h('button', { class: 'btn', onclick: async () => { try { await navigator.clipboard.writeText(url); toast('已複製連結', 'ok'); } catch (e) { box.select(); } } }, '複製連結'))),
    actions: [h('button', { class: 'btn ghost', onclick: () => d.close() }, '完成')] });
}

export async function render(el, ctx) {
  const id = ctx.query.get('id');
  const reload = () => render(el, ctx);
  mount(el, loading());
  let q;
  try { q = await api('quotes.get', { quote_version_id: id }); } catch (e) { mount(el, errorState(e, reload)); return; }
  const canWrite = ctx.can('quotes', 'write');
  const canInternal = ctx.can('internal_pricing', 'read');
  const st = q.status;
  const act = (label, fn, cls) => h('button', { class: 'btn ' + (cls || ''), onclick: (e) => busy(e.currentTarget, fn) }, h('span', { class: 'lbl' }, label));
  const setStatus = async (status, needReason, title) => {
    let reason = null, ackName = null;
    if (needReason) { const c = await confirmDanger({ title, impact: '報價會保留為紀錄，分享連結會失效。', confirmText: title, requireReason: true, danger: status !== 'ACCEPTED' }); if (!c.ok) return; reason = c.reason; }
    if (status === 'ACCEPTED' && !needReason) { ackName = await askText('客戶接受', '記錄客戶確認方式', '例如：客戶電話同意、到店簽名'); if (ackName === null) return; }
    try { await api('quotes.setStatus', { quote_version_id: q.quote_version_id, status, reason: reason || undefined, ack_name: ackName || undefined, ack_method: ackName ? 'SALES_RECORDED' : undefined, expected_row_version: q.row_version }, newKey('qst')); toast('已更新', 'ok'); reload(); } catch (e) { toast(e.message, 'bad'); }
  };
  const actions = [];
  if (canWrite) {
    if (st === 'DRAFT') {
      actions.push(act('編輯', async () => openQuoteForm({ q, canInternal, onSaved: reload }), 'primary'));
      actions.push(act('發送給客戶', async () => {
        try { await api('quotes.send', { quote_version_id: q.quote_version_id, expected_row_version: q.row_version }, newKey('qsend')); toast('已發送，並建立追蹤提醒', 'ok'); reload(); }
        catch (e) {
          if (e.code === 'CONFLICT' && e.details && e.details.below_minimum) {
            const c = await confirmDanger({ title: '低於公司核准底價', impact: '車款金額低於公司核准底價 ' + ntd(e.details.minimum_price) + '。請確認已取得核准。', confirmText: '仍要發送', requireReason: false });
            if (c.ok) { try { await api('quotes.send', { quote_version_id: q.quote_version_id, expected_row_version: q.row_version, confirm_below_minimum: true }, newKey('qsend2')); toast('已發送', 'ok'); reload(); } catch (x) { toast(x.message, 'bad'); } }
          } else toast(e.message, 'bad');
        }
      }));
      actions.push(act('刪除草稿', async () => { const c = await confirmDanger({ title: '刪除草稿', impact: '可由備份救援中心復原', confirmText: '刪除', requireReason: true }); if (!c.ok) return;
        try { await api('quotes.delete', { quote_version_id: q.quote_version_id, reason: c.reason, expected_row_version: q.row_version }, newKey('qdel')); toast('已刪除', 'ok'); location.hash = '#/quotes'; } catch (e) { toast(e.message, 'bad'); } }, 'ghost'));
    }
    if (st === 'SENT' || st === 'ACCEPTED') actions.push(act('分享給客戶', async () => shareFlow(q), st === 'SENT' ? 'primary' : ''));
    if (st === 'SENT' || st === 'EXPIRED') { actions.push(act('客戶接受', async () => setStatus('ACCEPTED', st === 'EXPIRED', '接受已過期報價'))); actions.push(act('客戶拒絕', async () => setStatus('REJECTED', true, '客戶拒絕'), 'ghost')); }
    if (st === 'ACCEPTED') actions.push(act(q.quote_type === 'NEW_CAR' ? '轉成新車訂單' : '轉成售後工單', async () => {
      try {
        const r = await api('quotes.convert', { quote_version_id: q.quote_version_id, signed_on: dateAfter(0) }, newKey('qconv'));
        toast('已建立 ' + r.display_no, 'ok');
        location.hash = r.type === 'SalesOrders' ? '#/order?id=' + encodeURIComponent(r.id) : '#/view?type=service&id=' + encodeURIComponent(r.id);
      } catch (e) {
        if (e.code === 'CONFLICT' && e.details && e.details.below_minimum) {
          const c = await confirmDanger({ title: '低於公司核准底價', impact: '確認已取得核准後才轉單。', confirmText: '仍要轉單', requireReason: false });
          if (c.ok) { try { const r2 = await api('quotes.convert', { quote_version_id: q.quote_version_id, signed_on: dateAfter(0), confirm_below_minimum: true }, newKey('qconv2')); location.hash = '#/order?id=' + encodeURIComponent(r2.id); } catch (x) { toast(x.message, 'bad'); } }
        } else toast(e.message, 'bad');
      }
    }, 'primary'));
    if (['SENT', 'EXPIRED', 'ACCEPTED', 'REJECTED', 'CANCELLED'].includes(st) && q.versions[0].quote_version_id === q.quote_version_id) actions.push(act('建立新版本', async () => {
      try { const n = await api('quotes.revise', { quote_version_id: q.quote_version_id }, newKey('qrev')); toast('已建立 V' + n.version + ' 草稿', 'ok'); location.hash = '#/quote?id=' + encodeURIComponent(n.quote_version_id); } catch (e) { toast(e.message, 'bad'); }
    }, 'ghost'));
    if (st !== 'DRAFT' && st !== 'CONVERTED' && st !== 'CANCELLED') actions.push(act('取消報價', async () => setStatus('CANCELLED', true, '取消報價'), 'ghost'));
    actions.push(act('產生 PDF', async () => {
      try {
        const doc = await api('quotes.pdf', { quote_version_id: q.quote_version_id, idempotency_key: newKey('qpdf') });
        const f = await api('documents.download', { document_id: doc.document_id });
        const bin = atob(f.base64); const bytes = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
        const a = h('a', { href: url, download: q.display_no + '-V' + q.version + '.pdf' }); document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000);
        toast('PDF 已存到雲端硬碟並下載', 'ok');
      } catch (e) { toast(e.message, 'bad'); }
    }, 'ghost'));
  }
  actions.push(h('button', { class: 'btn ghost', onclick: () => { document.body.classList.add('print-quote'); window.print(); setTimeout(() => document.body.classList.remove('print-quote'), 500); } }, '列印'));
  const it = q.internal_totals;
  const internal = canInternal && it ? h('section', { class: 'card q-internal no-print' }, h('h3', null, '內部資訊（客戶看不到）'),
    h('div', { class: 'dr-list' },
      it.deal ? [h('div', { class: 'dr-row' }, h('span', { class: 'grow' }, '車款單車淨利（含配件毛利）'), h('strong', { class: it.deal.profit === null ? 'unset' : (it.deal.profit >= 0 ? 'profit' : 'loss') }, it.deal.profit === null ? '不可試算' : ntd(it.deal.profit))),
        h('div', { class: 'dr-row' }, h('span', { class: 'grow' }, '公司核准底價'), h('strong', { class: it.deal.minimum_price === null ? 'unset' : '' }, it.deal.minimum_price === null ? '未設定' : ntd(it.deal.minimum_price))),
        h('div', { class: 'dr-row' }, h('span', { class: 'grow' }, '損益兩平價'), h('strong', null, it.deal.breakeven_price === null ? '未設定' : ntd(it.deal.breakeven_price))),
        it.deal.below_minimum ? h('div', { class: 'danger-box' }, '車款金額低於公司核准底價') : null,
        it.deal.missing && it.deal.missing.length ? h('div', { class: 'meta' }, '未設定：' + it.deal.missing.join('、')) : null] : null,
      h('div', { class: 'dr-row' }, h('span', { class: 'grow' }, '其他品項成本'), h('strong', null, ntd(it.cost) + (it.cost_unknown ? '（' + it.cost_unknown + ' 項未填）' : ''))),
      h('div', { class: 'dr-row' }, h('span', { class: 'grow' }, '其他品項毛利'), h('strong', { class: it.gross >= 0 ? 'profit' : 'loss' }, ntd(it.gross))),
      h('div', { class: 'dr-row' }, h('span', { class: 'grow' }, '毛利率（未稅淨額）'), h('strong', null, it.margin === null ? 'N/A' : (it.margin * 100).toFixed(1) + '%')))) : null;
  mount(el,
    h('a', { class: 'back no-print', href: '#/quotes' }, '← 報價單'),
    h('div', { class: 'row no-print' }, h('h2', { class: 'spacer' }, q.display_no + ' V' + q.version), h('span', { class: 'badge ' + QSTATE[st][1] }, QSTATE[st][0])),
    h('p', { class: 'meta no-print' }, QTYPE[q.quote_type] + '　更新 ' + fmtDateTime(q.updated_at) + (q.customer_ack ? '　客戶確認：' + (q.customer_ack.name || '') + '（' + ({ SHARE_LINK: '分享連結', SALES_RECORDED: '業務記錄' }[q.customer_ack.via] || q.customer_ack.via) + '，不等同正式合約）' : '')),
    q.converted_label ? h('div', { class: 'notice no-print' }, '已轉為 ', h('a', { href: q.converted_to_type === 'SalesOrders' ? '#/order?id=' + encodeURIComponent(q.converted_to_id) : '#/view?type=service&id=' + encodeURIComponent(q.converted_to_id) }, q.converted_label)) : null,
    h('div', { class: 'row wrap no-print q-actions' }, actions),
    h('div', { class: 'q-layout' }, quoteSheet(q.customer_view, { visual: q._visual ? carVisual(q._visual, { size: 'lg' }) : null }), h('div', { class: 'stack' }, internal,
      q.share_links.length ? h('section', { class: 'card no-print' }, h('h3', null, '分享連結'), h('div', { class: 'list' }, q.share_links.map((s) => h('div', { class: 'list-item' },
        h('div', { class: 'grow' }, h('div', null, '建立 ' + fmtDateTime(s.created_at)), h('div', { class: 'meta' }, (s.revoked ? '已撤銷' : s.expired ? '已過期' : '有效至 ' + fmtDateTime(s.expires_at)) + '　開啟 ' + s.view_count + ' 次')),
        !s.revoked && !s.expired && canWrite ? h('button', { class: 'btn ghost sm', onclick: async () => { try { await api('quotes.revokeShare', { share_id: s.share_id }, newKey('qrv')); toast('已撤銷', 'ok'); reload(); } catch (e) { toast(e.message, 'bad'); } } }, '撤銷') : null)))) : null,
      h('section', { class: 'card no-print' }, h('h3', null, '版本'), h('div', { class: 'list' }, q.versions.map((v) => h('a', { class: 'list-item entity-row', href: '#/quote?id=' + encodeURIComponent(v.quote_version_id) },
        h('span', { class: 'grow' }, 'V' + v.version + (v.quote_version_id === q.quote_version_id ? '（目前）' : '')), h('span', { class: 'badge ' + QSTATE[v.status][1] }, QSTATE[v.status][0]))))))));
}

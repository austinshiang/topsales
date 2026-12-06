/**
 * 安全 DOM 輔助：所有文字以 textContent 呈現（防 XSS），不使用 innerHTML 插入資料。
 */
const SVG_NS = 'http://www.w3.org/2000/svg';

export function h(tag, attrs, ...children) {
  const el = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v === null || v === undefined || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'style') el.style.cssText = v;   // CSSOM：相容嚴格 CSP（不允許 inline style 屬性）
      else if (k === 'dataset') Object.assign(el.dataset, v);
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k === 'value') el.value = v;
      else if (k === 'checked') el.checked = !!v;
      else el.setAttribute(k, v === true ? '' : String(v));
    }
  }
  append(el, children);
  return el;
}

function append(el, children) {
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    el.appendChild(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}

export function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); return el; }
export function mount(el, ...children) { clear(el); append(el, children); return el; }

// 線條圖示（同一風格，24×24，stroke）；每個圖示搭配文字或 aria-label 使用
const ICONS = {
  home: 'M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10',
  car: 'M3 13l2-6h14l2 6v5h-2m-14 0H3v-5m2 5h14M7 16h.01M17 16h.01M3 13h18',
  users: 'M16 20v-2a4 4 0 00-4-4H6a4 4 0 00-4 4v2M9 10a4 4 0 100-8 4 4 0 000 8M22 20v-2a4 4 0 00-3-3.9M16 2.1a4 4 0 010 7.8',
  calendar: 'M3 5h18v16H3zM16 3v4M8 3v4M3 10h18',
  more: 'M4 6h16M4 12h16M4 18h16',
  gift: 'M3 8h18v4H3zM5 12v9h14v-9M12 8v13M12 8a3 3 0 10-3-3c0 2 3 3 3 3zm0 0a3 3 0 113-3c0 2-3 3-3 3',
  wallet: 'M3 7h18v13H3zM3 7l3-4h12l3 4M16 14h2',
  settings: 'M12 15a3 3 0 100-6 3 3 0 000 6zM19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-2.9 1.2V21a2 2 0 01-4 0v-.1a1.7 1.7 0 00-2.9-1.2l-.1.1a2 2 0 11-2.8-2.8l.1-.1A1.7 1.7 0 004.6 15H4.5a2 2 0 010-4h.1A1.7 1.7 0 006.3 9l-.1-.1a2 2 0 112.8-2.8l.1.1A1.7 1.7 0 0012 5.1V5a2 2 0 014 0v.1a1.7 1.7 0 002.9 1.2l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.9h.1a2 2 0 010 4z',
  shield: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z',
  archive: 'M3 4h18v4H3zM5 8v12h14V8M10 12h4',
  bell: 'M18 8a6 6 0 10-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 01-3.4 0',
  search: 'M11 19a8 8 0 100-16 8 8 0 000 16zM21 21l-4.3-4.3',
  logout: 'M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4M16 17l5-5-5-5M21 12H9',
  file: 'M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8zM14 2v6h6',
  chart: 'M3 3v18h18M7 15l4-4 3 3 5-6',
  list: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
  key: 'M21 2l-2 2m-7.6 7.6a5.5 5.5 0 11-7.8 7.8 5.5 5.5 0 017.8-7.8zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4',
  refresh: 'M23 4v6h-6M1 20v-6h6M3.5 9a9 9 0 0114.9-3.4L23 10M1 14l4.6 4.4A9 9 0 0020.5 15',
  download: 'M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M7 10l5 5 5-5M12 15V3',
  plus: 'M12 5v14M5 12h14',
  check: 'M20 6L9 17l-5-5',
  alert: 'M12 9v4M12 17h.01M10.3 3.9L1.8 18a2 2 0 001.7 3h17a2 2 0 001.7-3L13.7 3.9a2 2 0 00-3.4 0z',
  menu: 'M3 12h18M3 6h18M3 18h18',
  tag: 'M20.6 13.4l-7.2 7.2a2 2 0 01-2.8 0L2 12V2h10l8.6 8.6a2 2 0 010 2.8zM7 7h.01',
  truck: 'M1 3h15v13H1zM16 8h4l3 3v5h-7M5.5 21a2.5 2.5 0 100-5 2.5 2.5 0 000 5zM18.5 21a2.5 2.5 0 100-5 2.5 2.5 0 000 5z',
  close: 'M18 6L6 18M6 6l12 12'
};

export function icon(name, label) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.8');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  if (label) { svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', label); } else svg.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS(SVG_NS, 'path');
  p.setAttribute('d', ICONS[name] || ICONS.file);
  svg.appendChild(p);
  return svg;
}

// ───── 格式化（繁中、TWD、YYYY/MM/DD、台灣時區）─────
const TZ = 'Asia/Taipei';
export function fmtDateTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d)) return '—';
  const p = Object.fromEntries(new Intl.DateTimeFormat('zh-TW', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(d).map((x) => [x.type, x.value]));
  return `${p.year}/${p.month}/${p.day} ${p.hour}:${p.minute}`;
}
export function fmtMoney(v) {
  if (v === null || v === undefined) return '未設定';
  return 'NT$ ' + Number(v).toLocaleString('zh-TW');
}
export function fmtNum(v) { return v === null || v === undefined ? '—' : Number(v).toLocaleString('zh-TW'); }

// ───── Toast ─────
export function toast(msg, kind) {
  const host = document.getElementById('toasts');
  const t = h('div', { class: 'toast ' + (kind || ''), role: kind === 'bad' ? 'alert' : 'status' }, msg);
  host.appendChild(t);
  while (host.children.length > 2) host.firstChild.remove();   // 最多同時顯示 2 則，避免遮住畫面
  setTimeout(() => t.remove(), kind === 'bad' ? 6000 : 3500);
}

// ───── Dialog：手機為底部 sheet，電腦為置中 dialog／右側 drawer（CSS 決定）─────
export function dialog({ title, body, actions, drawer, onClose, beforeClose }) {
  const prevFocus = document.activeElement;
  const titleId = 'dlg-' + Math.random().toString(36).slice(2);
  const box = h('div', { class: 'dialog' + (drawer ? ' drawer' : ''), role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': titleId },
    h('div', { class: 'row' }, h('h2', { id: titleId, class: 'spacer' }, title),
      h('button', { class: 'icon-btn', 'aria-label': '關閉', onclick: () => close() }, icon('close'))),
    body,
    actions && actions.length ? h('div', { class: 'actions' }, actions) : null);
  const overlay = h('div', { class: 'overlay', onclick: (e) => { if (e.target === overlay) close(); } }, box);
  function onKey(e) { if (e.key === 'Escape') close(); }
  function close() {
    // 有未儲存的內容時，由 beforeClose 決定是否放行（回傳 false 或 Promise<false> 就留在原處）
    if (beforeClose) {
      const r = beforeClose();
      if (r === false) return;
      if (r && typeof r.then === 'function') { r.then((ok) => { if (ok) doClose(); }); return; }
    }
    doClose();
  }
  function doClose() {
    document.removeEventListener('keydown', onKey);
    overlay.remove();
    if (prevFocus && prevFocus.focus) prevFocus.focus();
    if (onClose) onClose();
  }
  document.addEventListener('keydown', onKey);
  document.body.appendChild(overlay);
  const first = box.querySelector('input, select, textarea, button:not([aria-label="關閉"])');
  (first || box).focus();
  return { close, box };
}

/** 未儲存離開提醒：關閉表單前若有未儲存內容就先確認；分頁關閉／重新整理時也由瀏覽器提醒 */
export function guardDirty(isDirty) {
  const handler = (e) => { if (isDirty()) { e.preventDefault(); e.returnValue = ''; } };
  window.addEventListener('beforeunload', handler);
  return {
    beforeClose: () => (isDirty() ? confirmDanger({ title: '放棄未儲存的內容？', impact: '你填寫的內容還沒有儲存，關閉後會遺失。', confirmText: '放棄並關閉', danger: true }).then((r) => !!r.ok) : true),
    release: () => window.removeEventListener('beforeunload', handler)
  };
}

/** 危險操作確認：清楚列出影響範圍，需要時要求原因 */
export function confirmDanger({ title, impact, confirmText, requireReason, danger = true }) {
  return new Promise((resolve) => {
    const reason = h('textarea', { id: 'cd-reason', maxlength: '500', required: requireReason || null });
    const err = h('div', { class: 'err', role: 'alert' });
    let done = false;
    const ok = h('button', { class: 'btn ' + (danger ? 'danger' : 'primary'), onclick: () => {
      const r = reason.value.trim();
      if (requireReason && r.length < 4) { err.textContent = '請填寫至少 4 個字的原因'; reason.focus(); return; }
      done = true; d.close(); resolve({ ok: true, reason: r });
    } }, confirmText || '確認');
    const d = dialog({
      title,
      body: h('div', { class: 'stack' },
        h('div', { class: danger ? 'danger-box' : 'notice' }, h('strong', null, '影響範圍：'), h('div', null, impact)),
        requireReason ? h('div', { class: 'field' }, h('label', { for: 'cd-reason', class: 'req' }, '原因'), reason, err) : null),
      actions: [h('button', { class: 'btn ghost', onclick: () => d.close() }, '取消'), ok],
      onClose: () => { if (!done) resolve({ ok: false }); }
    });
  });
}

export function loading(text) { return h('div', { class: 'state', role: 'status' }, h('div', { class: 'spinner' }), text || '載入中…'); }
export function empty(text) { return h('div', { class: 'state' }, text || '目前沒有資料'); }
export function errorState(err, retry) {
  return h('div', { class: 'state error', role: 'alert' }, h('div', null, (err && err.message) || '發生錯誤'),
    retry ? h('button', { class: 'btn', onclick: retry, style: 'margin-top:12px' }, icon('refresh'), '重試') : null);
}

export function badgeForState(state) {
  const map = { VERIFIED: ['ok', '已驗證'], SUCCESS: ['ok', '成功'], PARTIAL: ['warn', '部分缺失'], RUNNING: ['info', '進行中'], FAILED: ['bad', '失敗'],
    VERIFY_FAILED: ['bad', '驗證失敗'], PRUNED: ['', '已清除'], DENIED: ['bad', '拒絕'], PREVIEWED: ['info', '已預覽'], STAGED: ['info', '暫存'],
    APPLIED: ['ok', '已套用'], SWITCHED: ['ok', '已切換'], CANCELLED: ['', '取消'],
    IMPLEMENTED: ['ok', '已實作'], PARTIAL_IMPL: ['warn', '部分實作'], SCHEMA_ONLY: ['info', '僅資料表'], NOT_IMPLEMENTED: ['', '未實作'] };
  const [cls, text] = map[state] || ['', state || '—'];
  return h('span', { class: 'badge ' + cls }, text);
}

/** 每次使用者操作產生一次 idempotency key；同一操作重試沿用 */
export function newKey(prefix) {
  const b = new Uint8Array(12); crypto.getRandomValues(b);
  return (prefix || 'op') + '-' + Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}

/** 防重複點擊：執行期間停用按鈕並顯示儲存中 */
export async function busy(btn, fn) {
  if (btn.disabled) return;
  const label = btn.textContent;
  btn.disabled = true; btn.setAttribute('aria-busy', 'true');
  const span = btn.querySelector('.lbl'); if (span) span.textContent = '處理中…';
  try { return await fn(); } finally {
    btn.disabled = false; btn.removeAttribute('aria-busy');
    if (span) span.textContent = label;
  }
}

export function downloadBlob(filename, mime, content, isBase64) {
  let blob;
  if (isBase64) {
    const bin = atob(content); const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    blob = new Blob([bytes], { type: mime });
  } else blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: filename.replace(/[^\w.\-一-鿿]/g, '_') });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function isMobile() { return window.matchMedia('(max-width: 767px)').matches; }

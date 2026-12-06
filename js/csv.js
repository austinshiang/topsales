/** CSV 解析（匯入用）：支援 BOM、引號與跳脫、換行在欄位內、逗號／Tab 分隔；無 DOM 相依。 */
export function parseCsv(text) {
  let s = String(text || '').replace(/^﻿/, '');
  const first = s.split(/\r?\n/, 1)[0] || '';
  const delim = (first.match(/\t/g) || []).length > (first.match(/,/g) || []).length ? '\t' : ',';
  const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === '"') { if (s[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c;
    } else if (c === '"' && cur === '') q = true;
    else if (c === delim) { row.push(cur); cur = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && s[i + 1] === '\n') i++; row.push(cur); cur = ''; rows.push(row); row = []; }
    else cur += c;
  }
  if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
  return rows.filter((r) => r.some((v) => String(v).trim() !== ''));
}

/** 依標題猜欄位對應；回傳 { 欄位索引: 系統欄位 } */
const SYN = {
  name: ['姓名', '名稱', '客戶姓名', '客戶', '稱呼', 'name'],
  phone: ['電話', '手機', '手機號碼', '聯絡電話', '行動電話', 'phone', 'mobile', 'tel'],
  line_contact: ['line', 'lineid', 'line id', 'line帳號', 'line聯絡'],
  birthday_md: ['生日', '出生日期', '生日月日', 'birthday'],
  source: ['來源', '客戶來源', '管道', 'source'],
  address: ['地址', '住址', 'address'],
  note: ['備註', '註記', '說明', 'note', 'memo']
};
export function guessMapping(headers) {
  const out = {};
  headers.forEach((h, i) => {
    const k = String(h).trim().toLowerCase();
    for (const [f, list] of Object.entries(SYN)) if (!Object.values(out).includes(f) && list.includes(k)) { out[i] = f; break; }
  });
  return out;
}
export const FIELD_LABEL = { name: '姓名', phone: '電話', line_contact: 'LINE', birthday_md: '生日（月/日）', source: '來源', address: '地址', note: '備註' };

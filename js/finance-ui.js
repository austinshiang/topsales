/**
 * 財務頁面共用元件：分頁列、金額格式、預算進度條、長條圖、資料表、CSV 解析、超支授權重試。
 * 所有文字皆以 textContent 呈現；圖表為 SVG，顏色由 CSS class 決定（相容嚴格 CSP）。
 */
import { h, icon, toast, confirmDanger, newKey, dialog, busy } from './ui.js';
import { fkPicker } from './forms.js';
import { api } from './api.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

export const ntd = (v) => (v === null || v === undefined ? '未設定' : (v < 0 ? '−' : '') + 'NT$ ' + Math.abs(Math.round(v)).toLocaleString('zh-TW'));
export const num = (v) => (v === null || v === undefined ? '—' : Number(v).toLocaleString('zh-TW'));
export const pctText = (v) => (v === null || v === undefined ? '—' : v + '%');
export const thisMonth = () => new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 7);
export const todayStr = () => new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);

export const TABS = [
  { path: '/finance', label: '總覽', perm: ['finance', 'read'] },
  { path: '/budget', label: '預算', perm: ['finance', 'read'] },
  { path: '/advances', label: '代墊與訂金', perm: ['finance', 'read'] },
  { path: '/expenses', label: '費用', perm: ['finance', 'read'] },
  { path: '/recon', label: '對帳', perm: ['finance', 'reconcile'] },
  { path: '/closing', label: '月結', perm: ['finance', 'read'] },
  { path: '/cashflow', label: '現金流', perm: ['finance', 'read'] },
  { path: '/reports', label: '報表', perm: ['finance', 'read'] }
];

/** 財務各頁頂端的分頁列（手機可橫向捲動） */
export function financeTabs(active, can) {
  return h('nav', { class: 'ftabs', 'aria-label': '財務分頁' }, TABS.filter((t) => !t.perm || can(t.perm[0], t.perm[1])).map((t) =>
    h('a', { href: '#' + t.path, class: 'ftab', 'aria-current': t.path === active ? 'page' : null }, t.label)));
}

/** 預算進度條：已認列／有效承諾／可用；超支以另一色標示 */
export function meter(consumed, commitments, authorized) {
  const total = Math.max(authorized, consumed + commitments, 1);
  const pc = Math.min(100, Math.round(consumed * 100 / total)), pm = Math.min(100 - pc, Math.round(commitments * 100 / total));
  const over = consumed + commitments > authorized;
  return h('div', { class: 'meter' + (over ? ' over' : ''), role: 'img', 'aria-label': `已使用 ${ntd(consumed)}，未執行承諾 ${ntd(commitments)}，核定 ${ntd(authorized)}` },
    h('span', { class: 'm-used', dataset: { w: pc } }), h('span', { class: 'm-commit', dataset: { w: pm } }));
}

/** 套用資料寬度（避免 inline style 屬性）：以 CSSOM 設定 */
export function applyMeters(root) {
  root.querySelectorAll('.meter > span[data-w]').forEach((s) => { s.style.width = s.dataset.w + '%'; });
}

/** 長條圖（SVG）：series 為 [{key,label}]，rows 為資料；最多 12 組 */
export function barChart(rows, labelKey, series, { height = 180, fmt = ntd } = {}) {
  const data = rows.slice(0, 12);
  const w = 640, padL = 8, padB = 28, padT = 10, plotH = height - padB - padT;
  const max = Math.max(1, ...data.flatMap((r) => series.map((s) => Math.abs(r[s.key] || 0))));
  const groupW = (w - padL * 2) / Math.max(1, data.length), barW = Math.min(34, (groupW - 8) / series.length);
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${w} ${height}`); svg.setAttribute('class', 'barchart'); svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', '長條圖：' + series.map((s) => s.label).join('、'));
  const add = (tag, attrs, text) => { const e = document.createElementNS(SVG_NS, tag); Object.entries(attrs).forEach(([k, v]) => e.setAttribute(k, String(v))); if (text !== undefined) e.textContent = text; svg.appendChild(e); return e; };
  add('line', { x1: padL, x2: w - padL, y1: padT + plotH, y2: padT + plotH, class: 'bc-axis' });
  data.forEach((r, i) => {
    const gx = padL + i * groupW + (groupW - barW * series.length) / 2;
    series.forEach((s, j) => {
      const v = r[s.key] || 0, bh = Math.round(Math.abs(v) / max * plotH);
      const rect = add('rect', { x: gx + j * barW, y: padT + plotH - bh, width: Math.max(2, barW - 3), height: bh, class: 'bc-bar bc-s' + j });
      const t = document.createElementNS(SVG_NS, 'title'); t.textContent = `${r[labelKey]}｜${s.label}：${fmt(v)}`; rect.appendChild(t);
    });
    const label = String(r[labelKey]).length > 7 ? String(r[labelKey]).slice(-5) : String(r[labelKey]);
    add('text', { x: padL + i * groupW + groupW / 2, y: height - 8, 'text-anchor': 'middle', class: 'bc-label' }, label);
  });
  const legend = h('div', { class: 'bc-legend' }, series.map((s, j) => h('span', null, h('i', { class: 'bc-key bc-s' + j }), s.label)));
  return h('figure', { class: 'chart' }, svg, legend);
}

/** 通用資料表：columns 為 [{key,label,type: money|int|pct|text, link?}] */
export function dataTable(table, { linkFor } = {}) {
  if (!table || !table.rows.length) return h('div', { class: 'state' }, '這段期間沒有資料');
  const cell = (c, r) => {
    const v = r[c.key];
    const txt = c.type === 'money' ? ntd(v) : c.type === 'int' ? num(v) : c.type === 'pct' ? pctText(v) : (v === null || v === undefined || v === '' ? '—' : String(v));
    const num_ = c.type !== 'text';
    const content = c.link && linkFor && linkFor(c.link, r) ? h('a', { href: linkFor(c.link, r) }, txt) : txt;
    return h('td', { class: num_ ? 'num' : null }, content);
  };
  const head = h('tr', null, table.columns.map((c) => h('th', { class: c.type !== 'text' ? 'num' : null }, c.label)));
  const body = table.rows.map((r) => h('tr', null, table.columns.map((c) => cell(c, r))));
  const foot = table.totals ? h('tr', { class: 'tot' }, table.columns.map((c, i) => h('td', { class: c.type !== 'text' ? 'num' : null }, i === 0 ? '合計' : (table.totals[c.key] === undefined ? '' : (c.type === 'money' ? ntd(table.totals[c.key]) : num(table.totals[c.key])))))) : null;
  return h('div', { class: 'table-wrap' }, h('table', null, h('thead', null, head), h('tbody', null, body), foot ? h('tfoot', null, foot) : null));
}

/** 手機版：每筆資料一張卡（表格在窄螢幕會擠成一團）。主要欄位為第一欄，其餘 label／value 成對 */
export function dataCards(table, { linkFor } = {}) {
  if (!table || !table.rows.length) return h('div', { class: 'state' }, '這段期間沒有資料');
  return h('div', { class: 'dcards' }, table.rows.map((r) => h('div', { class: 'dcard' },
    h('strong', null, table.columns[0].link && linkFor && linkFor(table.columns[0].link, r) ? h('a', { href: linkFor(table.columns[0].link, r) }, String(r[table.columns[0].key] ?? '—')) : String(r[table.columns[0].key] ?? '—')),
    h('dl', { class: 'facts' }, table.columns.slice(1).flatMap((c) => [h('dt', null, c.label), h('dd', null, c.type === 'money' ? ntd(r[c.key]) : c.type === 'int' ? num(r[c.key]) : c.type === 'pct' ? pctText(r[c.key]) : (r[c.key] ?? '—'))])))));
}

export function stateBadge(text, kind) { return h('span', { class: 'badge ' + (kind || '') }, text); }

/** CSV 解析（支援雙引號、逗號、換行；去除 BOM；Excel 的 Tab 分隔也可） */
export function parseCsv(text) {
  const src = String(text).replace(/^﻿/, '');
  const delim = (src.split('\n')[0].match(/\t/g) || []).length > (src.split('\n')[0].match(/,/g) || []).length ? '\t' : ',';
  const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (q) { if (ch === '"') { if (src[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; }
    else if (ch === '"') q = true;
    else if (ch === delim) { row.push(cur); cur = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && src[i + 1] === '\n') i++; row.push(cur); if (row.some((c) => c.trim() !== '')) rows.push(row); row = []; cur = ''; }
    else cur += ch;
  }
  row.push(cur); if (row.some((c) => c.trim() !== '')) rows.push(row);
  return rows;
}

/**
 * 預算超支授權：遇到 budget_overrun 時，Owner 可填寫原因後重試（用新的 idempotency key，因為內容不同）；
 * 其他人只會看到說明。run(extra, key) 需回傳 api 結果。
 */
export async function withOverrun(run, prefix) {
  try { return await run({}, newKey(prefix || 'op')); }
  catch (e) {
    if (e.details && e.details.budget_overrun) {
      if (!e.details.can_approve) { toast(e.message, 'bad'); return undefined; }
      const r = await confirmDanger({ title: '超出預算', impact: e.message, confirmText: '授權超支並繼續', requireReason: true, danger: false });
      if (!r.ok) return undefined;
      return await run({ overrun_reason: r.reason }, newKey(prefix || 'op'));
    }
    throw e;
  }
}

export function warnList(warnings) {
  return warnings.length ? h('div', { class: 'stack' }, warnings.map((w) => h('div', { class: 'notice warn', role: 'status' }, icon('alert'), w.text))) : null;
}

export async function loadOrders(state) {
  try { return await api('orders.list', state ? { state } : {}); } catch (e) { return []; }
}

/**
 * 小型表單對話框（財務頁共用）。fields：[{name,label,type,options,required,hint,value,min}]
 * type：text｜number（整數元）｜date｜month｜textarea｜chips（options: [[value,label]]）｜fk（ref）｜check
 * onSubmit(values, key) 回傳後關閉；丟出錯誤時顯示在表單上，保留填寫內容；同一次開啟沿用同一把 idempotency key。
 */
export function formDialog({ title, lead, fields, submitText, onSubmit, drawer }) {
  const vals = {}; let key = newKey('fd');
  const banner = h('div', { role: 'alert' });
  const body = h('div', { class: 'stack' }, lead ? h('p', { class: 'meta' }, lead) : null, banner);
  const inputs = {};
  fields.forEach((f, i) => {
    vals[f.name] = f.value === undefined ? (f.type === 'check' ? false : null) : f.value;
    const id = 'fd-' + i;
    let control;
    if (f.type === 'chips') {
      control = h('div', { class: 'chips', role: 'group' }, f.options.map(([v, l]) => {
        const b = h('button', { type: 'button', class: 'chip', 'aria-pressed': String(vals[f.name] === v), onclick: () => {
          vals[f.name] = v; control.querySelectorAll('.chip').forEach((c) => c.setAttribute('aria-pressed', 'false')); b.setAttribute('aria-pressed', 'true'); if (f.onPick) f.onPick(v);
        } }, l);
        return b;
      }));
    } else if (f.type === 'fk') {
      control = fkPicker(f.ref, vals[f.name], f.label_value, (v) => { vals[f.name] = v; });
    } else if (f.type === 'check') {
      control = h('label', { class: 'row' }, inputs[f.name] = h('input', { type: 'checkbox', id, checked: !!vals[f.name], onchange: (e) => { vals[f.name] = e.target.checked; } }), f.checkLabel || f.label);
    } else if (f.type === 'textarea') {
      control = inputs[f.name] = h('textarea', { id, maxlength: '500', value: vals[f.name] || '' });
    } else {
      control = inputs[f.name] = h('input', { id, type: f.type === 'number' ? 'number' : f.type, inputmode: f.type === 'number' ? 'numeric' : null, min: f.min !== undefined ? String(f.min) : null, step: f.type === 'number' ? '1' : null, value: vals[f.name] === null || vals[f.name] === undefined ? '' : String(vals[f.name]), maxlength: f.type === 'text' ? '120' : null });
    }
    const wrap = h('div', { class: 'field', hidden: f.showIf ? !f.showIf(vals) : null }, f.type === 'check' ? null : h('label', { for: id, class: f.required ? 'req' : null }, f.label), control, f.hint ? h('div', { class: 'hint' }, f.hint) : null);
    f._wrap = wrap; body.appendChild(wrap);
  });
  const refresh = () => fields.forEach((f) => { if (f.showIf) f._wrap.hidden = !f.showIf(vals); });
  body.addEventListener('click', refresh);
  const btn = h('button', { class: 'btn primary', onclick: () => busy(btn, async () => {
    banner.replaceChildren();
    const out = {};
    for (const f of fields) {
      if (f.showIf && !f.showIf(vals)) continue;
      let v = vals[f.name];
      if (inputs[f.name] && f.type !== 'check') v = inputs[f.name].value.trim();
      if (f.type === 'number') { if (v === '' || v === null) v = null; else { v = Number(v); if (!Number.isFinite(v) || Math.floor(v) !== v) { banner.replaceChildren(h('div', { class: 'danger-box' }, f.label + '請輸入整數')); return; } } }
      if ((v === null || v === '' || v === undefined) && f.required) { banner.replaceChildren(h('div', { class: 'danger-box' }, '請填寫：' + f.label)); return; }
      out[f.name] = v === '' ? null : v;
    }
    try { await onSubmit(out, key); d.close(); }
    catch (e) { if (e.code !== 'NETWORK') key = newKey('fd'); banner.replaceChildren(h('div', { class: 'danger-box' }, e.message || String(e))); }
  }) }, h('span', { class: 'lbl' }, submitText || '儲存'));
  const d = dialog({ title, drawer: drawer !== false, body, actions: [h('button', { class: 'btn ghost', onclick: () => d.close() }, '取消'), btn] });
  return d;
}

/** 月份選擇（上一月／下一月快捷） */
export function monthPicker(value, onChange) {
  const inp = h('input', { type: 'month', value, 'aria-label': '月份' });
  const shift = (n) => { const [y, m] = inp.value.split('-').map(Number); const d = new Date(Date.UTC(y, m - 1 + n, 1)); inp.value = d.toISOString().slice(0, 7); onChange(inp.value); };
  inp.addEventListener('change', () => inp.value && onChange(inp.value));
  return { el: h('div', { class: 'row' }, h('button', { class: 'chip sm', type: 'button', 'aria-label': '上個月', onclick: () => shift(-1) }, '‹'), inp, h('button', { class: 'chip sm', type: 'button', 'aria-label': '下個月', onclick: () => shift(1) }, '›')), get value() { return inp.value; } };
}

/**
 * 設定驅動表單：快速選取（chips／車型圖卡／日期捷徑）、漸進式欄位（更多欄位收合）、
 * 後端驗證錯誤對應欄位、重複資料確認、同一次編輯沿用 idempotency key。
 */
import { h, mount, dialog, toast, newKey, busy, guardDirty } from './ui.js';
import { api } from './api.js';
import { TYPES, ENUMS } from './entity-config.js';

const TZ_OFFSET = 8 * 3600e3;
export function dateAfter(days) { return new Date(Date.now() + TZ_OFFSET + days * 86400e3).toISOString().slice(0, 10); }
export function wan(v) { if (v === null || v === undefined || v === '') return ''; const w = Number(v) / 10000; return (Number.isInteger(w) ? w : w.toFixed(1)) + ' 萬'; }

function chipGroup(options, value, onPick, labelFor) {
  const wrap = h('div', { class: 'chips', role: 'group' });
  options.forEach((o) => {
    const b = h('button', { type: 'button', class: 'chip', 'aria-pressed': String(o === value), onclick: () => {
      const on = b.getAttribute('aria-pressed') !== 'true';
      wrap.querySelectorAll('.chip').forEach((c) => c.setAttribute('aria-pressed', 'false'));
      b.setAttribute('aria-pressed', String(on)); onPick(on ? o : null);
    } }, labelFor ? labelFor(o) : o);
    wrap.appendChild(b);
  });
  return wrap;
}

/** 搜尋式外鍵選擇（客戶、車輛、廠商…） */
export function fkPicker(ref, value, label, onPick) {
  let current = value || null;
  const shown = h('div', { class: 'fk-current' }, label || '未選擇');
  const input = h('input', { type: 'search', placeholder: '輸入姓名、電話、車牌搜尋', autocomplete: 'off' });
  const results = h('div', { class: 'fk-results', role: 'listbox' });
  let timer = null;
  input.addEventListener('input', () => {
    clearTimeout(timer);
    const q = input.value.trim();
    if (q.length < 1) { mount(results); return; }
    timer = setTimeout(async () => {
      try {
        const r = await api('entity.list', { type: ref, q, page_size: 8 });
        mount(results, r.items.length ? r.items.map((it) => h('button', { type: 'button', class: 'fk-item', role: 'option', onclick: () => {
          current = it[TYPES[ref].idField]; shown.textContent = TYPES[ref].title(it) + (TYPES[ref].sub(it) ? '｜' + TYPES[ref].sub(it) : ''); onPick(current); mount(results); input.value = '';
        } }, h('strong', null, TYPES[ref].title(it)), ' ', h('span', { class: 'meta' }, TYPES[ref].sub(it)))) : h('div', { class: 'meta' }, '找不到，請先建立' + TYPES[ref].label));
      } catch (e) { mount(results, h('div', { class: 'err' }, e.message)); }
    }, 250);
  });
  const clear = h('button', { type: 'button', class: 'btn ghost', onclick: () => { current = null; shown.textContent = '未選擇'; onPick(null); } }, '清除');
  return h('div', { class: 'fk' }, h('div', { class: 'row' }, shown, current || label ? clear : null), input, results);
}

import { carPicker, catalogList } from './car-visual.js';
export function resetCatalogCache() { catalogList(true).catch(() => {}); }

/** 點圖選車：車型圖卡 → 顏色 → 版本（f.colorField 指定同時寫入的顏色欄位） */
function variantField(f, value, row, set, setOther) {
  const label = row && row._labels ? row._labels[f.name] : null;
  const color = f.colorField && row ? row[f.colorField] : null;
  const shown = h('div', { class: 'fk-current' }, [color, label].filter(Boolean).join('　') || '未選擇');
  const picker = carPicker({ variant_id: value || null, color: color || null }, (st) => {
    if (st.variant_id !== value) { value = st.variant_id; set(st.variant_id); }
    if (f.colorField) setOther(f.colorField, st.color);
    shown.textContent = [st.color, st.variant].filter(Boolean).join('　') || (st.variant_id ? label : '請點選版本');
  });
  return h('div', { class: 'vp' }, shown, picker);
}

function inputFor(f, value, row, set, setOther) {
  const id = 'f-' + f.name;
  switch (f.type) {
    case 'textarea': { const el = h('textarea', { id, maxlength: '2000', placeholder: f.placeholder || '' }); el.value = value || ''; el.addEventListener('input', () => set(el.value)); return el; }
    case 'number': { const el = h('input', { id, type: 'number', inputmode: 'numeric', value: value ?? '' }); el.addEventListener('input', () => set(el.value === '' ? null : Number(el.value))); return el; }
    case 'money': {
      const el = h('input', { id, type: 'number', inputmode: 'numeric', min: '0', step: '1000', placeholder: '以「元」輸入', value: value ?? '' });
      const hint = h('span', { class: 'meta' }, wan(value));
      el.addEventListener('input', () => { set(el.value === '' ? null : Number(el.value)); hint.textContent = wan(el.value); });
      return h('div', { class: 'row' }, el, hint);
    }
    case 'date': {
      const el = h('input', { id, type: 'date', value: value || '' });
      el.addEventListener('change', () => set(el.value || null));
      if (!f.quick) return el;
      const quick = [['今天', 0], ['明天', 1], ['3 天後', 3], ['下週', 7], ['兩週後', 14]].map(([t, d]) => h('button', { type: 'button', class: 'chip sm', onclick: () => { el.value = dateAfter(d); set(el.value); } }, t));
      return h('div', null, el, h('div', { class: 'chips', style: 'margin-top:6px' }, quick));
    }
    case 'time': { const el = h('input', { id, type: 'time', value: value || '' }); el.addEventListener('change', () => set(el.value || null)); return el; }
    case 'bool': {   // 是／否：未動過時不送出，沿用資料庫預設值
      const on = value === true || value === 'true';
      return chipGroup(['true', 'false'], value === undefined || value === null ? null : (on ? 'true' : 'false'), (v) => set(v === null ? undefined : v === 'true'), (k) => (k === 'true' ? '是' : '否'));
    }
    case 'tel': { const el = h('input', { id, type: 'tel', inputmode: 'tel', autocomplete: 'off', value: value || '' }); el.addEventListener('input', () => set(el.value)); return el; }
    case 'md': { const el = h('input', { id, inputmode: 'numeric', placeholder: 'MM-DD，例如 08-15', maxlength: '5', value: value || '' }); el.addEventListener('input', () => set(el.value)); return el; }
    case 'enum': {
      const opts = ENUMS[f.options];
      return chipGroup(Object.keys(opts), value, set, (k) => opts[k]);
    }
    case 'chips': {
      const free = h('input', { id, value: value && !f.options.includes(value) ? value : '', placeholder: '或自行輸入' });
      const g = chipGroup(f.options, value, (v) => { free.value = ''; set(v); });
      free.addEventListener('input', () => { g.querySelectorAll('.chip').forEach((c) => c.setAttribute('aria-pressed', 'false')); set(free.value); });
      return h('div', null, g, f.free ? h('div', { style: 'margin-top:6px' }, free) : null);
    }
    case 'recurrence': {
      const st = { freq: value && value.freq ? value.freq : 'NONE', until: value && value.until ? value.until : '' };
      const emit = () => set(st.freq === 'NONE' ? null : { freq: st.freq, interval: 1, until: st.until || null });
      const names = { NONE: '不重複', DAILY: '每天', WEEKLY: '每週', MONTHLY: '每月', YEARLY: '每年' };
      const until = h('input', { id, type: 'date', value: st.until, 'aria-label': '重複到哪一天（不填則一直重複）' });
      until.addEventListener('change', () => { st.until = until.value; emit(); });
      const wrap = h('div', { class: 'stack' }, chipGroup(Object.keys(names), st.freq, (v) => { st.freq = v; wrap.querySelector('.until-row').hidden = v === 'NONE'; emit(); }, (k) => names[k]),
        h('label', { class: 'until-row meta', hidden: st.freq === 'NONE' || null }, '重複到：', until, '（不填則一直重複）'));
      return wrap;
    }
    case 'fk': return fkPicker(f.ref, value, row && row._labels ? row._labels[f.name] : null, set);
    case 'variant': return variantField(f, value, row, set, setOther);
    default: { const el = h('input', { id, value: value || '', placeholder: f.placeholder || '', maxlength: '200' }); el.addEventListener('input', () => set(el.value)); return el; }
  }
}

/** 開啟新增／編輯表單；onSaved(row) */
export function openForm(type, { row, prefill, onSaved, title }) {
  const cfg = TYPES[type];
  const data = {};
  const errs = {};
  const key = newKey(row ? 'upd' : 'new');
  const fieldEl = (f) => {
    const initial = row ? row[f.name] : (prefill && prefill[f.name] !== undefined ? prefill[f.name] : null);
    const err = h('div', { class: 'err', role: 'alert' }); errs[f.name] = err;
    return h('div', { class: 'field', dataset: { field: f.name } }, h('label', { for: 'f-' + f.name, class: f.required ? 'req' : null }, f.label),
      inputFor(f, initial, row || (prefill && prefill._labels ? { _labels: prefill._labels } : null), (v) => { data[f.name] = v; err.textContent = ''; },
        (name, v) => { if (!row || (row[name] || null) !== (v || null)) data[name] = v || null; else delete data[name]; }), err);
  };
  if (prefill && !row) Object.keys(prefill).forEach((k) => { if (k !== '_labels') data[k] = prefill[k]; });
  const basic = cfg.fields.filter((f) => f.group === 'basic').map(fieldEl);
  const moreFields = cfg.fields.filter((f) => f.group === 'more');
  const moreBox = moreFields.length ? h('details', { class: 'more-fields', open: row && moreFields.some((f) => row[f.name] !== null && row[f.name] !== undefined && row[f.name] !== '') ? true : null },
    h('summary', null, '更多欄位（可之後再補）'), h('div', { class: 'stack' }, moreFields.map(fieldEl))) : null;
  const banner = h('div');
  let savedOk = false;
  const base = !row && prefill ? prefill : {};
  const isDirty = () => !savedOk && Object.keys(data).some((k) => k !== '_labels' && JSON.stringify(data[k] === undefined ? null : data[k]) !== JSON.stringify(base[k] === undefined ? null : base[k]));
  const guard = guardDirty(isDirty);
  async function save(confirmDuplicate) {
    banner.replaceChildren();
    const missing = cfg.fields.filter((f) => f.required && (row ? (f.name in data ? data[f.name] : row[f.name]) : data[f.name]) in { null: 1, undefined: 1, '': 1 });
    if (missing.length) { missing.forEach((f) => { errs[f.name].textContent = '必填'; }); const el = d.box.querySelector('[data-field="' + missing[0].name + '"]'); if (el) el.scrollIntoView({ block: 'center' }); return; }
    if (row && !Object.keys(data).length) { savedOk = true; d.close(); return; }
    try {
      const payload = row ? { type, id: row[cfg.idField], data, expected_row_version: row.row_version } : { type, data };
      if (confirmDuplicate) payload.confirm_duplicate = true;
      const r = await api(row ? 'entity.update' : 'entity.create', payload, confirmDuplicate ? key + '-dup' : key);
      const saved = r && r.replayed ? r.data : r;
      toast(row ? '已儲存' : '已建立' + cfg.label, 'ok');
      savedOk = true;
      d.close(); if (onSaved) onSaved(saved);
    } catch (e) {
      if (e.code === 'CONFLICT' && e.details && e.details.duplicate) {
        mount(banner, h('div', { class: 'danger-box stack' }, h('strong', null, '可能是重複資料'),
          e.details.matches.map((m) => h('div', null, h('a', { href: '#/view?type=' + m.type + '&id=' + encodeURIComponent(m.id), onclick: () => d.close() }, m.label), '　', h('span', { class: 'meta' }, m.reason))),
          h('button', { type: 'button', class: 'btn', onclick: () => save(true) }, '確認不是同一筆，仍要儲存')));
        banner.scrollIntoView({ block: 'center' });
      } else if (e.details && e.details.field && errs[e.details.field]) { errs[e.details.field].textContent = e.message; }
      else mount(banner, h('div', { class: 'danger-box' }, e.message));
    }
  }
  const btn = h('button', { class: 'btn primary', onclick: () => busy(btn, () => save(false)) }, h('span', { class: 'lbl' }, row ? '儲存' : '建立'));
  const d = dialog({ title: title || (row ? '編輯' + cfg.label : '新增' + cfg.label), drawer: true,
    body: h('div', { class: 'stack' }, banner, basic, moreBox), actions: [h('button', { class: 'btn ghost', onclick: () => d.close() }, '取消'), btn],
    beforeClose: guard.beforeClose, onClose: guard.release });
  return d;
}

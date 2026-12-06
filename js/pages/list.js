/**
 * 通用清單：搜尋、狀態篩選、手機卡片／電腦表格、分頁載入。
 */
import { h, mount, loading, errorState, empty, icon, isMobile } from '../ui.js';
import { api } from '../api.js';
import { TYPES, ENUMS } from '../entity-config.js';
import { openForm } from '../forms.js';
import { carVisual } from '../car-visual.js';

export function title(q) { const t = TYPES[q.get('type')]; return t ? t.label : '資料'; }

export async function render(el, ctx) {
  const type = ctx.query.get('type');
  const cfg = TYPES[type];
  if (!cfg) { mount(el, empty('未知的資料類型')); return; }
  let q = ctx.query.get('q') || '', page = 1, items = [], total = 0;
  const filters = {};
  const box = h('div');
  const WRITE = { vendors: ['gifts', 'purchase'], products: ['gifts', 'purchase'], announcements: ['rules', 'manage'], marketing: ['finance', 'post'] };
  const canWrite = ctx.can(...(WRITE[type] || ['customers', 'write']));
  async function load(reset) {
    if (reset) { page = 1; items = []; mount(box, loading()); }
    let r;
    try { r = await api('entity.list', { type, q: q || undefined, filters: Object.keys(filters).length ? filters : undefined, page, page_size: 30 }); }
    catch (e) { mount(box, errorState(e, () => load(true))); return; }
    items = items.concat(r.items); total = r.total;
    draw();
  }
  function draw() {
    if (!items.length) {
      mount(box, h('div', { class: 'state' }, h('p', null, q || Object.keys(filters).length ? '沒有符合的' + cfg.label : '還沒有' + cfg.label),
        canWrite && !q ? h('button', { class: 'btn primary', onclick: add }, icon('plus'), '新增' + cfg.label) : null));
      return;
    }
    const open = (r) => { location.hash = '#/view?type=' + type + '&id=' + encodeURIComponent(r[cfg.idField]); };
    const more = items.length < total ? h('button', { class: 'btn block', style: 'margin-top:12px', onclick: () => { page++; load(false); } }, `載入更多（${items.length}/${total}）`) : null;
    if (cfg.carline) {   // 以車型照片為主圖的卡片牆：一眼認出「紅色 UX」那位客戶
      mount(box, h('div', { class: 'car-cards' }, items.map((r) => h('a', { class: 'car-card', href: '#/view?type=' + type + '&id=' + encodeURIComponent(r[cfg.idField]) },
        h('div', { class: 'cc-img' }, carVisual(r._visual, { size: 'md', caption: false }), cfg.badge(r) ? h('span', { class: 'badge cc-badge' }, cfg.badge(r)) : null),
        h('div', { class: 'cc-body' }, h('strong', { class: 'cc-title' }, cfg.title(r) || '—'),
          h('div', { class: 'cc-car' }, cfg.carline(r) || '尚未指定車型'), h('div', { class: 'meta' }, cfg.sub(r)))))), more);
      return;
    }
    if (isMobile()) {
      mount(box, h('div', { class: 'list' }, items.map((r) => h('a', { class: 'list-item entity-row', href: '#/view?type=' + type + '&id=' + encodeURIComponent(r[cfg.idField]) },
        h('div', { class: 'grow' }, h('div', { class: 'title' }, cfg.title(r) || '—'), h('div', { class: 'meta' }, cfg.sub(r))),
        cfg.badge(r) ? h('span', { class: 'badge' }, cfg.badge(r)) : null))), more);
    } else {
      mount(box, h('div', { class: 'table-wrap' }, h('table', null,
        h('thead', null, h('tr', null, h('th', null, '名稱'), h('th', null, '摘要'), h('th', null, '狀態'), h('th', null, '更新'))),
        h('tbody', null, items.map((r) => h('tr', { class: 'clickable-row', tabindex: '0', onclick: () => open(r), onkeydown: (e) => { if (e.key === 'Enter') open(r); } },
          h('td', null, h('strong', null, cfg.title(r) || '—')), h('td', null, cfg.sub(r)), h('td', null, cfg.badge(r) ? h('span', { class: 'badge' }, cfg.badge(r)) : ''),
          h('td', { class: 'meta' }, (r.updated_at || '').slice(0, 10))))))), more);
    }
  }
  function add() { openForm(type, { onSaved: (row) => { location.hash = '#/view?type=' + type + '&id=' + encodeURIComponent(row[cfg.idField]); } }); }
  const search = h('input', { type: 'search', value: q, placeholder: '搜尋' + cfg.label, 'aria-label': '搜尋' + cfg.label });
  let t = null;
  search.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { q = search.value.trim(); load(true); }, 300); });
  const chipRows = cfg.filters.map(([field, en]) => {
    const opts = ENUMS[en];
    const wrap = h('div', { class: 'chips' });
    ['', ...Object.keys(opts)].forEach((k) => {
      const b = h('button', { type: 'button', class: 'chip sm', 'aria-pressed': String(k === ''), onclick: () => {
        wrap.querySelectorAll('.chip').forEach((c) => c.setAttribute('aria-pressed', 'false')); b.setAttribute('aria-pressed', 'true');
        if (k) filters[field] = k; else delete filters[field]; load(true);
      } }, k ? opts[k] : '全部');
      wrap.appendChild(b);
    });
    return wrap;
  });
  mount(el,
    h('div', { class: 'page-head' }, h('h2', null, cfg.label), h('div', { class: 'row' }, type === 'customers' && canWrite ? h('a', { class: 'btn ghost', href: '#/customer-import' }, '批次匯入') : null, canWrite ? h('button', { class: 'btn primary', onclick: add }, icon('plus'), '新增') : null)),
    h('div', { class: 'lobby-tools' }, h('div', { class: 'field' }, search), chipRows),
    box);
  load(true);
}

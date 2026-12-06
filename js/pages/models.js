/**
 * 車型大廳：手機為單欄大卡＋分類篩選；電腦為多欄卡片。點選進入版本與建議售價。
 * 價格只顯示公開建議售價；內部價格欄位由後端依權限過濾。
 */
import { h, mount, loading, errorState, empty, icon } from '../ui.js';
import { api } from '../api.js';
import { carVisual } from '../car-visual.js';

export const title = '車型大廳';

export function wan(v) {
  if (v === null || v === undefined) return null;
  const w = v / 10000;
  return (Number.isInteger(w) ? String(w) : w.toFixed(1).replace(/\.0$/, '')) + ' 萬';
}
export const ntd = (v) => (v === null || v === undefined ? '售價未設定' : 'NT$ ' + v.toLocaleString('zh-TW'));

function priceLine(m) {
  if (m.price_from === null) return h('span', { class: 'meta' }, '售價未設定');
  if (m.price_from === m.price_to) return h('span', { class: 'm-price' }, wan(m.price_from));
  return h('span', { class: 'm-price' }, wan(m.price_from), h('small', null, ' 起'));
}

export async function render(el, ctx) {
  mount(el, loading());
  let list;
  try { list = await api('catalog.list'); } catch (e) { mount(el, errorState(e, () => render(el, ctx))); return; }
  const canManage = ctx.can('rules', 'manage');
  if (!list.length) {
    mount(el, h('div', { class: 'page-head' }, h('h2', null, '車型大廳')),
      h('div', { class: 'state' }, h('p', null, '還沒有車型資料。'),
        canManage ? h('a', { class: 'btn primary', href: '#/catalog-import' }, '匯入車型資料') : h('p', { class: 'meta' }, '請 Owner 匯入車型資料')));
    return;
  }
  const cats = ['全部', ...new Set(list.map((m) => m.category).filter(Boolean))];
  let cat = ctx.query.get('cat') || '全部';
  let q = '';
  const grid = h('div', { class: 'model-grid' });
  const draw = () => {
    const items = list.filter((m) => (cat === '全部' || m.category === cat) && (!q || (m.series + m.name + (m.powertrains || []).join('')).toLowerCase().includes(q)));
    mount(grid, items.length ? items.map((m) => h('a', { class: 'model-card with-img', href: '#/model?id=' + encodeURIComponent(m.model_id) },
      h('div', { class: 'm-img' }, carVisual({ series: m.series, body_type: m.body_type, thumb: m.cover_thumb, colors: m.colors, color: m.cover_thumb ? null : (m.colors && m.colors[0] ? m.colors[0].name : null) }, { size: 'md', caption: false })),
      m.colors && m.colors.length ? h('div', { class: 'm-dots', 'aria-label': m.colors.length + ' 種顏色' }, m.colors.slice(0, 8).map((c) => h('span', { class: 'swatch', title: c.name, style: 'background:' + (c.hex || '#ccc') }))) : null,
      h('div', { class: 'm-head' }, h('span', { class: 'm-series' }, m.series), m.favorite ? h('span', { class: 'm-pin', 'aria-label': '常用' }) : null),
      h('div', { class: 'm-sub' }, [m.category, m.model_year ? m.model_year + ' 年式' : null].filter(Boolean).join('　')),
      h('div', { class: 'm-foot' }, priceLine(m), h('span', { class: 'meta' }, m.variant_count + ' 個版本')),
      h('div', { class: 'm-tags' }, (m.powertrains || []).map((p) => h('span', { class: 'badge' }, p)))))
      : empty('沒有符合的車型'));
  };
  const chips = h('div', { class: 'chips', role: 'group', 'aria-label': '分類' }, cats.map((c) => {
    const b = h('button', { class: 'chip', type: 'button', 'aria-pressed': String(c === cat), onclick: () => {
      cat = c; chips.querySelectorAll('.chip').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); draw();
    } }, c);
    return b;
  }));
  const search = h('input', { type: 'search', placeholder: '搜尋車系或動力，例如 RX、油電', 'aria-label': '搜尋車型' });
  search.addEventListener('input', () => { q = search.value.trim().toLowerCase(); draw(); });
  mount(el,
    h('div', { class: 'page-head' }, h('h2', null, '車型大廳'), h('div', { class: 'row' }, h('a', { class: 'btn', href: '#/compare' }, '車型比較'), h('a', { class: 'btn', href: '#/loan' }, '貸款試算'), canManage ? h('a', { class: 'btn', href: '#/batch-price' }, '批次調價') : null, canManage ? h('a', { class: 'btn', href: '#/catalog-import' }, icon('download'), '匯入／更新資料') : null)),
    h('div', { class: 'lobby-tools' }, h('div', { class: 'field' }, search), chips),
    grid,
    h('p', { class: 'meta', style: 'margin-top:24px' }, '價格為建議售價（新台幣），正式價格以原廠公告及公司價目表為準。'));
  draw();
}

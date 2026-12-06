/**
 * 車輛視覺：有上傳照片就顯示照片縮圖；沒有時依車身類型畫出「塗上該顏色」的車型剪影（原創通用造型，非任何品牌圖像）。
 * 也提供：圖片壓縮（上傳前在手機上縮圖）、點圖選車器（車型 → 顏色 → 版本）。
 */
import { h, mount } from './ui.js';
import { api } from './api.js';

const SVG = 'http://www.w3.org/2000/svg';
export const GENERIC_COLORS = [
  { name: '白', hex: '#F1F1EE' }, { name: '銀', hex: '#BCC0C4' }, { name: '灰', hex: '#62666B' }, { name: '黑', hex: '#1C1D1F' },
  { name: '紅', hex: '#A3202A' }, { name: '藍', hex: '#2E4F7C' }, { name: '綠', hex: '#3F5C49' }, { name: '棕', hex: '#7A5238' }, { name: '金', hex: '#B39A62' }
];
const KEYWORDS = [['白', '#F1F1EE'], ['銀', '#BCC0C4'], ['鈦', '#8E8A80'], ['灰', '#62666B'], ['黑', '#1C1D1F'], ['紅', '#A3202A'], ['藍', '#2E4F7C'], ['綠', '#3F5C49'], ['銅', '#8C5A3C'], ['棕', '#7A5238'], ['金', '#B39A62'], ['紫', '#4E3B5C'], ['黃', '#C9A227']];

export function colorHex(name, modelColors) {
  if (!name) return null;
  const n = String(name);
  const exact = (modelColors || []).find((c) => c.name === n || n.includes(c.name) || c.name.includes(n));
  if (exact && exact.hex) return exact.hex;
  const k = KEYWORDS.find(([w]) => n.includes(w));
  return k ? k[1] : null;
}

// 側面剪影（viewBox 0 0 240 100）：車身、車窗、輪子
const SHAPES = {
  SUV: { body: 'M18 70 L20 56 Q22 48 34 46 L62 44 L84 26 Q90 22 100 22 L168 22 Q180 22 188 30 L204 46 Q222 48 224 58 L226 70 Q226 74 220 74 L22 74 Q18 74 18 70 Z', glass: 'M90 30 L104 27 L134 27 L134 44 L74 45 Z M140 27 L166 27 Q174 27 180 33 L192 44 L140 44 Z', wheels: [[62, 74, 15], [186, 74, 15]] },
  SEDAN: { body: 'M12 70 L14 60 Q16 52 30 50 L68 46 L94 30 Q102 26 112 26 L150 26 Q162 26 172 34 L190 48 L218 52 Q228 54 228 62 L228 70 Q228 74 222 74 L18 74 Q12 74 12 70 Z', glass: 'M100 33 L112 30 L134 30 L134 46 L80 47 Z M140 30 L150 30 Q160 30 168 36 L180 46 L140 46 Z', wheels: [[58, 74, 14], [186, 74, 14]] },
  MPV: { body: 'M16 70 L18 50 Q20 40 34 38 L52 36 L66 18 Q70 14 80 14 L200 14 Q214 14 218 26 L224 56 L226 70 Q226 74 220 74 L22 74 Q16 74 16 70 Z', glass: 'M72 21 L82 19 L120 19 L120 38 L58 38 Z M126 19 L164 19 L164 38 L126 38 Z M170 19 L204 19 Q210 19 212 26 L214 38 L170 38 Z', wheels: [[58, 74, 14], [190, 74, 14]] },
  COUPE: { body: 'M10 70 L12 62 Q14 54 28 52 L76 46 L106 30 Q114 26 124 26 L150 26 Q164 27 176 38 L194 50 L222 54 Q230 56 230 64 L230 70 Q230 74 224 74 L16 74 Q10 74 10 70 Z', glass: 'M112 33 L124 30 L146 30 Q156 31 166 40 L172 46 L92 47 Z', wheels: [[60, 74, 14], [188, 74, 14]] },
  HATCH: { body: 'M20 70 L22 58 Q24 50 36 48 L66 45 L88 28 Q94 24 104 24 L176 24 Q186 24 192 32 L206 52 L218 56 Q222 58 222 64 L222 70 Q222 74 216 74 L26 74 Q20 74 20 70 Z', glass: 'M94 31 L106 28 L138 28 L138 45 L78 46 Z M144 28 L174 28 Q180 28 184 34 L192 45 L144 45 Z', wheels: [[64, 74, 14], [184, 74, 14]] }
};

function lum(hex) { const n = parseInt(hex.slice(1), 16); return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255; }

export function silhouette(bodyType, hex, label) {
  const shape = SHAPES[bodyType] || SHAPES.SUV;
  const fill = hex || '#9DA2A7';
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 240 100');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', label || '車輛示意圖');
  const id = 'g' + Math.random().toString(36).slice(2, 8);
  const el = (tag, attrs) => { const e = document.createElementNS(SVG, tag); Object.entries(attrs).forEach(([k, v]) => e.setAttribute(k, v)); svg.appendChild(e); return e; };
  const defs = el('defs', {});
  const lg = document.createElementNS(SVG, 'linearGradient');
  lg.setAttribute('id', id); lg.setAttribute('x1', '0'); lg.setAttribute('y1', '0'); lg.setAttribute('x2', '0'); lg.setAttribute('y2', '1');
  [['0', 'rgba(255,255,255,.38)'], ['.45', 'rgba(255,255,255,0)'], ['1', 'rgba(0,0,0,.22)']].forEach(([o, c]) => { const s = document.createElementNS(SVG, 'stop'); s.setAttribute('offset', o); s.setAttribute('stop-color', c); lg.appendChild(s); });
  defs.appendChild(lg);
  el('ellipse', { cx: '120', cy: '88', rx: '104', ry: '6', fill: 'rgba(0,0,0,.12)' });
  el('path', { d: shape.body, fill, stroke: lum(fill) > 0.85 ? 'rgba(0,0,0,.25)' : 'none', 'stroke-width': '1' });
  el('path', { d: shape.body, fill: `url(#${id})` });
  el('path', { d: shape.glass, fill: lum(fill) < 0.25 ? 'rgba(170,185,200,.55)' : 'rgba(30,36,44,.72)' });
  shape.wheels.forEach(([cx, cy, r]) => { el('circle', { cx, cy, r, fill: '#1A1B1D' }); el('circle', { cx, cy, r: String(r * 0.55), fill: '#8D9196' }); el('circle', { cx, cy, r: String(r * 0.18), fill: '#3A3C3F' }); });
  return svg;
}

/** 主圖：照片縮圖優先，否則上色剪影 */
export function carVisual(v, opts) {
  opts = opts || {};
  const box = h('div', { class: 'car-visual ' + (opts.size || 'md') });
  if (!v) { box.appendChild(silhouette('SUV', null, '未指定車型')); box.classList.add('empty'); return box; }
  const hex = v.hex || colorHex(v.color, v.colors);
  const label = [v.color, v.series].filter(Boolean).join(' ') || '車輛';
  if (v.thumb) box.appendChild(h('img', { src: v.thumb, alt: label, loading: 'lazy' }));
  else box.appendChild(silhouette(v.body_type, hex, label + '（示意）'));
  if (opts.caption !== false && (v.color || v.series)) box.appendChild(h('div', { class: 'cv-cap' }, hex ? h('span', { class: 'swatch', style: 'background:' + hex }) : null, label));
  return box;
}

/** 上傳前壓縮：回傳 { base64, dataUrl, mime } */
export function resizeImage(file, max, quality) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      let q = quality, dataUrl = c.toDataURL('image/jpeg', q);
      while (max <= 480 && dataUrl.length > 38000 && q > 0.35) { q -= 0.1; dataUrl = c.toDataURL('image/jpeg', q); }
      resolve({ dataUrl, base64: dataUrl.split(',')[1], mime: 'image/jpeg' });
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('這個圖片格式無法在此瀏覽器處理，請改用 JPG 或 PNG')); };
    img.src = url;
  });
}

let catalogP = null;
export function catalogList(force) { if (!catalogP || force) catalogP = api('catalog.list').catch((e) => { catalogP = null; throw e; }); return catalogP; }
const detailCache = {};
function detail(id) { if (!detailCache[id]) detailCache[id] = api('catalog.detail', { model_id: id }).catch((e) => { delete detailCache[id]; throw e; }); return detailCache[id]; }

/**
 * 點圖選車：① 點車型圖卡 ② 點顏色（預覽即時變色或換成該色照片）③ 點版本
 * onChange({ variant_id, variant, color, model_id })
 */
export function carPicker(initial, onChange) {
  const st = Object.assign({ variant_id: null, color: null, model_id: null, variant: null }, initial || {});
  const grid = h('div', { class: 'cp-grid' });
  const stage = h('div', { class: 'cp-stage' });
  const emit = () => onChange(Object.assign({}, st));
  (async () => {
    let list;
    try { list = await catalogList(); } catch (e) { mount(grid, h('p', { class: 'err' }, e.message)); return; }
    if (!list.length) { mount(grid, h('p', { class: 'meta' }, '尚無車型資料，請先到車型大廳匯入')); return; }
    if (st.variant_id && !st.model_id) {
      for (const m of list) { try { const d = await detail(m.model_id); if (d.variants.some((v) => v.variant_id === st.variant_id)) { st.model_id = m.model_id; break; } } catch (e) { /* 略過 */ } }
    }
    mount(grid, list.map((m) => {
      const card = h('button', { type: 'button', class: 'cp-card' + (m.model_id === st.model_id ? ' on' : ''), 'aria-pressed': String(m.model_id === st.model_id), onclick: () => {
        grid.querySelectorAll('.cp-card').forEach((c) => { c.classList.remove('on'); c.setAttribute('aria-pressed', 'false'); });
        card.classList.add('on'); card.setAttribute('aria-pressed', 'true');
        if (st.model_id !== m.model_id) { st.model_id = m.model_id; st.variant_id = null; st.variant = null; emit(); }
        drawStage(m);
      } }, carVisual({ series: m.series, body_type: m.body_type, thumb: m.cover_thumb, colors: m.colors }, { size: 'sm', caption: false }), h('span', { class: 'cp-name' }, m.series));
      return card;
    }));
    const sel = list.find((m) => m.model_id === st.model_id);
    if (sel) drawStage(sel);
  })();

  async function drawStage(m) {
    const preview = h('div', { class: 'cp-preview' });
    const showPreview = () => mount(preview, carVisual({ series: m.series, body_type: m.body_type, color: st.color, colors: m.colors,
      thumb: st.color ? (Object.entries(m.color_thumbs || {}).find(([k]) => k === st.color || st.color.includes(k) || k.includes(st.color)) || [])[1] || null : m.cover_thumb }, { size: 'lg' }));
    const palette = (m.colors && m.colors.length ? m.colors : GENERIC_COLORS);
    const swatches = h('div', { class: 'cp-swatches', role: 'group', 'aria-label': '顏色' }, palette.map((c) => {
      const b = h('button', { type: 'button', class: 'cp-swatch', 'aria-pressed': String(st.color === c.name), title: c.name, onclick: () => {
        swatches.querySelectorAll('.cp-swatch').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); other.value = ''; st.color = c.name; showPreview(); emit();
      } }, h('span', { class: 'dot', style: 'background:' + (c.hex || colorHex(c.name) || '#ccc') }), h('span', null, c.name));
      return b;
    }));
    const other = h('input', { placeholder: '其他顏色名稱', maxlength: '20', 'aria-label': '其他顏色', value: st.color && !palette.some((c) => c.name === st.color) ? st.color : '' });
    other.addEventListener('input', () => { swatches.querySelectorAll('.cp-swatch').forEach((x) => x.setAttribute('aria-pressed', 'false')); st.color = other.value.trim() || null; showPreview(); emit(); });
    const variants = h('div', { class: 'chips' }, h('span', { class: 'meta' }, '載入版本…'));
    mount(stage, preview, h('div', { class: 'cp-label' }, '顏色'), swatches, other, h('div', { class: 'cp-label' }, '版本'), variants);
    showPreview();
    try {
      const d = await detail(m.model_id);
      mount(variants, d.variants.filter((v) => v.active).map((v) => {
        const b = h('button', { type: 'button', class: 'chip', 'aria-pressed': String(v.variant_id === st.variant_id), onclick: () => {
          variants.querySelectorAll('.chip').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); st.variant_id = v.variant_id; st.variant = v.name; emit();
        } }, v.name, v.price && v.price.msrp ? h('small', { class: 'meta' }, '　' + (v.price.msrp / 10000) + ' 萬') : null);
        return b;
      }));
    } catch (e) { mount(variants, h('p', { class: 'err' }, e.message)); }
  }
  return h('div', { class: 'car-picker' }, grid, stage);
}

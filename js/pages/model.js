/**
 * 單一車型：版本依動力分組，顯示建議售價；Owner 可設定售價（新增價格版本，不覆寫）。
 */
import { h, mount, loading, errorState, toast, dialog, newKey, busy, fmtDateTime, confirmDanger, icon } from '../ui.js';
import { api } from '../api.js';
import { wan, ntd } from './models.js';
import { carVisual, colorHex, resizeImage, GENERIC_COLORS, catalogList } from '../car-visual.js';

const BODY = { SUV: '休旅', SEDAN: '房車', MPV: 'MPV', COUPE: '跑車', HATCH: '掀背' };

/** 車型展示區：大圖＋色票切換（有該色照片就顯示照片，否則顯示上色剪影） */
function showroom(m, canManage, reload) {
  const stage = h('div', { class: 'sr-stage' });
  let color = null;
  const thumbFor = (c) => { if (!c) return m.cover_thumb; const e = Object.entries(m.color_thumbs || {}).find(([k]) => k === c || c.includes(k) || k.includes(c)); return e ? e[1] : null; };
  const draw = () => mount(stage, carVisual({ series: m.series, body_type: m.body_type, color, colors: m.colors, thumb: thumbFor(color) }, { size: 'xl' }),
    color && !thumbFor(color) ? h('p', { class: 'meta sr-note' }, '尚無這個顏色的照片，目前顯示示意色' + (canManage ? '，可在下方上傳' : '')) : null);
  const palette = m.colors && m.colors.length ? m.colors : [];
  const swatches = h('div', { class: 'cp-swatches' }, palette.map((c) => {
    const b = h('button', { type: 'button', class: 'cp-swatch', 'aria-pressed': 'false', onclick: () => {
      color = color === c.name ? null : c.name; swatches.querySelectorAll('.cp-swatch').forEach((x) => x.setAttribute('aria-pressed', String(x === b && !!color))); draw();
    } }, h('span', { class: 'dot', style: 'background:' + (c.hex || colorHex(c.name) || '#ccc') }), h('span', null, c.name));
    return b;
  }));
  draw();
  return h('section', { class: 'showroom' }, stage, palette.length ? swatches : h('p', { class: 'meta' }, canManage ? '尚未設定顏色，可在下方「外觀設定」新增。' : '尚未設定顏色'));
}

/** 圖片庫：上傳（自動縮圖、指定顏色）、設為封面、刪除 */
function gallery(m, canManage, reload) {
  const grid = h('div', { class: 'gal-grid' }, (m.images || []).map((img) => h('figure', { class: 'gal-item' + (img.is_cover ? ' cover' : '') },
    img.thumb ? h('img', { src: img.thumb, alt: (img.color || '') + ' ' + m.series, loading: 'lazy' }) : h('div', { class: 'meta' }, '無縮圖'),
    h('figcaption', null, h('span', { class: 'spacer' }, img.color || '未標顏色', img.is_cover ? '・封面' : ''),
      canManage && !img.is_cover ? h('button', { class: 'btn ghost sm', onclick: async () => {
        try { await api('catalog.setCover', { model_id: m.model_id, document_id: img.document_id }, newKey('cover')); toast('已設為封面', 'ok'); catalogList(true).catch(() => {}); reload(); } catch (e) { toast(e.message, 'bad'); }
      } }, '設為封面') : null,
      canManage ? h('button', { class: 'btn ghost sm', onclick: async () => {
        const c = await confirmDanger({ title: '刪除圖片', impact: (img.color || '') + ' ' + m.series + ' 的照片（可由備份救援中心復原）', confirmText: '刪除', requireReason: true });
        if (!c.ok) return;
        try { await api('documents.delete', { document_id: img.document_id, reason: c.reason, expected_row_version: img.row_version }, newKey('img-del')); toast('已刪除', 'ok'); catalogList(true).catch(() => {}); reload(); } catch (e) { toast(e.message, 'bad'); }
      } }, '刪除') : null))));
  if (!canManage) return (m.images || []).length ? h('section', null, h('h3', null, '照片'), grid) : null;
  let color = null;
  const palette = (m.colors && m.colors.length ? m.colors : GENERIC_COLORS);
  const colorChips = h('div', { class: 'chips' }, palette.map((c) => {
    const b = h('button', { type: 'button', class: 'chip sm', 'aria-pressed': 'false', onclick: () => { color = color === c.name ? null : c.name; colorChips.querySelectorAll('.chip').forEach((x) => x.setAttribute('aria-pressed', String(x === b && !!color))); } },
      h('span', { class: 'swatch', style: 'background:' + (c.hex || colorHex(c.name) || '#ccc') }), c.name);
    return b;
  }));
  const asCover = h('input', { type: 'checkbox', id: 'g-cover' });
  const file = h('input', { type: 'file', class: 'sr-only', accept: 'image/*', id: 'g-file' });
  const status = h('div', { class: 'meta', role: 'status' });
  file.addEventListener('change', async () => {
    const f = file.files[0]; if (!f) return;
    try {
      status.textContent = '壓縮圖片中…';
      const big = await resizeImage(f, 1600, 0.85);
      const small = await resizeImage(f, 360, 0.72);
      status.textContent = '上傳中…';
      const key = newKey('model-img');
      await api('documents.upload', { entity_type: 'Models', entity_id: m.model_id, filename: (m.series + (color ? '-' + color : '') + '.jpg'), mime: 'image/jpeg', base64: big.base64, kind: '車型照片',
        color: color || undefined, thumb: small.dataUrl, set_cover: asCover.checked || undefined, idempotency_key: key }, key);
      toast('已上傳' + (color ? color + ' ' : '') + m.series + ' 照片', 'ok'); catalogList(true).catch(() => {}); reload();
    } catch (e) { status.textContent = ''; toast(e.message, 'bad'); }
    file.value = '';
  });
  return h('section', null, h('h3', null, '照片'),
    h('div', { class: 'card stack' }, h('div', { class: 'field' }, h('label', null, '這張照片是什麼顏色'), colorChips, h('div', { class: 'hint' }, '標上顏色後，選到同色車的客戶會自動用這張當主圖')),
      h('label', { class: 'check' }, asCover, ' 設為車型封面'),
      h('label', { class: 'btn primary', for: 'g-file' }, icon('plus'), '選擇照片或拍照'), file, status,
      h('p', { class: 'meta' }, '照片存放在你的私人 Google 雲端硬碟「01_車型圖片與型錄」，會在手機上先壓縮再上傳。請使用你有權使用的照片（例如自己拍攝的展示車）。')),
    (m.images || []).length ? grid : h('p', { class: 'meta' }, '尚無照片，目前以示意剪影顯示'));
}

const INTERNAL = [['msrp', '建議售價'], ['settlement', '公司結算金額'], ['invoice_basis', '公司發票基準'], ['minimum_price', '公司核准底價'], ['discount', '基本折扣'],
  ['allowable_concession', '可運用讓利'], ['bonus', '基本銷售獎金'], ['default_delivery_cost', '預設交車成本']];

/** 內部價格（僅有內部價格權限者可見）：每次修改新增價格版本，已被訂單引用的版本不覆寫 */
function internalPricing(m, canWrite) {
  const box = h('div', { class: 'list' }, h('p', { class: 'meta' }, '載入中…'));
  async function load() {
    let rows;
    try { rows = await api('pricing.get', { model_id: m.model_id }); } catch (e) { mount(box, h('p', { class: 'meta' }, e.message)); return; }
    mount(box, rows.filter((r) => r.active).map((r) => {
      const p = r.price || {};
      const cell = (k) => h('div', { class: 'ip-cell' }, h('span', { class: 'meta' }, INTERNAL.find((x) => x[0] === k)[1]), h('strong', { class: p[k] === null || p[k] === undefined ? 'unset' : '' }, p[k] === null || p[k] === undefined ? '未設定' : wan(p[k])));
      return h('div', { class: 'list-item ip-row' }, h('div', { class: 'grow' }, h('div', { class: 'title' }, r.name), h('div', { class: 'ip-grid' }, ['settlement', 'minimum_price', 'bonus', 'default_delivery_cost'].map(cell))),
        canWrite ? h('button', { class: 'btn sm', onclick: () => editDialog(r) }, '設定') : null);
    }));
  }
  function editDialog(r) {
    const p = r.price || {};
    const inputs = {};
    const from = h('input', { id: 'ip-from', type: 'date', value: new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10) });
    const reason = h('input', { id: 'ip-reason', maxlength: '200', placeholder: '例如：公司 2026/12 結算價目表' });
    const group = h('input', { id: 'ip-group', maxlength: '40', value: p.bonus_group || '', placeholder: '台數獎金群組，可留空' });
    const err = h('div', { class: 'err', role: 'alert' });
    const key = newKey('ipr');
    const save = h('button', { class: 'btn primary', onclick: () => busy(save, async () => {
      err.textContent = '';
      const body = { variant_id: r.variant_id, effective_from: from.value, reason: reason.value.trim(), bonus_group: group.value.trim() || null };
      INTERNAL.forEach(([k]) => { body[k] = inputs[k].value === '' ? null : Math.round(Number(inputs[k].value)); });
      try { await api('pricing.set', body, key); toast('已儲存內部價格', 'ok'); d.close(); load(); } catch (e) { err.textContent = e.message; }
    }) }, h('span', { class: 'lbl' }, '儲存'));
    const d = dialog({ title: r.name, drawer: true, body: h('div', { class: 'stack' },
      h('p', { class: 'meta' }, '留空代表「未設定」，成交試算會顯示不可試算，不會當作 0。已被訂單引用的價格版本不會被覆寫。'),
      INTERNAL.map(([k, l]) => { const el = h('input', { id: 'ip-' + k, type: 'number', inputmode: 'numeric', min: '0', step: '1000', value: p[k] ?? '' }); inputs[k] = el;
        const hint = h('span', { class: 'meta' }, p[k] ? wan(p[k]) : ''); el.addEventListener('input', () => { hint.textContent = wan(el.value); });
        return h('div', { class: 'field' }, h('label', { for: 'ip-' + k }, l + '（元）'), h('div', { class: 'row' }, el, hint)); }),
      h('div', { class: 'field' }, h('label', { for: 'ip-group' }, '獎金群組'), group),
      h('div', { class: 'field' }, h('label', { for: 'ip-from', class: 'req' }, '生效日'), from),
      h('div', { class: 'field' }, h('label', { for: 'ip-reason', class: 'req' }, '價格依據'), reason), err),
      actions: [h('button', { class: 'btn ghost', onclick: () => d.close() }, '取消'), save] });
  }
  load();
  return h('section', null, h('div', { class: 'row' }, h('h3', { class: 'spacer' }, '內部價格'), h('span', { class: 'badge' }, '僅內部可見')), box);
}

/** 本車型目前的優惠（候選與適用） */
function promoStrip(m) {
  const box = h('div');
  const v = m.variants.find((x) => x.active);
  if (!v) return null;
  api('promotions.forVariant', { variant_id: v.variant_id }).then((list) => mount(box, list.length ? h('div', { class: 'chips' }, list.map((x) => h('span', { class: 'badge' }, x.name + (x.amount ? '　' + wan(x.amount) : ''))))
    : null)).catch(() => mount(box));
  return box;
}

/** 外觀設定：車身類型、色票（名稱＋色碼） */
function appearance(m, reload) {
  let body = m.body_type || 'SUV';
  const rows = (m.colors || []).map((c) => ({ name: c.name, hex: c.hex || '#999999' }));
  const list = h('div', { class: 'stack' });
  const bodyChips = h('div', { class: 'chips' }, Object.keys(BODY).map((k) => {
    const b = h('button', { type: 'button', class: 'chip sm', 'aria-pressed': String(k === body), onclick: () => { body = k; bodyChips.querySelectorAll('.chip').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); } }, BODY[k]);
    return b;
  }));
  const drawRows = () => mount(list, rows.map((r, i) => {
    const hex = h('input', { type: 'color', value: r.hex, 'aria-label': r.name + ' 色碼' });
    hex.addEventListener('input', () => { r.hex = hex.value; });
    const name = h('input', { value: r.name, maxlength: '20', 'aria-label': '顏色名稱' });
    name.addEventListener('input', () => { r.name = name.value; });
    return h('div', { class: 'row' }, hex, name, h('button', { type: 'button', class: 'btn ghost sm', onclick: () => { rows.splice(i, 1); drawRows(); } }, '移除'));
  }));
  drawRows();
  const err = h('div', { class: 'err', role: 'alert' });
  const key = newKey('appear');
  const save = h('button', { class: 'btn primary', onclick: () => busy(save, async () => {
    err.textContent = '';
    const colors = rows.map((r) => ({ name: r.name.trim(), hex: r.hex })).filter((r) => r.name);
    try { await api('catalog.setAppearance', { model_id: m.model_id, body_type: body, colors, expected_row_version: m.row_version }, key); toast('已儲存外觀設定', 'ok'); catalogList(true).catch(() => {}); reload(); }
    catch (e) { err.textContent = e.message; }
  }) }, h('span', { class: 'lbl' }, '儲存外觀設定'));
  return h('details', { class: 'card', style: 'margin-top:20px' }, h('summary', null, '外觀設定（車身類型、顏色）'),
    h('div', { class: 'stack', style: 'margin-top:12px' }, h('div', { class: 'field' }, h('label', null, '車身類型（沒有照片時用來畫示意剪影）'), bodyChips),
      h('div', { class: 'field' }, h('label', null, '顏色'), list, h('button', { type: 'button', class: 'btn ghost', onclick: () => { rows.push({ name: '', hex: '#888888' }); drawRows(); } }, icon('plus'), '新增顏色')),
      h('p', { class: 'meta' }, '色碼僅用於畫面示意，不代表原廠實際色彩。'), err, save));
}

export function title() { return '車型'; }

function priceDialog(v, reload) {
  const msrp = h('input', { id: 'pd-msrp', type: 'number', inputmode: 'numeric', min: '0', step: '1000', value: v.price && v.price.msrp !== null ? v.price.msrp : '' });
  const from = h('input', { id: 'pd-from', type: 'date', value: new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10) });
  const reason = h('input', { id: 'pd-reason', maxlength: '200', placeholder: '例如：和泰 2026/12 價目表' });
  const err = h('div', { class: 'err', role: 'alert' });
  const key = newKey('price');
  const save = h('button', { class: 'btn primary', onclick: () => busy(save, async () => {
    err.textContent = '';
    const n = Number(msrp.value);
    if (!msrp.value || !Number.isInteger(n) || n < 0) { err.textContent = '請輸入以「元」為單位的整數，例如 1710000'; return; }
    if (reason.value.trim().length < 2) { err.textContent = '請填寫價格依據'; return; }
    try { await api('catalog.setPrice', { variant_id: v.variant_id, msrp: n, effective_from: from.value, reason: reason.value.trim() }, key); toast('已更新建議售價', 'ok'); d.close(); reload(); }
    catch (e) { err.textContent = e.message; }
  }) }, h('span', { class: 'lbl' }, '儲存'));
  const preview = h('div', { class: 'meta' });
  msrp.addEventListener('input', () => { preview.textContent = msrp.value ? '＝ ' + (wan(Number(msrp.value)) || '') : ''; });
  const d = dialog({ title: v.name, body: h('div', { class: 'stack' },
    h('div', { class: 'field' }, h('label', { for: 'pd-msrp', class: 'req' }, '建議售價（元）'), msrp, preview),
    h('div', { class: 'field' }, h('label', { for: 'pd-from', class: 'req' }, '生效日'), from),
    h('div', { class: 'field' }, h('label', { for: 'pd-reason', class: 'req' }, '價格依據'), reason, err),
    h('p', { class: 'meta' }, '會新增一個價格版本，原價格保留為歷史，已建立的報價與訂單不受影響。')),
    actions: [h('button', { class: 'btn ghost', onclick: () => d.close() }, '取消'), save] });
}

export async function render(el, ctx) {
  const id = ctx.query.get('id');
  const reload = () => render(el, ctx);
  mount(el, loading());
  let m;
  try { m = await api('catalog.detail', { model_id: id }); } catch (e) { mount(el, errorState(e, reload)); return; }
  document.title = m.series + '｜SALES OS';
  const canManage = ctx.can('rules', 'manage');
  const groups = {};
  m.variants.filter((v) => v.active).forEach((v) => { (groups[v.powertrain || '其他'] = groups[v.powertrain || '其他'] || []).push(v); });
  mount(el,
    h('a', { class: 'back', href: '#/models' }, '← 車型大廳'),
    h('header', { class: 'model-hero' },
      h('h2', { class: 'm-series big' }, m.series),
      h('p', { class: 'm-sub' }, [m.brand, m.category, BODY[m.body_type] !== m.category ? BODY[m.body_type] : null, m.model_year ? m.model_year + ' 年式' : null].filter(Boolean).join('　')),
      h('p', { class: 'hero-price' }, m.price_from === null ? '售價未設定' : (m.price_from === m.price_to ? wan(m.price_from) : wan(m.price_from) + ' – ' + wan(m.price_to))),
      m.note ? h('div', { class: 'notice warn' }, m.note) : null,
      canManage ? h('button', { class: 'btn ghost', onclick: async () => {
        try { await api('catalog.setFavorite', { model_id: m.model_id, favorite: !m.favorite, expected_row_version: m.row_version }, newKey('fav')); toast(m.favorite ? '已取消常用' : '已設為常用（排在大廳最前面）', 'ok'); reload(); }
        catch (e) { toast(e.message, 'bad'); }
      } }, m.favorite ? '取消常用' : '設為常用') : null),
    showroom(m, canManage, reload),
    promoStrip(m),
    ctx.can('internal_pricing', 'read') ? h('div', { class: 'row', style: 'margin:12px 0' }, h('a', { class: 'btn primary', href: '#/deal?variant=' + encodeURIComponent((m.variants.find((v) => v.active) || {}).variant_id || '') }, '用這台試算')) : null,
    Object.keys(groups).map((g) => h('section', null, h('h3', null, g),
      h('div', { class: 'list' }, groups[g].map((v) => h('div', { class: 'list-item variant-row' },
        h('div', { class: 'grow' }, h('div', { class: 'title' }, v.name),
          h('div', { class: 'meta' }, [v.seats ? v.seats + ' 人座' : null, v.price && v.price.effective_from ? '自 ' + v.price.effective_from.replace(/-/g, '/') + ' 起' : null].filter(Boolean).join('　'))),
        h('div', { class: 'v-price' }, h('div', { class: 'v-wan' }, v.price && v.price.msrp !== null ? wan(v.price.msrp) : '—'), h('div', { class: 'meta' }, ntd(v.price ? v.price.msrp : null))),
        canManage ? h('button', { class: 'btn', onclick: () => priceDialog(v, reload) }, '設定售價') : null))))),
    m.source ? h('p', { class: 'meta source' }, '資料來源：', m.source.url ? h('a', { href: m.source.url, target: '_blank', rel: 'noopener noreferrer' }, m.source.title || m.source.url) : (m.source.title || ''),
      m.source.published ? '（' + m.source.published + '）' : '') : null,
    canManage && m.price_history && m.price_history.length ? h('details', { class: 'card', style: 'margin-top:20px' }, h('summary', null, '價格版本紀錄'),
      h('div', { class: 'table-wrap', style: 'margin-top:12px' }, h('table', null,
        h('thead', null, h('tr', null, ['版本', '建議售價', '生效', '結束', '依據'].map((t) => h('th', null, t)))),
        h('tbody', null, m.price_history.map((p) => { const v = m.variants.find((x) => x.variant_id === p.variant_id);
          return h('tr', null, h('td', null, (v ? v.name : '') + ' v' + p.version), h('td', { class: 'num' }, ntd(p.msrp)), h('td', null, p.effective_from), h('td', null, p.effective_to || '—'), h('td', null, p.note || '')); }))))) : null,
    ctx.can('internal_pricing', 'read') ? internalPricing(m, ctx.can('internal_pricing', 'write')) : null,
    gallery(m, canManage, reload),
    canManage ? appearance(m, reload) : null,
    h('p', { class: 'meta', style: 'margin-top:16px' }, '建議售價僅供參考，正式價格以原廠公告及公司價目表為準。'));
}

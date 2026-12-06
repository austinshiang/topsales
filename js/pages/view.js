/**
 * 通用詳情：重點資訊、編輯、刪除（需原因）、關聯資料（可直接新增並自動帶入）、文件照片、車主／車牌歷史。
 */
import { h, mount, loading, errorState, toast, confirmDanger, newKey, icon, dialog, busy, fmtDateTime, downloadBlob } from '../ui.js';
import { zipStore, bytesToBase64 } from '../export.js';
import { api } from '../api.js';
import { TYPES, ENUMS, RELATED } from '../entity-config.js';
import { openForm, wan } from '../forms.js';
import { formDialog } from '../finance-ui.js';
import { openIssueForm, STATE as GSTATE } from './gifts.js';
import { carVisual } from '../car-visual.js';
import { openOrderForm, STATE as OSTATE } from './orders.js';
import { openQuoteForm, QSTATE, QTYPE } from './quotes.js';
import { openTemplateDialog } from '../template-dialog.js';
import { dossierSection } from '../vehicle-dossier.js';
import { resizeImage } from '../car-visual.js';

export function title(q) { const t = TYPES[q.get('type')]; return t ? t.label : '資料'; }

function valueText(f, r) {
  const v = r[f.name];
  if (v === null || v === undefined || v === '') return null;
  if (f.type === 'variant') return [f.colorField ? r[f.colorField] : null, (r._labels && r._labels[f.name]) || v].filter(Boolean).join('　');
  if (f.type === 'fk') return (r._labels && r._labels[f.name]) || v;
  if (f.type === 'enum') return ENUMS[f.options][v] || v;
  if (f.type === 'money') return 'NT$ ' + Number(v).toLocaleString('zh-TW') + '（' + wan(v) + '）';
  if (f.type === 'date') return v.replace(/-/g, '/');
  return String(v);
}

const OCR_KINDS = [['VEHICLE_LICENSE', '行照'], ['INSURANCE_POLICY', '保單'], ['RECEIPT', '收據發票'], ['OTHER', '其他（只存備註）']];
function ocrDialog(d) {
  const guess = /行照/.test(d.kind) ? 'VEHICLE_LICENSE' : /保單/.test(d.kind) ? 'INSURANCE_POLICY' : /發票|收據/.test(d.kind) ? 'RECEIPT' : null;
  const key = newKey('ocr');
  const dlg = formDialog({ title: '辨識文件', lead: '辨識只產生草稿，不會改任何資料；下一頁請對照原圖逐欄核對。',
    fields: [{ name: 'kind', label: '文件類型', type: 'chips', options: OCR_KINDS, value: guess, required: true }],
    submitText: '開始辨識', onSubmit: async (v) => {
      const r = await api('ocr.run', { document_id: d.document_id, doc_kind: v.kind, idempotency_key: key }, key);
      location.hash = '#/ocr-review?id=' + encodeURIComponent(r.ocr_id);
    } });
  return dlg;
}

export function docsSection(entityType, entityId, canWrite, ocrOn, packName) {
  const list = h('div', { class: 'doc-grid' });
  let lastDocs = [];
  const EXT = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic' };
  const pack = h('button', { class: 'btn ghost sm no-print', type: 'button', hidden: true, onclick: () => busy(pack, async () => {
    // 逐一下載（每份文件各自留下下載紀錄），在瀏覽器內打包成 ZIP；不經過第三方
    const files = []; let n = 0;
    try {
      for (const d of lastDocs) {
        n++; const r = await api('documents.download', { document_id: d.document_id });
        const bin = atob(r.base64); const bytes = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        files.push({ name: String(n).padStart(2, '0') + '_' + (d.kind || '文件').replace(/[\\/:*?"<>|]/g, '_') + '.' + (EXT[r.mime] || 'bin'), data: bytes });
      }
      downloadBlob((packName || '文件包') + '_文件包.zip', 'application/zip', bytesToBase64(zipStore(files)), true);
      toast('已打包 ' + files.length + ' 份文件（每份下載都有紀錄）', 'ok');
    } catch (x) { toast(x.message, 'bad'); }
  }) }, h('span', { class: 'lbl' }, '打包下載全部'));
  async function load() {
    try {
      const docs = await api('documents.list', { entity_type: entityType, entity_id: entityId });
      lastDocs = docs; pack.hidden = !docs.length;
      mount(list, docs.length ? docs.map((d) => h('div', { class: 'doc' },
        h('button', { class: 'doc-open', onclick: async (e) => {
          await busy(e.currentTarget, async () => {
            try {
              const r = await api('documents.download', { document_id: d.document_id });
              const bin = atob(r.base64); const bytes = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
              const url = URL.createObjectURL(new Blob([bytes], { type: r.mime }));
              if (r.mime.startsWith('image/')) dialog({ title: d.kind, body: h('img', { src: url, alt: d.kind, class: 'doc-img' }), onClose: () => URL.revokeObjectURL(url) });
              else { window.open(url, '_blank', 'noopener'); setTimeout(() => URL.revokeObjectURL(url), 60000); }
            } catch (x) { toast(x.message, 'bad'); }
          });
        } }, d.thumb ? h('img', { class: 'doc-thumb', src: d.thumb, alt: d.kind + ' 縮圖', loading: 'lazy' }) : icon(d.mime === 'application/pdf' ? 'file' : 'archive'), h('span', { class: 'lbl' }, d.kind)),
        d.original_filename ? h('div', { class: 'meta doc-name', title: d.original_filename }, d.original_filename) : null,
        h('div', { class: 'meta' }, fmtDateTime(d.created_at) + (d.size ? '　' + (d.size >= 1048576 ? (d.size / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(d.size / 1024)) + ' KB') : '')),
        d.note ? h('div', { class: 'meta doc-note' }, d.note) : null,
        canWrite && ocrOn && ['image/jpeg', 'image/png', 'application/pdf'].includes(d.mime) ? h('button', { class: 'btn ghost sm', onclick: () => ocrDialog(d) }, '辨識') : null,
        canWrite ? h('button', { class: 'btn ghost sm', onclick: async () => {
          const c = await confirmDanger({ title: '刪除文件', impact: d.kind + '（可由備份救援中心復原）', confirmText: '刪除', requireReason: true });
          if (!c.ok) return;
          try { await api('documents.delete', { document_id: d.document_id, reason: c.reason, expected_row_version: d.row_version }, newKey('doc-del')); toast('已刪除', 'ok'); load(); } catch (x) { toast(x.message, 'bad'); }
        } }, '刪除') : null)) : h('p', { class: 'meta' }, '尚無文件或照片'));
    } catch (e) { mount(list, h('p', { class: 'meta' }, e.code === 'FORBIDDEN' ? '沒有文件查看權限' : e.message)); }
  }
  let kind = '照片';
  const kinds = h('div', { class: 'chips' }, ['照片', '行照', '合約', '保單', '發票', '其他'].map((k) => {
    const b = h('button', { type: 'button', class: 'chip sm', 'aria-pressed': String(k === kind), onclick: () => { kind = k; kinds.querySelectorAll('.chip').forEach((c) => c.setAttribute('aria-pressed', String(c === b))); } }, k);
    return b;
  }));
  const file = h('input', { type: 'file', class: 'sr-only', accept: 'image/jpeg,image/png,image/webp,image/heic,application/pdf', id: 'doc-file-' + entityId });
  const noteIn = h('input', { id: 'doc-note', type: 'text', maxlength: '200', placeholder: '例如：交車當天照片' });
  const failedBox = h('div', { class: 'stack' });
  const failed = new Map();
  const drawFailed = () => mount(failedBox, ...Array.from(failed.values()).map((x) => h('div', { class: 'notice warn row' },
    h('span', { class: 'spacer' }, x.file.name + '：' + x.msg),
    h('button', { class: 'btn sm', type: 'button', onclick: async () => { await uploadOne(x.file); load(); } }, '重試'),
    h('button', { class: 'btn ghost sm', type: 'button', onclick: () => { failed.delete(x.file); drawFailed(); } }, '放棄'))));
  const uploadOne = async (f) => {
    if (f.size > 8 * 1024 * 1024) { failed.set(f, { file: f, msg: '單檔上限 8MB，請壓縮後再上傳' }); drawFailed(); return; }
    let thumb;
    if (['image/jpeg', 'image/png', 'image/webp'].includes(f.type)) { try { const t = await resizeImage(f, 220, 0.6); if (t.dataUrl.length <= 40000) thumb = t.dataUrl; } catch (e) { thumb = undefined; } }
    const base64 = await new Promise((res, rej) => { const rd = new FileReader(); rd.onload = () => res(String(rd.result).split(',')[1]); rd.onerror = rej; rd.readAsDataURL(f); });
    const key = newKey('upload');
    toast('上傳中：' + f.name);
    try {
      await api('documents.upload', { entity_type: entityType, entity_id: entityId, filename: f.name, mime: f.type || 'application/octet-stream', base64, kind, thumb, note: noteIn.value.trim() || undefined, idempotency_key: key }, key);
      failed.delete(f); drawFailed(); toast('已上傳 ' + f.name, 'ok');
    } catch (e) { failed.set(f, { file: f, msg: e.message }); drawFailed(); }
  };
  file.addEventListener('change', async () => {
    const fs = Array.from(file.files || []); if (!fs.length) return;
    for (const f of fs) await uploadOne(f);   // 逐一上傳（各自有冪等鍵），不並行以避免寫入鎖競爭
    file.value = ''; load();
  });
  file.multiple = true;
  const section = h('section', { class: 'doc-drop' });
  if (canWrite) {
    // 電腦版：拖曳檔案到本區即上傳（手機仍用「選擇檔案或拍照」）
    section.addEventListener('dragover', (e) => { e.preventDefault(); section.classList.add('drag'); });
    section.addEventListener('dragleave', () => section.classList.remove('drag'));
    section.addEventListener('drop', async (e) => {
      e.preventDefault(); section.classList.remove('drag');
      for (const f of Array.from((e.dataTransfer && e.dataTransfer.files) || [])) await uploadOne(f);
      load();
    });
  }
  load();
  section.append(h('div', { class: 'row' }, h('h3', { class: 'spacer' }, '文件與照片'), pack),
    canWrite ? h('div', { class: 'stack upload' }, kinds, h('div', { class: 'field' }, h('label', { for: 'doc-note' }, '備註（選填）'), noteIn), failedBox, h('label', { class: 'btn', for: 'doc-file-' + entityId }, icon('plus'), '選擇檔案或拍照'), file) : null, list);
  return section;
}

export async function render(el, ctx) {
  const type = ctx.query.get('type'), id = ctx.query.get('id');
  const cfg = TYPES[type];
  const reload = () => render(el, ctx);
  mount(el, loading());
  let r;
  try { r = await api('entity.get', { type, id }); } catch (e) { mount(el, errorState(e, reload)); return; }
  const writeRes = { vendors: ['gifts', 'purchase'], products: ['gifts', 'purchase'], announcements: ['rules', 'manage'], marketing: ['finance', 'post'] }[type] || ['customers', 'write'];
  const canWrite = ctx.can(writeRes[0], writeRes[1]);
  const facts = cfg.fields.map((f) => [f, valueText(f, r)]).filter(([, v]) => v !== null);
  const rel = (RELATED[type] || []).filter(([t]) => r._related && r._related[t]);
  mount(el,
    h('a', { class: 'back', href: '#/list?type=' + type }, '← ' + cfg.label),
    h('header', { class: 'entity-hero' + (cfg.carline ? ' with-car' : '') },
      cfg.carline ? h('a', { class: 'hero-car', href: r._visual ? '#/model?id=' + encodeURIComponent(r._visual.model_id) : null, 'aria-label': '查看車型' }, carVisual(r._visual, { size: 'lg' }),
        h('div', { class: 'hero-carline' }, cfg.carline(r) || (canWrite ? '尚未指定車型，按「編輯」點選車輛圖片' : '尚未指定車型'))) : null,
      h('div', { class: 'row' }, h('h2', { class: 'spacer' }, cfg.title(r) || '—'), cfg.badge(r) ? h('span', { class: 'badge' }, cfg.badge(r)) : null),
      h('p', { class: 'meta' }, cfg.sub(r)),
      h('div', { class: 'print-head' }, h('strong', null, cfg.label + '檔案：' + (cfg.title(r) || '')), h('span', null, '列印時間 ' + new Date().toLocaleString('zh-TW', { hour12: false, timeZone: 'Asia/Taipei' }) + '（內容僅供本人與授權對象使用）')),
      type === 'vehicles' || type === 'customers' ? h('div', { class: 'row no-print' }, h('button', { class: 'btn ghost sm', type: 'button', onclick: () => window.print() }, '列印檔案（A4）')) : null,
      type === 'customers' && r.retention_state === 'MERGED' ? h('div', { class: 'notice warn' }, '這位客戶已合併到另一位客戶；資料仍保留，可在「客戶整理」還原。', r.merged_into ? h('a', { href: '#/customer360?id=' + encodeURIComponent(r.merged_into) }, '　查看保留的客戶') : null) : null,
      type === 'customers' && r.retention_state === 'ANONYMIZED' ? h('div', { class: 'notice warn' }, '這位客戶已匿名化，個資已清除，無法還原。') : null,
      type === 'customers' || type === 'service' || type === 'insurance' ? h('div', { class: 'row' },
        type === 'customers' ? h('a', { class: 'btn', href: '#/customer360?id=' + encodeURIComponent(id) }, '客戶 360') : null,
        type === 'service' ? h('a', { class: 'btn primary', href: '#/service?id=' + encodeURIComponent(id) }, '明細與結算') : null,
        type === 'insurance' ? h('a', { class: 'btn', href: '#/insurance' }, '保險續約中心') : null,
        type === 'insurance' && r.vehicle_id ? h('a', { class: 'btn', href: '#/insurance?vehicle=' + encodeURIComponent(r.vehicle_id) }, '歷年保單') : null) : null,
      canWrite ? h('div', { class: 'row' },
        h('button', { class: 'btn primary', onclick: () => openForm(type, { row: r, onSaved: reload }) }, '編輯'),
        (type === 'customers' || type === 'vehicles') && ctx.can('quotes', 'write') ? h('button', { class: 'btn', onclick: () => openQuoteForm({ canInternal: ctx.can('internal_pricing', 'read'),
          prefill: type === 'customers' ? { quote_type: 'NEW_CAR', customer_id: r.customer_id, customer_label: cfg.title(r), variant_id: r.preferred_variant_id || null, variant: r._labels && r._labels.preferred_variant_id, color: r.preferred_color || null }
            : { quote_type: 'MAINTENANCE', customer_id: r.current_customer_id || null, customer_label: r._labels && r._labels.current_customer_id, vehicle_id: r.vehicle_id, vehicle_label: cfg.title(r) },
          onSaved: (q) => { location.hash = '#/quote?id=' + encodeURIComponent(q.quote_version_id); } }) }, '報價') : null,
        type === 'customers' ? h('button', { class: 'btn', onclick: () => openOrderForm({ customer_id: r.customer_id, customer_label: cfg.title(r), variant_id: r.preferred_variant_id || null, variant: r._labels && r._labels.preferred_variant_id, color: r.preferred_color || null }) }, '簽約建單') : null,
        type === 'customers' ? h('button', { class: 'btn', onclick: () => openTemplateDialog({ customer_id: r.customer_id, customer_label: cfg.title(r) }) }, '訊息範本') : null,
        type === 'vehicles' ? ['insurance', 'service', 'interactions'].map((t) => h('button', { class: 'btn', onclick: () => openForm(t, { prefill: Object.assign({ vehicle_id: id, _labels: { vehicle_id: cfg.title(r), customer_id: r._labels && r._labels.current_customer_id } }, r.current_customer_id ? { customer_id: r.current_customer_id } : {}), onSaved: reload }) }, { insurance: '新增保險', service: '新增維修', interactions: '記一筆聯繫' }[t])) : null,
        type === 'vehicles' && r.current_customer_id && ctx.can('gifts', 'issue') ? h('button', { class: 'btn', onclick: () => openIssueForm({ customer_id: r.current_customer_id, customer_label: r._labels && r._labels.current_customer_id, vehicle_id: r.vehicle_id }, (g) => { location.hash = '#/gift?id=' + encodeURIComponent(g.gift_issue_id); }) }, '發贈品') : null,
        type === 'templates' ? h('button', { class: 'btn primary', onclick: () => openTemplateDialog({ template_id: r.template_id }) }, '套用到客戶') : null,
        type === 'customers' && ctx.can('internal_pricing', 'read') && r.preferred_variant_id ? h('a', { class: 'btn', href: '#/deal?variant=' + encodeURIComponent(r.preferred_variant_id) }, '試算') : null,
        type === 'customers' && ctx.can('gifts', 'issue') ? h('button', { class: 'btn', onclick: () => openIssueForm({ customer_id: r.customer_id, customer_label: cfg.title(r) }, (g) => { location.hash = '#/gift?id=' + encodeURIComponent(g.gift_issue_id); }) }, '領用贈品') : null,
        type === 'customers' ? h('button', { class: 'btn', onclick: () => openForm('interactions', { prefill: { customer_id: r.customer_id, _labels: { customer_id: cfg.title(r) } }, onSaved: reload }) }, '記一筆互動') : null,
        h('button', { class: 'btn danger', onclick: async () => {
          const c = await confirmDanger({ title: '刪除' + cfg.label, impact: (cfg.title(r) || '') + '：會從清單移除，關聯資料保留；可由備份救援中心復原。', confirmText: '刪除', requireReason: true });
          if (!c.ok) return;
          try { await api('entity.delete', { type, id, expected_row_version: r.row_version, reason: c.reason }, newKey('del')); toast('已刪除', 'ok'); location.hash = '#/list?type=' + type; } catch (e) { toast(e.message, 'bad'); }
        } }, '刪除')) : null),
    h('dl', { class: 'facts' }, facts.map(([f, v]) => [h('dt', null, f.label), h('dd', null, v)])),
    r._history && r._history.length ? h('section', null, h('h3', null, '車主與車牌歷史'), h('div', { class: 'list' }, r._history.map((x) => h('div', { class: 'list-item' },
      h('div', { class: 'grow' }, h('div', { class: 'title' }, (x.customer || '未指定車主') + '　' + (x.plate || '待領牌')), h('div', { class: 'meta' }, x.valid_from + ' ～ ' + (x.valid_to || '現在'))),
      h('span', { class: 'badge' }, { SALE: '新車', OWNER: '指定車主', TRANSFER: '過戶', PLATE: '換牌' }[x.change_type] || x.change_type))))) : null,
    type === 'vehicles' ? dossierSection(ctx, id) : null,
    rel.map(([t, fk]) => {
      const rc = TYPES[t], rows = r._related[t];
      return h('section', null, h('div', { class: 'row' }, h('h3', { class: 'spacer' }, rc.label + (rows.length ? '（' + rows.length + '）' : '')),
        canWrite ? h('button', { class: 'btn ghost', onclick: () => openForm(t, { prefill: { [fk]: id, _labels: { [fk]: cfg.title(r) } }, onSaved: reload }) }, icon('plus'), '新增') : null),
        rows.length ? h('div', { class: 'list' }, rows.map((x) => h('a', { class: 'list-item entity-row', href: '#/view?type=' + t + '&id=' + encodeURIComponent(x[rc.idField]) },
          h('div', { class: 'grow' }, h('div', { class: 'title' }, rc.title(x) || '—'), h('div', { class: 'meta' }, rc.sub(x))), rc.badge(x) ? h('span', { class: 'badge' }, rc.badge(x)) : null)))
          : h('p', { class: 'meta' }, '尚無'));
    }),
    type === 'customers' && ctx.can('quotes', 'read') ? (() => { const qb = h('div'); api('quotes.list', { customer_id: id }).then((list) => mount(qb, list.length ? h('div', { class: 'list' }, list.map((q) => h('a', { class: 'list-item entity-row', href: '#/quote?id=' + encodeURIComponent(q.quote_version_id) },
      h('div', { class: 'grow' }, h('div', { class: 'title' }, QTYPE[q.quote_type] + '　' + [q.color, q._labels.variant_id].filter(Boolean).join(' ')), h('div', { class: 'meta' }, q.display_no + ' V' + q.version)), h('span', { class: 'badge ' + QSTATE[q.status][1] }, QSTATE[q.status][0])))) : h('p', { class: 'meta' }, '尚無'))).catch(() => mount(qb)); return h('section', null, h('h3', null, '報價單'), qb); })() : null,
    type === 'customers' ? (() => { const ob = h('div'); api('orders.list', { customer_id: id }).then((list) => mount(ob, list.length ? h('div', { class: 'list' }, list.map((o) => h('a', { class: 'list-item entity-row', href: '#/order?id=' + encodeURIComponent(o.order_id) },
      h('div', { class: 'grow' }, h('div', { class: 'title' }, [o.color, o._labels.variant_id].filter(Boolean).join(' ')), h('div', { class: 'meta' }, o.display_no + '　簽約 ' + o.signed_on)), h('span', { class: 'badge ' + OSTATE[o.state][1] }, OSTATE[o.state][0])))) : h('p', { class: 'meta' }, '尚無'))).catch(() => mount(ob)); return h('section', null, h('h3', null, '新車訂單'), ob); })() : null,
    type === 'customers' && ctx.can('gifts', 'read') ? (() => { const gb = h('div'); api('gifts.list', { customer_id: id }).then((list) => mount(gb, list.length ? h('div', { class: 'list' }, list.map((g) => h('a', { class: 'list-item entity-row', href: '#/gift?id=' + encodeURIComponent(g.gift_issue_id) },
      h('div', { class: 'grow' }, h('div', { class: 'title' }, g.purpose), h('div', { class: 'meta' }, g.display_no + '　' + g.item_count + ' 項')), h('span', { class: 'badge ' + GSTATE[g.state][1] }, GSTATE[g.state][0])))) : h('p', { class: 'meta' }, '尚無'))).catch(() => mount(gb)); return h('section', null, h('h3', null, '贈品'), gb); })() : null,
    cfg.docs ? docsSection(cfg.docs, id, canWrite, !!(ctx.state && ctx.state.me && ctx.state.me.features && ctx.state.me.features.ocr), cfg.title(r) || cfg.label) : null,
    h('p', { class: 'meta', style: 'margin-top:24px' }, '建立 ', fmtDateTime(r.created_at), '　最後更新 ', fmtDateTime(r.updated_at)));
}

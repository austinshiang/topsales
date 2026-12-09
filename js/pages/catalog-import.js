/**
 * 車型資料匯入（Owner）：內建 LEXUS 台灣資料或上傳 JSON → 預覽差異 → 確認匯入（系統先自動備份）
 */
import { h, mount, loading, errorState, toast, confirmDanger, newKey, busy, downloadBlob } from '../ui.js';
import { bytesToBase64 } from '../export.js';
import { templateXlsx, templateCsv, readTable, rowsToDataset } from '../catalog-sheet.js';
import { api } from '../api.js';
import { wan } from './models.js';

export const title = '車型資料匯入';
export const perm = ['rules', 'manage'];

const BUILTIN = [{ file: 'assets/data/lexus-tw-2026-12.json', label: 'LEXUS 台灣在售車型（整理日 2026/12/04）' }];
const yuan = (n) => (n === null || n === undefined ? '—' : 'NT$ ' + Number(n).toLocaleString('zh-TW'));
const ACT = { NEW: ['新增', 'info'], UPDATE: ['更新', 'warn'], SAME: ['不變', ''], CHANGE: ['調價', 'warn'], UNSET: ['售價未設定', 'bad'] };

export async function render(el) {
  const out = h('div');
  const file = h('input', { type: 'file', accept: 'application/json,.json', id: 'ci-file' });
  const sheetFile = h('input', { type: 'file', accept: '.xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv', id: 'ci-sheet' });
  const brand = h('input', { type: 'text', id: 'ci-brand', value: 'LEXUS', maxlength: '40', autocomplete: 'off' });
  const asOf = h('input', { type: 'date', id: 'ci-asof', value: new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10) });
  const sheetMsg = h('div', { role: 'status' });
  async function preview(dataset) {
    mount(out, loading('比對中…'));
    let pv;
    try { pv = await api('catalog.importPreview', { dataset }); } catch (e) { mount(out, errorState(e)); return; }
    const s = pv.summary;
    const key = newKey('import');
    const go = h('button', { class: 'btn primary', onclick: async () => {
      const c = await confirmDanger({ title: '確認匯入', danger: false, confirmText: '匯入',
        impact: `新增車型 ${s.model_new}、新增版本 ${s.variant_new}、新增售價 ${s.price_new}、調價 ${s.price_change}${s.internal_change ? '、內部價格（結算金額／底價）變更 ' + s.internal_change + ' 個版本' : ''}。匯入前系統會自動建立一份救援快照；舊價格保留為歷史，不會刪除任何資料。` });
      if (!c.ok) return;
      await busy(go, async () => {
        try {
          const r = await api('catalog.importApply', { dataset, expected_diff_hash: pv.diff_hash, idempotency_key: key }, key);
          toast(`匯入完成：車型 ${r.counts.models}、版本 ${r.counts.variants}、價格 ${r.counts.prices}${r.counts.internal ? '、內部價格 ' + r.counts.internal : ''}`, 'ok');
          location.hash = '#/models';
        } catch (e) { toast(e.message, 'bad'); }
      });
    } }, h('span', { class: 'lbl' }, '確認匯入'));
    mount(out,
      dataset.disclaimer ? h('div', { class: 'notice warn' }, dataset.disclaimer) : null,
      dataset.not_included ? h('p', { class: 'meta' }, dataset.not_included) : null,
      h('div', { class: 'chips', style: 'margin:16px 0' }, [['新增車型', s.model_new], ['新增版本', s.variant_new], ['新增售價', s.price_new], ['調價', s.price_change], ['不變', s.price_same], ['售價未設定', s.price_unset]].concat(s.internal_change || s.internal_same ? [['結算金額／底價變更', s.internal_change], ['結算金額／底價不變', s.internal_same]] : []).concat([['檔案中沒有', s.not_in_file]])
        .map(([k, v]) => h('span', { class: 'badge' + (v && (k === '調價' || k === '售價未設定' || k === '結算金額／底價變更') ? ' warn' : '') }, `${k} ${v}`))),
      pv.models.map((m) => h('section', null, h('h3', null, m.series, ' ', h('span', { class: 'badge ' + ACT[m.action][1] }, ACT[m.action][0])),
        h('div', { class: 'list' }, m.variants.map((v) => h('div', { class: 'list-item' },
          h('div', { class: 'grow' }, h('div', { class: 'title' }, v.name), h('div', { class: 'meta' }, v.powertrain || ''),
            v.internal_action ? h('div', { class: 'meta' }, [['結算金額', 'settlement'], ['底價', 'minimum_price']].filter(([, k]) => v[k + '_new'] !== undefined)
              .map(([l, k]) => l + ' ' + (v[k + '_old'] !== null && v[k + '_old'] !== v[k + '_new'] ? yuan(v[k + '_old']) + ' → ' : '') + yuan(v[k + '_new'])).join('　')) : null),
          h('div', null, v.price_action === 'CHANGE' ? h('span', { class: 'meta' }, wan(v.msrp_old) + ' → ') : null, h('strong', null, wan(v.msrp_new) || '—')),
          h('span', { class: 'badge ' + ACT[v.price_action][1] }, ACT[v.price_action][0])))))),
      pv.missing.length ? h('div', { class: 'notice' }, '系統中有、但這份檔案沒有的版本（不會刪除，需要時可到車型頁停用）：', pv.missing.map((x) => x.series + ' ' + x.name).join('、')) : null,
      h('div', { class: 'row', style: 'margin-top:20px' }, go));
  }
  file.addEventListener('change', async () => {
    const f = file.files[0]; if (!f) return;
    if (f.size > 1024 * 1024) { toast('檔案過大（上限 1MB）', 'bad'); return; }
    try { preview(JSON.parse(await f.text())); } catch (e) { toast('不是有效的 JSON 檔', 'bad'); }
  });
  sheetFile.addEventListener('change', async () => {
    const f = sheetFile.files[0]; if (!f) return;
    if (f.size > 2 * 1024 * 1024) { toast('檔案過大（上限 2MB）', 'bad'); return; }
    mount(sheetMsg);
    try {
      const rows = await readTable(f);
      const r = rowsToDataset(rows, { brand: brand.value, as_of: asOf.value, dataset_name: brand.value.trim() + ' 車型資料（' + f.name + '）' });
      if (!r.dataset) {
        mount(sheetMsg, h('div', { class: 'notice bad', role: 'alert' }, h('strong', null, '檔案內容有 ' + r.errors.length + ' 個問題，請修正後重新上傳：'),
          h('ul', null, r.errors.slice(0, 30).map((x) => h('li', null, x))), r.errors.length > 30 ? h('p', { class: 'meta' }, '還有 ' + (r.errors.length - 30) + ' 個問題未列出') : null));
        mount(out); return;
      }
      if (r.warnings.length) mount(sheetMsg, h('div', { class: 'notice warn' }, r.warnings.slice(0, 5).join('；')));
      preview(r.dataset);
    } catch (e) { mount(sheetMsg, h('div', { class: 'notice bad', role: 'alert' }, e.message || '讀取檔案失敗')); }
    sheetFile.value = '';
  });
  mount(el,
    h('a', { class: 'back', href: '#/models' }, '← 車型大廳'),
    h('div', { class: 'page-head' }, h('h2', null, '車型資料匯入')),
    h('p', null, '匯入只新增或更新車型、版本與「建議售價」。內部結算價、折讓與獎金不會由檔案帶入。'),
    h('div', { class: 'list' }, BUILTIN.map((b) => h('div', { class: 'list-item' }, h('div', { class: 'grow' }, h('div', { class: 'title' }, b.label), h('div', { class: 'meta' }, '依公開報導整理，匯入前會顯示每一筆差異')),
      h('button', { class: 'btn primary', onclick: async () => {
        try { const r = await fetch(b.file, { cache: 'no-store' }); preview(await r.json()); } catch (e) { toast('讀取內建資料失敗', 'bad'); }
      } }, '預覽'))),
      h('div', { class: 'list-item' }, h('div', { class: 'grow field' }, h('label', { for: 'ci-file' }, '或上傳車型資料檔（sales-os-catalog/v1 JSON）'), file))),
    h('section', { style: 'margin-top:24px', 'aria-labelledby': 'ci-x-h' },
      h('h3', { id: 'ci-x-h' }, '用 Excel 或 CSV 匯入'),
      h('p', { class: 'meta' }, '先下載範本，每個版本填一列（車系、版本名稱必填；建議售價、公司結算金額、公司底價可留白，留白代表不更動）。結算金額與底價屬內部資料，需要「內部價格」權限才能匯入。填好後上傳，系統會先顯示每一筆新增與調價，確認才寫入。'),
      h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap' },
        h('button', { class: 'btn', type: 'button', onclick: () => { downloadBlob('車型匯入範本.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', bytesToBase64(templateXlsx()), true); toast('已下載 Excel 範本', 'ok'); } }, '下載 Excel 範本'),
        h('button', { class: 'btn ghost', type: 'button', onclick: () => { downloadBlob('車型匯入範本.csv', 'text/csv;charset=utf-8', templateCsv()); toast('已下載 CSV 範本', 'ok'); } }, '下載 CSV 範本')),
      h('div', { class: 'grid cols-2-sm', style: 'margin-top:12px' },
        h('div', { class: 'field' }, h('label', { for: 'ci-brand' }, '品牌'), brand),
        h('div', { class: 'field' }, h('label', { for: 'ci-asof' }, '資料整理日（售價生效日）'), asOf)),
      h('div', { class: 'field' }, h('label', { for: 'ci-sheet' }, '上傳填好的檔案（.xlsx 或 .csv）'), sheetFile),
      sheetMsg),
    out);
}

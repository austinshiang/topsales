/**
 * 車型資料匯入（Owner）：內建 LEXUS 台灣資料或上傳 JSON → 預覽差異 → 確認匯入（系統先自動備份）
 */
import { h, mount, loading, errorState, toast, confirmDanger, newKey, busy } from '../ui.js';
import { api } from '../api.js';
import { wan } from './models.js';

export const title = '車型資料匯入';
export const perm = ['rules', 'manage'];

const BUILTIN = [{ file: 'assets/data/lexus-tw-2026-12.json', label: 'LEXUS 台灣在售車型（整理日 2026/12/04）' }];
const ACT = { NEW: ['新增', 'info'], UPDATE: ['更新', 'warn'], SAME: ['不變', ''], CHANGE: ['調價', 'warn'], UNSET: ['售價未設定', 'bad'] };

export async function render(el) {
  const out = h('div');
  const file = h('input', { type: 'file', accept: 'application/json,.json', id: 'ci-file' });
  async function preview(dataset) {
    mount(out, loading('比對中…'));
    let pv;
    try { pv = await api('catalog.importPreview', { dataset }); } catch (e) { mount(out, errorState(e)); return; }
    const s = pv.summary;
    const key = newKey('import');
    const go = h('button', { class: 'btn primary', onclick: async () => {
      const c = await confirmDanger({ title: '確認匯入', danger: false, confirmText: '匯入',
        impact: `新增車型 ${s.model_new}、新增版本 ${s.variant_new}、新增售價 ${s.price_new}、調價 ${s.price_change}。匯入前系統會自動建立一份救援快照；舊價格保留為歷史，不會刪除任何資料。` });
      if (!c.ok) return;
      await busy(go, async () => {
        try {
          const r = await api('catalog.importApply', { dataset, expected_diff_hash: pv.diff_hash, idempotency_key: key }, key);
          toast(`匯入完成：車型 ${r.counts.models}、版本 ${r.counts.variants}、價格 ${r.counts.prices}`, 'ok');
          location.hash = '#/models';
        } catch (e) { toast(e.message, 'bad'); }
      });
    } }, h('span', { class: 'lbl' }, '確認匯入'));
    mount(out,
      dataset.disclaimer ? h('div', { class: 'notice warn' }, dataset.disclaimer) : null,
      dataset.not_included ? h('p', { class: 'meta' }, dataset.not_included) : null,
      h('div', { class: 'chips', style: 'margin:16px 0' }, [['新增車型', s.model_new], ['新增版本', s.variant_new], ['新增售價', s.price_new], ['調價', s.price_change], ['不變', s.price_same], ['售價未設定', s.price_unset], ['檔案中沒有', s.not_in_file]]
        .map(([k, v]) => h('span', { class: 'badge' + (v && (k === '調價' || k === '售價未設定') ? ' warn' : '') }, `${k} ${v}`))),
      pv.models.map((m) => h('section', null, h('h3', null, m.series, ' ', h('span', { class: 'badge ' + ACT[m.action][1] }, ACT[m.action][0])),
        h('div', { class: 'list' }, m.variants.map((v) => h('div', { class: 'list-item' },
          h('div', { class: 'grow' }, h('div', { class: 'title' }, v.name), h('div', { class: 'meta' }, v.powertrain || '')),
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
  mount(el,
    h('a', { class: 'back', href: '#/models' }, '← 車型大廳'),
    h('div', { class: 'page-head' }, h('h2', null, '車型資料匯入')),
    h('p', null, '匯入只新增或更新車型、版本與「建議售價」。內部結算價、折讓與獎金不會由檔案帶入。'),
    h('div', { class: 'list' }, BUILTIN.map((b) => h('div', { class: 'list-item' }, h('div', { class: 'grow' }, h('div', { class: 'title' }, b.label), h('div', { class: 'meta' }, '依公開報導整理，匯入前會顯示每一筆差異')),
      h('button', { class: 'btn primary', onclick: async () => {
        try { const r = await fetch(b.file, { cache: 'no-store' }); preview(await r.json()); } catch (e) { toast('讀取內建資料失敗', 'bad'); }
      } }, '預覽'))),
      h('div', { class: 'list-item' }, h('div', { class: 'grow field' }, h('label', { for: 'ci-file' }, '或上傳車型資料檔（sales-os-catalog/v1 JSON）'), file))),
    out);
}

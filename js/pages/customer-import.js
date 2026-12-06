/**
 * 客戶批次匯入（§08）：選 CSV → 對應欄位 → 預覽每一列 → 確認匯入 → 錯誤報告與回復。
 * 預覽不會寫入資料；匯入前系統會先做救援快照；匯入後若發現錯誤，可整批回復（尚未被使用的客戶）。
 */
import { h, mount, loading, errorState, toast, newKey, busy, confirmDanger, downloadBlob, empty, fmtDateTime } from '../ui.js';
import { api } from '../api.js';
import { parseCsv, guessMapping, FIELD_LABEL } from '../csv.js';
import { toCsv } from '../export.js';

export const title = '客戶匯入';
export const perm = ['customers', 'write'];

const STATUS = { OK: ['可匯入', 'ok'], DUPLICATE: ['電話重複', 'warn'], ERROR: ['有錯誤', 'bad'], CREATED: ['已建立', 'ok'], SKIPPED: ['略過', ''] };
const MAX = 500;

async function decode(file) {
  const buf = await file.arrayBuffer();
  let text = new TextDecoder('utf-8').decode(buf);
  if (text.includes('�')) { try { text = new TextDecoder('big5').decode(buf); } catch (e) { /* 瀏覽器不支援時維持 UTF-8 */ } }   // Excel 另存的 CSV 常是 Big5
  return text;
}

export async function render(el, ctx) {
  const st = { rows: [], headers: [], mapping: {}, mode: 'SKIP', preview: null, filename: '' };
  const box = h('div', { class: 'stack' });
  const history = h('div');

  function draw() {
    if (!st.headers.length) return mount(box, stepPick());
    if (!st.preview) return mount(box, stepMap());
    mount(box, stepPreview());
  }

  function stepPick() {
    const input = h('input', { type: 'file', accept: '.csv,.txt,text/csv', 'aria-label': '選擇 CSV 檔' });
    const paste = h('textarea', { rows: '5', placeholder: '或直接貼上（從 Excel 複製，含第一列標題）', 'aria-label': '貼上資料' });
    const load = (text, name) => {
      const rows = parseCsv(text);
      if (rows.length < 2) { toast('沒有讀到資料：第一列需為標題，之後每列一位客戶', 'bad'); return; }
      st.headers = rows[0].map((x) => String(x).trim()); st.rows = rows.slice(1); st.mapping = guessMapping(st.headers); st.preview = null; st.filename = name || '貼上資料';
      draw();
    };
    input.addEventListener('change', async () => { if (input.files[0]) load(await decode(input.files[0]), input.files[0].name); });
    return h('section', { class: 'card stack' }, h('h3', null, '1. 選擇檔案'),
      h('p', { class: 'meta' }, '第一列是標題，之後每列一位客戶。一次最多 ' + MAX + ' 列，超過請分批。支援的欄位：' + Object.values(FIELD_LABEL).join('、') + '。'),
      input, paste, h('button', { class: 'btn', type: 'button', onclick: () => load(paste.value, '') }, '讀取貼上的資料'));
  }

  function stepMap() {
    const opts = [['', '（不匯入）'], ...Object.entries(FIELD_LABEL)];
    const sample = (i) => st.rows.slice(0, 3).map((r) => r[i]).filter(Boolean).join('、');
    return h('section', { class: 'card stack' }, h('h3', null, '2. 對應欄位'),
      h('p', { class: 'meta' }, st.filename + '：共 ' + st.rows.length + ' 列。系統已依標題猜測對應，請確認。'),
      st.rows.length > MAX ? h('div', { class: 'danger-box' }, '超過 ' + MAX + ' 列，請把檔案拆成多份再匯入。') : null,
      h('div', { class: 'list' }, st.headers.map((hd, i) => h('div', { class: 'list-item' }, h('div', { class: 'grow' }, h('div', { class: 'title' }, hd || '（未命名欄）'), h('div', { class: 'meta' }, '範例：' + (sample(i) || '—'))),
        h('select', { 'aria-label': '「' + hd + '」對應到', onchange: (e) => { if (e.target.value) st.mapping[i] = e.target.value; else delete st.mapping[i]; } },
          opts.map(([k, t]) => h('option', { value: k, selected: (st.mapping[i] || '') === k || null }, t)))))),
      h('div', { class: 'row' }, h('button', { class: 'btn ghost', type: 'button', onclick: () => { st.headers = []; st.rows = []; draw(); } }, '重新選檔'),
        h('button', { class: 'btn primary', disabled: st.rows.length > MAX || null, onclick: (e) => busy(e.currentTarget, check) }, h('span', { class: 'lbl' }, '檢查並預覽'))));
  }

  const toRows = () => st.rows.map((r, idx) => { const o = { line: idx + 2 }; Object.entries(st.mapping).forEach(([i, f]) => { o[f] = r[i]; }); return o; });
  async function check() {
    if (!Object.values(st.mapping).includes('name')) { toast('請至少把一欄對應到「姓名」', 'bad'); return; }
    try { st.preview = await api('customers.importPreview', { rows: toRows(), duplicate_mode: st.mode }); draw(); } catch (e) { toast(e.message, 'bad'); }
  }

  function errorReport(rows) {
    const bad = rows.filter((x) => x.status === 'ERROR' || x.status === 'DUPLICATE' || x.status === 'SKIPPED');
    const body = [['檔案列號', '狀態', '原因', ...st.headers], ...bad.map((x) => [x.line, (STATUS[x.status] || [x.status])[0], (x.messages || []).join('；'), ...(st.rows[x.line - 2] || [])])];
    downloadBlob('客戶匯入錯誤報告_' + (st.filename || '').replace(/\.\w+$/, '') + '.csv', 'text/csv;charset=utf-8', toCsv(body));
  }

  function stepPreview() {
    const p = st.preview, c = p.counts;
    const apply = h('button', { class: 'btn primary', disabled: !c.will_create || null, onclick: () => busy(apply, async () => {
      const ok = await confirmDanger({ title: '匯入 ' + c.will_create + ' 位客戶', impact: '匯入前會先建立救援快照；匯入後若有誤，可在下方「匯入紀錄」整批回復（客戶尚未被使用時）。', confirmText: '確認匯入', danger: false });
      if (!ok.ok) return;
      try {
        const r = await api('customers.importApply', { rows: toRows(), duplicate_mode: st.mode, expected_preview_hash: p.preview_hash, filename: st.filename }, newKey('custimp'));
        const res = r.replayed ? r.data : r;
        toast('已匯入 ' + res.created + ' 位客戶', 'ok');
        st.result = res; st.preview = null; st.headers = []; st.rows = []; draw(); loadHistory();
        mount(box, h('section', { class: 'card stack' }, h('h3', null, '匯入完成'), h('p', null, '建立 ' + res.created + ' 位，略過 ' + res.skipped + ' 列。'),
          res.skipped ? h('button', { class: 'btn ghost', type: 'button', onclick: () => errorReport(res.results) }, '下載略過／錯誤報告') : null,
          h('div', { class: 'row' }, h('a', { class: 'btn', href: '#/list?type=customers' }, '查看客戶'), h('button', { class: 'btn ghost', type: 'button', onclick: draw }, '再匯入一份'))));
      } catch (e) { toast(e.message, 'bad'); if (e.code === 'CONFLICT') { st.preview = null; draw(); } }
    }) }, h('span', { class: 'lbl' }, '匯入 ' + c.will_create + ' 位'));
    const modeChips = h('div', { class: 'chips' }, [['SKIP', '重複電話：略過'], ['CREATE', '重複電話：仍建立']].map(([k, t]) => h('button', { type: 'button', class: 'chip sm', 'aria-pressed': String(st.mode === k), onclick: async () => { st.mode = k; await check(); } }, t)));
    return h('section', { class: 'card stack' }, h('h3', null, '3. 預覽'),
      h('div', { class: 'row' }, h('span', { class: 'badge ok' }, '可匯入 ' + c.ok), h('span', { class: 'badge warn' }, '電話重複 ' + c.duplicate), h('span', { class: 'badge bad' }, '有錯誤 ' + c.error)),
      h('p', { class: 'meta' }, '有錯誤的列不會匯入；電話與現有客戶或檔案內其他列相同時依下方選項處理。預覽不會寫入任何資料。'), modeChips,
      h('div', { class: 'table-wrap' }, h('table', null, h('thead', null, h('tr', null, ['列', '狀態', '姓名', '電話', '說明'].map((x) => h('th', null, x)))),
        h('tbody', null, p.rows.map((x) => h('tr', null, h('td', null, String(x.line)), h('td', null, h('span', { class: 'badge ' + STATUS[x.status][1] }, STATUS[x.status][0] + (x.status === 'DUPLICATE' && x.will_create ? '（仍建立）' : ''))), h('td', null, x.data.name || '—'), h('td', null, x.data.phone || '—'), h('td', null, x.messages.join('；'))))))),
      h('div', { class: 'row' }, h('button', { class: 'btn ghost', type: 'button', onclick: () => { st.preview = null; draw(); } }, '回到欄位對應'),
        c.error || c.duplicate ? h('button', { class: 'btn ghost', type: 'button', onclick: () => errorReport(p.rows) }, '下載問題清單') : null, apply));
  }

  async function loadHistory() {
    let list;
    try { list = await api('customers.importList', {}); } catch (e) { mount(history, errorState(e, loadHistory)); return; }
    mount(history, h('h3', { style: 'margin-top:20px' }, '匯入紀錄'), list.length ? h('div', { class: 'list' }, list.map((b) => h('div', { class: 'list-item' },
      h('div', { class: 'grow' }, h('div', { class: 'title' }, (b.filename || '貼上資料') + '｜建立 ' + b.ok_count + ' 位'), h('div', { class: 'meta' }, fmtDateTime(b.created_at) + (b.state === 'ROLLED_BACK' ? '｜已回復' : ''))),
      b.state === 'COMMITTED' ? h('button', { class: 'btn ghost sm', onclick: () => rollback(b) }, '整批回復') : null))) : empty('還沒有匯入紀錄'));
  }
  async function rollback(b) {
    try {
      const dry = await api('customers.importRollback', { import_batch_id: b.import_batch_id, dry_run: true });
      if (!dry.rollbackable) { toast('有 ' + dry.conflicts.length + ' 位客戶在匯入後已被使用或修改（例如 ' + dry.conflicts[0].name + '），無法整批回復', 'bad'); return; }
      const ok = await confirmDanger({ title: '回復這批匯入', impact: '將移除這批匯入的 ' + dry.count + ' 位客戶（移到刪除狀態，可由備份救援中心找回）。', confirmText: '回復', requireReason: true });
      if (!ok.ok) return;
      await api('customers.importRollback', { import_batch_id: b.import_batch_id, reason: ok.reason }, newKey('custrb'));
      toast('已回復', 'ok'); loadHistory();
    } catch (e) { toast(e.message, 'bad'); }
  }

  mount(el, h('div', { class: 'page-head' }, h('h2', null, '客戶批次匯入')), box, history);
  draw(); loadHistory();
}

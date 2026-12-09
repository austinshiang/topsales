/**
 * 車型資料 Excel／CSV 範本與匯入轉換（純前端、無 DOM 相依，可單獨測試）
 * - 範本：一列一個「版本」；同一車系的欄位（車身、年式、顏色、備註）只要填在該車系的第一列
 * - 讀取：.xlsx（含 Excel 另存的壓縮檔）與 .csv（UTF-8，Excel 的「CSV UTF-8」或本範本）
 * - 轉成與內建資料相同的 sales-os-catalog/v1 格式，再走原本的「預覽差異 → 匯入前自動快照 → 套用」流程
 * - 只處理公開建議售價；不收內部結算價、折讓、獎金
 */
import { toCsv, toXlsx } from './export.js';
import { parseCsv } from './csv.js';

export const SHEET_NAME = '車型版本';
export const HEADERS = ['車系', '車身類型', '類別', '年式', '版本名稱', '動力', '座位數', '建議售價(元)', '公司結算金額(元)', '公司底價(元)', '顏色', '備註'];
const MONEY_COLS = [['建議售價(元)', 'msrp', '建議售價'], ['公司結算金額(元)', 'settlement', '公司結算金額'], ['公司底價(元)', 'minimum_price', '公司底價']];

const BODY = { SUV: 'SUV', 休旅: 'SUV', 休旅車: 'SUV', SEDAN: 'SEDAN', 轎車: 'SEDAN', MPV: 'MPV', 商旅: 'MPV', COUPE: 'COUPE', 跑車: 'COUPE', 雙門: 'COUPE', HATCH: 'HATCH', 掀背: 'HATCH' };

/** 範本內容：說明＋範例（範例是虛構車系，不是任何真實報價） */
export function templateSheets(today) {
  const d = today || new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
  const sample = [
    ['範例SUV', 'SUV', '休旅', 2027, '範例SUV 標準版', '油電', 5, 1500000, 1320000, 1290000, '極光白:#F5F5F5、曜石黑:#1A1A1A、鈦銀:#B8BCC2', '範例資料，請刪除或改成實際車型'],
    ['', '', '', '', '範例SUV 旗艦版', '油電', 5, 1800000, 1590000, '', '', ''],
    ['範例Sedan', 'SEDAN', '轎車', 2027, '範例Sedan 豪華版', '汽油渦輪', 5, 2100000, '', '', '深海藍、星燦灰', ''],
    ['', '', '', '', '範例Sedan 頂級版', '汽油渦輪', 5, '', '', '', '', '售價尚未公布時，建議售價留白'],
  ];
  const help = [
    ['車型資料匯入範本說明'],
    [''],
    ['怎麼用', '到「車型大廳 → 車型資料匯入」上傳這個檔案（可存成 .xlsx 或 CSV UTF-8）。上傳後會先顯示每一筆新增或調價，確認後才會寫入；匯入前系統會自動建立救援快照。'],
    ['一列一個版本', '同一車系有好幾個版本，就連續填好幾列。車系、車身類型、類別、年式、顏色只要填在該車系的第一列，後面的列留白即可。'],
    ['車系', '必填（每個車系的第一列）。同品牌同車系會更新，不會重複新增。'],
    ['車身類型', 'SUV、SEDAN、MPV、COUPE、HATCH，或寫中文：休旅、轎車、商旅、跑車、掀背。可留白。'],
    ['類別', '自由文字，例如：休旅、轎車、MPV、純電休旅。可留白。'],
    ['年式', '西元年，例如 2027。可留白。'],
    ['版本名稱', '必填，同一車系內不可重複。'],
    ['動力', '自由文字，例如：油電、汽油、純電、插電油電。可留白。'],
    ['座位數', '1～20 的整數。可留白。'],
    ['建議售價(元)', '新台幣整數，不要加逗號或「元」。尚未公布就留白；舊價格會保留為歷史，不會被覆蓋。'],
    ['公司結算金額(元)', '選填，整數。公司給你的結算金額（內部資料）。空白＝不更動目前已設定的數字，不會被清空。需要「內部價格」權限才能匯入。'],
    ['公司底價(元)', '選填，整數。公司核准的最低成交價（內部資料）。空白＝不更動。需要「內部價格」權限才能匯入。'],
    ['顏色', '用「、」或「;」分隔多個顏色；可在色名後加色碼，例如 極光白:#F5F5F5。色碼可省略。'],
    ['備註', '自由文字，只填在車系的第一列。'],
    ['其他內部價格', '折扣、基本獎金、交車成本等不由匯入檔帶入，請在「車型 → 內部價格」另外設定；匯入時會沿用目前已設定的數字。'],
    ['品牌與日期', '品牌與「資料整理日」不在表格裡，上傳後在畫面上填寫。']
  ];
  return [
    { name: SHEET_NAME, rows: [HEADERS].concat(sample) },
    { name: '說明', rows: help },
    { name: '設定參考', rows: [['品牌', 'LEXUS'], ['資料整理日', d]] }
  ];
}

export function templateXlsx(today) { return toXlsx(templateSheets(today)); }
export function templateCsv() { return toCsv([HEADERS].concat(templateSheets().find((s) => s.name === SHEET_NAME).rows.slice(1))); }

// ───── 讀取 .xlsx ─────
const dec = new TextDecoder('utf-8');
function rd16(b, i) { return b[i] | (b[i + 1] << 8); }
function rd32(b, i) { return (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24)) >>> 0; }

async function inflateRaw(bytes) {
  if (typeof DecompressionStream === 'undefined') throw new Error('這個瀏覽器無法讀取壓縮的 Excel 檔，請另存為 CSV UTF-8 再上傳');
  const ds = new DecompressionStream('deflate-raw');
  const stream = new Blob([bytes]).stream().pipeThrough(ds);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** 解開 zip，回傳 { 檔名: Uint8Array }；只取需要的檔案以節省時間 */
export async function unzip(bytes, want) {
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) if (rd32(bytes, i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('不是有效的 Excel（.xlsx）檔');
  const n = rd16(bytes, eocd + 10);
  let p = rd32(bytes, eocd + 16);
  const out = {};
  for (let k = 0; k < n; k++) {
    if (rd32(bytes, p) !== 0x02014b50) throw new Error('Excel 檔結構損毀');
    const method = rd16(bytes, p + 10), csize = rd32(bytes, p + 20), nlen = rd16(bytes, p + 28), elen = rd16(bytes, p + 30), clen = rd16(bytes, p + 32), off = rd32(bytes, p + 42);
    const name = dec.decode(bytes.subarray(p + 46, p + 46 + nlen));
    p += 46 + nlen + elen + clen;
    if (want && !want(name)) continue;
    const lnlen = rd16(bytes, off + 26), lelen = rd16(bytes, off + 28), start = off + 30 + lnlen + lelen;
    const raw = bytes.subarray(start, start + csize);
    out[name] = method === 0 ? raw : method === 8 ? await inflateRaw(raw) : null;
    if (out[name] === null) throw new Error('Excel 檔使用不支援的壓縮方式，請另存為 CSV UTF-8 再上傳');
  }
  return out;
}

const unesc = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, c) => String.fromCodePoint(+c)).replace(/&#x([0-9a-fA-F]+);/g, (_, c) => String.fromCodePoint(parseInt(c, 16))).replace(/&amp;/g, '&');
const textOf = (xml) => { const parts = []; const re = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g; let m; while ((m = re.exec(xml))) parts.push(unesc(m[1])); return parts.join(''); };
function colIndex(ref) { const m = /^([A-Z]+)/.exec(ref); let n = 0; for (const ch of m[1]) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; }

function parseSheetXml(xml, shared) {
  const rows = [];
  const rowRe = /<row\b[^>]*>([\s\S]*?)<\/row>/g; let rm;
  while ((rm = rowRe.exec(xml))) {
    const row = [];
    const cellRe = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g; let cm;
    while ((cm = cellRe.exec(rm[1]))) {
      const attrs = cm[1], body = cm[2] || '';
      const ref = /\br="([A-Z]+\d+)"/.exec(attrs); if (!ref) continue;
      const t = (/\bt="([^"]+)"/.exec(attrs) || [])[1];
      let v = '';
      if (t === 'inlineStr') v = textOf(body);
      else {
        const vm = /<v>([\s\S]*?)<\/v>/.exec(body);
        if (vm) v = t === 's' ? (shared[Number(vm[1])] || '') : t === 'str' || t === 'b' || t === 'e' ? unesc(vm[1]) : Number(vm[1]);
      }
      row[colIndex(ref[1])] = v;
    }
    for (let i = 0; i < row.length; i++) if (row[i] === undefined) row[i] = '';
    rows.push(row);
  }
  return rows.filter((r) => r.some((v) => String(v).trim() !== ''));
}

/** 回傳 [{ name, rows }]；rows 為二維陣列（數字保留為 number） */
export async function readXlsx(bytes) {
  const files = await unzip(bytes, (n) => /^xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|worksheets\/[^/]+\.xml)$/.test(n));
  if (!files['xl/workbook.xml']) throw new Error('不是有效的 Excel（.xlsx）檔');
  const wb = dec.decode(files['xl/workbook.xml']);
  const rels = files['xl/_rels/workbook.xml.rels'] ? dec.decode(files['xl/_rels/workbook.xml.rels']) : '';
  const relMap = {};
  for (const m of rels.matchAll(/<Relationship\b[^>]*>/g)) {
    const id = /\bId="([^"]+)"/.exec(m[0]), tg = /\bTarget="([^"]+)"/.exec(m[0]);
    if (id && tg) relMap[id[1]] = tg[1].replace(/^\/?(xl\/)?/, '');
  }
  const shared = [];
  if (files['xl/sharedStrings.xml']) for (const m of dec.decode(files['xl/sharedStrings.xml']).matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)) shared.push(textOf(m[1]));
  const sheets = [];
  let idx = 0;
  for (const m of wb.matchAll(/<sheet\b[^>]*>/g)) {
    idx++;
    const name = unesc((/\bname="([^"]*)"/.exec(m[0]) || [])[1] || 'Sheet' + idx);
    const rid = (/\br:id="([^"]+)"/.exec(m[0]) || [])[1];
    const target = (rid && relMap[rid]) || 'worksheets/sheet' + idx + '.xml';
    const data = files['xl/' + target];
    if (data) sheets.push({ name, rows: parseSheetXml(dec.decode(data), shared) });
  }
  if (!sheets.length) throw new Error('Excel 裡找不到任何工作表');
  return sheets;
}

/** 讀取使用者選的檔案（.xlsx 或 .csv）→ 表格列 */
export async function readTable(file) {
  const name = String(file.name || '').toLowerCase();
  if (/\.xls$/.test(name)) throw new Error('舊版 .xls 無法讀取，請另存為 .xlsx 或 CSV UTF-8');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const isZip = bytes[0] === 0x50 && bytes[1] === 0x4B;           // 以檔頭判斷，不依賴副檔名（手機下載的檔案常常沒有副檔名）
  if (isZip || /\.(xlsx|xlsm)$/.test(name)) {
    const sheets = await readXlsx(bytes);
    const hit = sheets.find((s) => s.name === SHEET_NAME) || sheets.find((s) => s.rows[0] && String(s.rows[0][0]).trim() === HEADERS[0]) || sheets[0];
    return hit.rows;
  }
  if (bytes[0] === 0xD0 && bytes[1] === 0xCF) throw new Error('舊版 .xls 無法讀取，請另存為 .xlsx 或 CSV UTF-8');
  if (/\.(csv|txt|tsv)$/.test(name) || !/\.[a-z0-9]+$/.test(name)) return parseCsv(new TextDecoder('utf-8').decode(bytes));
  throw new Error('請上傳 .xlsx 或 .csv 檔');
}

// ───── 表格 → 資料集 ─────
const clean = (v) => (v === null || v === undefined ? '' : String(v).trim());

function parseColors(text, where, errors) {
  if (!text) return null;
  const out = [], seen = {};
  text.split(/[、;；\n]+/).map((x) => x.trim()).filter(Boolean).forEach((part) => {
    const m = /^(.*?)\s*[:：]\s*(#[0-9a-fA-F]{6})$/.exec(part);
    const name = (m ? m[1] : part).trim();
    if (!m && /[:：]/.test(part)) { errors.push(where + '顏色「' + part + '」格式不正確（色碼須為 #RRGGBB）'); return; }
    if (!name) return;
    if (seen[name]) { errors.push(where + '顏色重複：' + name); return; }
    seen[name] = true;
    out.push({ name, hex: m ? m[2].toUpperCase() : null });
  });
  return out.length ? out : null;
}

/**
 * rows：含標題列的二維陣列；meta：{ brand, as_of, dataset_name? }
 * 回傳 { dataset, errors, warnings }；有 errors 時不應送出
 */
export function rowsToDataset(rows, meta) {
  const errors = [], warnings = [];
  if (!rows || rows.length < 2) return { dataset: null, errors: ['檔案裡沒有資料列（第一列須為標題列）'], warnings };
  const head = rows[0].map((x) => clean(x).replace(/\s+/g, ''));
  const col = {};
  HEADERS.forEach((h) => { col[h] = head.indexOf(h.replace(/\s+/g, '')); });
  const lack = ['車系', '版本名稱', '建議售價(元)'].filter((h) => col[h] < 0);
  if (lack.length) return { dataset: null, errors: ['標題列缺少欄位：' + lack.join('、') + '（請使用下載的範本，不要改標題文字）'], warnings };
  const get = (r, h) => (col[h] < 0 ? '' : clean(r[col[h]]));
  const models = [], byName = {};
  let cur = null;
  rows.slice(1).forEach((r, i) => {
    const line = i + 2, where = '第 ' + line + ' 列：';
    if (!r.some((v) => clean(v) !== '')) return;
    const series = get(r, '車系');
    const vname = get(r, '版本名稱');
    if (series) {
      if (byName[series]) { errors.push(where + '車系「' + series + '」已出現在前面，同一車系的版本請連續放在一起'); cur = byName[series]; }
      else {
        const bodyRaw = get(r, '車身類型');
        const body = bodyRaw ? BODY[bodyRaw.toUpperCase()] || BODY[bodyRaw] : null;
        if (bodyRaw && !body) errors.push(where + '車身類型「' + bodyRaw + '」不正確（可填 SUV、SEDAN、MPV、COUPE、HATCH 或 休旅、轎車、商旅、跑車、掀背）');
        const yRaw = get(r, '年式');
        let year = null;
        if (yRaw) { year = Number(yRaw); if (!Number.isInteger(year) || year < 1990 || year > 2100) { errors.push(where + '年式「' + yRaw + '」不正確（請填西元年，例如 2027）'); year = null; } }
        const colors = parseColors(get(r, '顏色'), where, errors);
        cur = { series, name: series, body_type: body || null, category: get(r, '類別') || null, model_year: year, note: get(r, '備註') || null, variants: [] };
        if (colors) cur.colors = colors;
        byName[series] = cur; models.push(cur);
      }
    } else if (!cur) { errors.push(where + '最前面的資料列必須填寫車系'); return; }
    else if (get(r, '車身類型') || get(r, '年式') || get(r, '顏色') || get(r, '類別')) warnings.push(where + '車身類型、類別、年式、顏色只讀取車系第一列，這一列的內容已忽略');
    if (!vname) { errors.push(where + '缺少版本名稱'); return; }
    if (cur.variants.some((v) => v.name === vname)) { errors.push(where + '同一車系版本名稱重複：' + vname); return; }
    const money = {};
    MONEY_COLS.forEach(([hdr, key, label]) => {
      const raw = get(r, hdr).replace(/[,，\s]|^NT\$?|元$/gi, '');
      money[key] = null;
      if (raw === '') return;
      const n = Number(raw);
      if (!Number.isInteger(n) || n < 0 || n > 1e9) errors.push(where + label + '「' + get(r, hdr) + '」須為整數（元），不要有小數或文字');
      else money[key] = n;
    });
    const sRaw = get(r, '座位數');
    let seats = null;
    if (sRaw !== '') { seats = Number(sRaw); if (!Number.isInteger(seats) || seats < 1 || seats > 20) { errors.push(where + '座位數「' + sRaw + '」須為 1～20 的整數'); seats = null; } }
    const v = { name: vname, powertrain: get(r, '動力') || null, msrp: money.msrp };
    if (money.settlement !== null) v.settlement = money.settlement;
    if (money.minimum_price !== null) v.minimum_price = money.minimum_price;
    if (seats !== null) v.seats = seats;
    cur.variants.push(v);
  });
  if (!models.length) errors.push('沒有讀到任何車型');
  const brand = clean(meta && meta.brand), asOf = clean(meta && meta.as_of);
  if (!brand) errors.push('請填寫品牌');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(asOf)) errors.push('資料整理日須為 YYYY-MM-DD');
  if (errors.length) return { dataset: null, errors, warnings };
  return {
    dataset: { format: 'sales-os-catalog/v1', dataset_name: clean(meta.dataset_name) || brand + ' 車型資料（Excel 匯入）', brand, as_of: asOf, currency: 'TWD',
      disclaimer: '由 Excel／CSV 匯入的建議售價，匯入前請逐一核對。', models },
    errors, warnings
  };
}

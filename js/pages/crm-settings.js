/**
 * 客戶與商機規則（Owner）：保險提醒天數、保固預警、客戶分級規則、商機評分權重、月底候選門檻、個資保存期限。
 * 這些都是你「個人」的分類與提醒參數，不是公司制度；每次修改都有版本與稽核紀錄，可隨時改回。
 */
import { h, mount, loading, errorState, toast, confirmDanger, newKey, icon } from '../ui.js';
import { api } from '../api.js';

export const title = '客戶與商機規則';
export const perm = ['system', 'manage'];

const METRICS = [['delivered_units', '交車台數'], ['open_leads', '進行中商機'], ['referrals', '轉介紹人數'], ['days_since_contact', '距上次聯絡天數'], ['signed_orders', '簽約訂單數'], ['quotes_sent', '已送報價數'], ['insurance_active', '有效保單數']];
const OPS = [['>=', '≥'], ['>', '＞'], ['<=', '≤'], ['<', '＜'], ['==', '＝']];
const STAGES = [['NEW', '新進'], ['NEEDS', '了解需求'], ['TEST_QUOTE', '試乘／報價'], ['NEGOTIATE', '議價'], ['SIGNED', '已簽約待交車']];
const WEIGHTS = [['has_budget', '已填預算'], ['has_variant', '已選定版本'], ['has_quote', '已有報價'], ['contacted_7d', '7 天內有聯絡'], ['contacted_30d', '30 天內有聯絡'], ['stale_30d', '超過 30 天沒聯絡'],
  ['followup_set', '已排下次追蹤'], ['followup_overdue', '追蹤已逾期'], ['has_blocker', '有卡關原因'], ['feasibility_known', '已確認交車可行性'], ['close_this_month', '預計本月成交'], ['has_competitor', '有競品比較']];

async function save(def, key, label, value, before, reload) {
  const c = await confirmDanger({ title: '儲存「' + label + '」', impact: '會建立新版本並留下稽核紀錄。', confirmText: '儲存', requireReason: true, danger: false });
  if (!c.ok) return;
  try { await api('settings.update', { key, value, reason: c.reason, expected_row_version: def.row_version ?? undefined }, newKey('set')); toast('已儲存', 'ok'); reload(); }
  catch (e) { toast(e.message, 'bad'); }
}

const section = (title, hint, ...body) => h('section', { class: 'card stack', style: 'margin-top:14px' }, h('h3', null, title), hint ? h('p', { class: 'meta' }, hint) : null, ...body);
const numInput = (v, o) => h('input', Object.assign({ type: 'number', inputmode: 'numeric', value: v ?? '', step: '1' }, o || {}));

function simpleNumber(defs, key, label, hint, min, max, nullable, reload) {
  const d = defs[key], inp = numInput(d.value, { min: String(min), max: String(max), 'aria-label': label, placeholder: nullable ? '未設定' : '' });
  return section(label, hint, h('div', { class: 'row' }, inp, h('button', { class: 'btn', onclick: () => {
    const raw = inp.value.trim();
    let v = raw === '' ? null : Number(raw);
    if (v === null && !nullable) { toast('請輸入數字', 'bad'); return; }
    if (v !== null && (!Number.isInteger(v) || v < min || v > max)) { toast('請輸入 ' + min + '–' + max + ' 的整數', 'bad'); return; }
    save(d, key, label, v, d.value, reload);
  } }, '儲存')));
}

function dayList(defs, key, heading, hint, o, reload) {
  const d = defs[key], days = (d.value || []).slice().sort((a, b) => b - a);
  const box = h('div', { class: 'stack' }), inp = numInput('', { min: String(o.min), max: String(o.max), placeholder: '天數', 'aria-label': '新增天數' });
  const draw = () => mount(box, h('div', { class: 'chips' }, days.map((x) => h('span', { class: 'badge tag' }, o.fmt(x), h('button', { class: 'tag-x', type: 'button', 'aria-label': '移除 ' + x, onclick: () => { if (days.length <= 1) { toast('至少保留一個', 'bad'); return; } days.splice(days.indexOf(x), 1); draw(); } }, '×')))),
    h('div', { class: 'row' }, inp, h('button', { class: 'btn ghost', type: 'button', onclick: () => { const v = Number(inp.value); if (inp.value === '' || !Number.isInteger(v) || v < o.min || v > o.max || days.includes(v)) { toast('請輸入 ' + o.min + '–' + o.max + ' 之間、尚未加入的整數', 'bad'); return; } if (days.length >= o.maxLen) { toast('最多 ' + o.maxLen + ' 個', 'bad'); return; } days.push(v); days.sort((a, b) => b - a); inp.value = ''; draw(); } }, icon('plus'), '加入')));
  draw();
  return section(heading, hint, box, h('button', { class: 'btn', onclick: () => save(d, key, heading, days.slice().sort((a, b) => b - a), d.value, reload) }, '儲存'));
}
const reminderDays = (defs, reload) => dayList(defs, 'insurance.reminder_days', '保險到期提醒天數', '保險續約看板依這些天數分級（最多 6 個）。', { min: 1, max: 365, maxLen: 6, fmt: (x) => '到期前 ' + x + ' 天' }, reload);

const MD_RE = /^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/, DATE_RE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
function festivals(defs, reload) {
  const d = defs['calendar.festivals'];
  // 畫面上每列只有一個「日期」欄：MM-DD＝每年重複；YYYY-MM-DD＝只出現一次（農曆節日用）
  const list = (d.value || []).map((f) => ({ when: f.date || f.md, name: f.name }));
  const box = h('div', { class: 'stack' });
  const draw = () => mount(box, list.length ? list.map((f, i) => h('div', { class: 'row' },
    h('input', { type: 'text', value: f.when, placeholder: 'MM-DD 或 YYYY-MM-DD', maxlength: '10', 'aria-label': '日期', oninput: (e) => { f.when = e.target.value.trim(); } }),
    h('input', { type: 'text', value: f.name, placeholder: '節日名稱', maxlength: '20', 'aria-label': '節日名稱', oninput: (e) => { f.name = e.target.value.trim(); } }),
    h('button', { class: 'btn ghost sm', type: 'button', onclick: () => { list.splice(i, 1); draw(); } }, '刪除'))) : h('p', { class: 'meta' }, '尚未設定節日。'),
    list.length < 80 ? h('button', { class: 'btn ghost', type: 'button', onclick: () => { list.push({ when: '', name: '' }); draw(); } }, icon('plus'), '新增節日') : null);
  draw();
  const paste = h('textarea', { rows: '4', placeholder: '一行一個，例如：\n2027-02-06 春節\n2027-06-09 端午節', 'aria-label': '貼上多個節日' });
  const importBtn = h('button', { class: 'btn ghost', type: 'button', onclick: () => {
    const bad = [];
    paste.value.split('\n').map((x) => x.trim()).filter(Boolean).forEach((line) => {
      const m = line.match(/^(\d{4}-\d{2}-\d{2}|\d{2}-\d{2})\s+(.{1,20})$/);
      if (m && (DATE_RE.test(m[1]) || MD_RE.test(m[1]))) list.push({ when: m[1], name: m[2].trim() }); else bad.push(line);
    });
    if (bad.length) toast('這幾行格式不對，未匯入：' + bad.slice(0, 3).join('；'), 'bad'); else { paste.value = ''; toast('已加入，請按「儲存」', 'ok'); }
    draw();
  } }, '加入貼上的節日');
  return section('節日提醒', '「MM-DD」（例如 12-25）每年重複；「YYYY-MM-DD」只出現那一天，適合農曆節日（系統不內建農曆表，請自行輸入該年日期）。', h('div', { class: 'stack' }, box, paste, importBtn), h('button', { class: 'btn', onclick: () => {
    if (list.some((f) => !(MD_RE.test(f.when) || DATE_RE.test(f.when)) || !f.name)) { toast('每個節日都要填正確日期（MM-DD 或 YYYY-MM-DD）與名稱', 'bad'); return; }
    save(d, 'calendar.festivals', '節日提醒', list.map((f) => (DATE_RE.test(f.when) ? { date: f.when, name: f.name } : { md: f.when, name: f.name })), d.value, reload);
  } }, '儲存'));
}

function choice(defs, key, heading, hint, options, reload) {
  const d = defs[key]; let cur = d.value;
  const g = h('div', { class: 'chips' }, options.map(([v, t]) => h('button', { type: 'button', class: 'chip', 'aria-pressed': String(v === cur), onclick: () => { cur = v; g.querySelectorAll('.chip').forEach((c, i) => c.setAttribute('aria-pressed', String(options[i][0] === cur))); } }, t)));
  return section(heading, hint, g, h('button', { class: 'btn', onclick: () => save(d, key, heading, cur, d.value, reload) }, '儲存'));
}

function gradeRules(defs, reload) {
  const d = defs['crm.grade_rules'], rules = JSON.parse(JSON.stringify(d.value || []));
  const box = h('div', { class: 'stack' });
  const draw = () => {
    mount(box, rules.length ? rules.map((r, i) => h('div', { class: 'card stack rule' },
      h('div', { class: 'row' }, h('span', { class: 'badge' }, '第 ' + (i + 1) + ' 條'), h('input', { type: 'text', maxlength: '12', value: r.grade, placeholder: '等級名稱', 'aria-label': '等級名稱', oninput: (e) => { r.grade = e.target.value; } }),
        h('span', { class: 'spacer' }), h('button', { class: 'btn ghost sm', type: 'button', disabled: i === 0 || null, 'aria-label': '上移', onclick: () => { [rules[i - 1], rules[i]] = [rules[i], rules[i - 1]]; draw(); } }, '↑'),
        h('button', { class: 'btn ghost sm', type: 'button', disabled: i === rules.length - 1 || null, 'aria-label': '下移', onclick: () => { [rules[i + 1], rules[i]] = [rules[i], rules[i + 1]]; draw(); } }, '↓'),
        h('button', { class: 'btn ghost sm', type: 'button', onclick: () => { rules.splice(i, 1); draw(); } }, '刪除')),
      h('div', { class: 'meta' }, '當以下條件全部成立時：'),
      r.conditions.map((c, j) => h('div', { class: 'row' },
        h('select', { 'aria-label': '指標', onchange: (e) => { c.metric = e.target.value; } }, METRICS.map(([k, l]) => h('option', { value: k, selected: c.metric === k || null }, l))),
        h('select', { 'aria-label': '比較', onchange: (e) => { c.op = e.target.value; } }, OPS.map(([k, l]) => h('option', { value: k, selected: c.op === k || null }, l))),
        numInput(c.value, { 'aria-label': '數值', oninput: (e) => { c.value = e.target.value === '' ? NaN : Number(e.target.value); } }),
        r.conditions.length > 1 ? h('button', { class: 'btn ghost sm', type: 'button', 'aria-label': '移除條件', onclick: () => { r.conditions.splice(j, 1); draw(); } }, '×') : null)),
      r.conditions.length < 5 ? h('button', { class: 'btn ghost sm', type: 'button', onclick: () => { r.conditions.push({ metric: 'delivered_units', op: '>=', value: 1 }); draw(); } }, icon('plus'), '加條件') : null)) : h('p', { class: 'meta' }, '目前沒有規則，所有客戶都會是「未分級」。'),
    rules.length < 12 ? h('button', { class: 'btn ghost', type: 'button', onclick: () => { rules.push({ grade: '', conditions: [{ metric: 'delivered_units', op: '>=', value: 1 }] }); draw(); } }, icon('plus'), '新增規則') : null);
  };
  draw();
  return section('客戶分級規則', '由上而下比對，第一條條件全部成立的就是該客戶的等級。這是你自己的分類，不代表公司的客戶制度。', box, h('button', { class: 'btn', onclick: () => {
    for (const r of rules) { r.grade = String(r.grade).trim(); if (!r.grade) { toast('每條規則都要有等級名稱', 'bad'); return; } if (r.conditions.some((c) => !Number.isFinite(c.value))) { toast('請填好每個條件的數值', 'bad'); return; } }
    save(d, 'crm.grade_rules', '客戶分級規則', rules, d.value, reload);
  } }, '儲存規則'));
}

function scoreWeights(defs, reload) {
  const d = defs['leads.score_weights'], w = JSON.parse(JSON.stringify(d.value || { stage: {} }));
  w.stage = w.stage || {};
  const inp = (get, set, label) => h('div', { class: 'field' }, h('label', null, label), numInput(get() ?? 0, { min: '-100', max: '100', oninput: (e) => { set(e.target.value === '' ? NaN : Number(e.target.value)); } }));
  return section('商機評分權重', '分數 = 階段基本分 + 各項加減分，最後限制在 0–100。只是排序與提醒的參考，不是成交機率。',
    h('h4', null, '各階段基本分'), h('div', { class: 'grid cols-2 cols-3-md' }, STAGES.map(([k, l]) => inp(() => w.stage[k], (v) => { w.stage[k] = v; }, l))),
    h('h4', null, '加減分項目（可填負數）'), h('div', { class: 'grid cols-2 cols-3-md' }, WEIGHTS.map(([k, l]) => inp(() => w[k], (v) => { w[k] = v; }, l))),
    h('button', { class: 'btn', onclick: () => {
      const all = Object.keys(w.stage).map((k) => w.stage[k]).concat(WEIGHTS.map(([k]) => w[k]));
      if (all.some((v) => v !== undefined && (!Number.isInteger(v) || v < -100 || v > 100))) { toast('每一項都須是 −100 到 100 的整數', 'bad'); return; }
      save(d, 'leads.score_weights', '商機評分權重', w, d.value, reload);
    } }, '儲存權重'), h('p', { class: 'meta' }, '儲存後到「商機」頁按「重新計算全部分數」，新權重才會套用到既有商機。'));
}

export async function render(el, ctx) {
  const reload = () => render(el, ctx);
  mount(el, loading());
  let list;
  try { list = await api('settings.list'); } catch (e) { mount(el, errorState(e, reload)); return; }
  const defs = {}; list.forEach((s) => { defs[s.key] = s; });
  mount(el, h('div', { class: 'page-head' }, h('h2', null, '客戶與商機規則')),
    h('div', { class: 'notice' }, '這裡的數字都是你個人的分類與提醒設定，不是公司規定。每次儲存會留下版本與原因。'),
    reminderDays(defs, reload),
    h('h3', { style: 'margin-top:22px' }, '月曆提醒'),
    dayList(defs, 'calendar.birthday_lead_days', '生日提前提醒', '生日當天一律顯示；這裡設定要提前幾天預告（0 = 只在當天）。', { min: 0, max: 60, maxLen: 6, fmt: (x) => x === 0 ? '當天' : '前 ' + x + ' 天' }, reload),
    dayList(defs, 'calendar.post_delivery_care_days', '購車後關懷', '交車後第幾天提醒你關懷客戶；已經建立當天關懷紀錄的就不會重複提醒。', { min: 1, max: 365, maxLen: 6, fmt: (x) => '交車後 ' + x + ' 天' }, reload),
    choice(defs, 'calendar.anniversary_enabled', '交車週年', '每年交車日在月曆顯示「第 N 週年」。', [[true, '顯示'], [false, '不顯示']], reload),
    simpleNumber(defs, 'calendar.vehicle_warranty_months', '新車保固月數', '依你銷售車款的實際保固條款填寫（月）；未填就不會產生新車保固提醒。本系統不預設任何保固期。', 1, 240, true, reload),
    simpleNumber(defs, 'replacement.min_vehicle_years', '換車商機：車齡門檻（年）', '已交車滿幾年的車主會列入「換車商機」名單。依你自己的經驗設定；未填就不產生名單，本系統不預設換車週期。', 1, 30, true, reload),
    dayList(defs, 'calendar.loan_remind_days', '貸款到期預警天數', '貸款到期前幾天提醒（到期當天一律會顯示）。這只是提醒節奏。', { min: 0, max: 180, maxLen: 4, fmt: (x) => '到期前 ' + x + ' 天' }, reload),
    dayList(defs, 'calendar.warranty_remind_days', '新車保固預警天數', '保固到期前幾天提醒（需先填保固月數）。', { min: 1, max: 365, maxLen: 6, fmt: (x) => '到期前 ' + x + ' 天' }, reload),
    dayList(defs, 'calendar.quote_expiry_remind_days', '報價到期預警', '已發送、尚未回覆的報價，到期前幾天提醒（到期當天一律顯示）。', { min: 0, max: 30, maxLen: 4, fmt: (x) => x === 0 ? '當天' : '前 ' + x + ' 天' }, reload),
    dayList(defs, 'calendar.promo_end_remind_days', '優惠結束預警', '啟用中的優惠活動結束前幾天提醒（結束當天一律顯示）。', { min: 0, max: 60, maxLen: 4, fmt: (x) => x === 0 ? '當天' : '前 ' + x + ' 天' }, reload),
    choice(defs, 'calendar.feb29_birthday_rule', '2/29 生日在非閏年', '非閏年時要在哪一天提醒。未設定時月曆會標註「尚未設定」。', [[null, '尚未設定'], ['FEB28', '2/28'], ['MAR1', '3/1']], reload),
    festivals(defs, reload),
    h('h3', { style: 'margin-top:22px' }, '客戶與售後'),
    simpleNumber(defs, 'service.warranty_warn_days', '保固到期預警天數', '保固到期前幾天，在售後看板列為「即將到期」。', 0, 365, false, reload),
    gradeRules(defs, reload), scoreWeights(defs, reload),
    simpleNumber(defs, 'leads.month_end_min_score', '月底候選分數門檻', '沒填預計成交日的商機，分數達到這個值才列入月底候選（只看試乘報價以後的階段）。', 0, 100, false, reload),
    simpleNumber(defs, 'privacy.retention_months', '個資保存期限（月）', '客戶超過這段時間沒有任何往來，列為「可檢視匿名化」。請依你的公司與法規要求設定；留空＝不判定。範圍 6–240。', 6, 240, true, reload));
}

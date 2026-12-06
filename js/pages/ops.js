/**
 * 環境與配額（Owner）：環境檢查（dev／test／prod 與資料庫標記）、用量與排程任務、稽核封存。
 * Google 不提供「剩餘配額」查詢，這裡顯示的是系統自己的計數與你填的上限；沒填的項目只統計、不判斷。
 */
import { h, mount, loading, errorState, toast, confirmDanger, fmtDateTime, newKey, icon, isMobile, busy, empty } from '../ui.js';
import { api } from '../api.js';
import { formDialog, dataTable, dataCards, barChart, num } from '../finance-ui.js';

export const title = '環境與配額';
export const perm = ['system', 'manage'];

const STATUS = { OK: ['ok', '正常'], WARN: ['warn', '注意'], FAIL: ['bad', '異常'] };
const METRIC = { urlfetch: '外部請求', ocr: '文件辨識', line_reply: 'LINE 回覆', line_push: 'LINE 推播' };
const JOB_STATE = { OK: ['ok', '完成'], FAILED: ['bad', '失敗'], SKIPPED: ['', '略過'] };
const ARC_STATE = { CREATED: ['info', '已建立'], VERIFIED: ['ok', '已驗證'], VERIFY_FAILED: ['bad', '驗證失敗'], PRUNED: ['', '已精簡'] };

const badge = (map, k) => { const [c, t] = map[k] || ['', k || '—']; return h('span', { class: 'badge ' + c }, t); };
const section = (t, hint, ...body) => h('section', { class: 'card stack', style: 'margin-top:14px' }, h('h3', null, t), hint ? h('p', { class: 'meta' }, hint) : null, ...body);

// ───────── 環境檢查 ─────────
async function envTab(el, reload) {
  mount(el, loading());
  let r;
  try { r = await api('ops.envCheck'); } catch (e) { mount(el, errorState(e, reload)); return; }
  const conflict = r.marker_state === 'env_conflict' || r.marker_state === 'db_changed';
  mount(el,
    h('div', { class: 'card stack' },
      h('div', { class: 'row' }, h('h3', { class: 'spacer' }, '目前環境：' + r.env.label), badge(STATUS, r.overall)),
      h('p', { class: 'meta' }, r.env.explicit ? '由指令碼屬性 ENV 設定。' : '尚未設定 ENV，系統一律當作「正式」。請在 Apps Script 的專案設定 → 指令碼屬性新增 ENV（dev、test 或 prod）。'),
      r.env.env !== 'prod' ? h('div', { class: 'notice warn' }, '這是' + r.env.label + '環境：LINE 推播預設不會實際送出，畫面頂端也會顯示橫幅提醒。') : null),
    h('div', { class: 'list', style: 'margin-top:14px' }, r.checks.map((c) => h('div', { class: 'list-item' },
      h('div', { class: 'grow' }, h('strong', null, c.label), c.detail ? h('div', { class: 'meta' }, c.detail) : null), badge(STATUS, c.status)))),
    h('div', { class: 'row', style: 'margin-top:14px;flex-wrap:wrap' },
      conflict ? h('button', { class: 'btn', onclick: async () => {
        const c = await confirmDanger({ title: '確認環境與資料庫', impact: '確認後，系統會把目前的「環境＋資料庫」記為正確組合，並解除對外推播的封鎖。請先確認這是刻意的操作。', confirmText: '確認這是刻意的', requireReason: true, danger: false });
        if (!c.ok) return;
        try { await api('ops.envAcknowledge', { reason: c.reason }, newKey('env')); toast('已確認', 'ok'); reload(); } catch (e) { toast(e.message, 'bad'); }
      } }, '確認這是刻意的') : null,
      (() => { const b = h('button', { class: 'btn ghost', onclick: () => busy(b, async () => {
        try { const t = await api('ops.pushTest', {}, newKey('ptest')); toast(t.state === 'SENT' ? '已送出，請看你的 LINE' : '未送出：' + (t.error || t.state), t.state === 'SENT' ? 'ok' : 'bad'); }
        catch (e) { toast(e.message, 'bad'); }
      }) }, h('span', { class: 'lbl' }, '傳一則測試推播給我')); return b; })(),
      h('a', { class: 'btn ghost', href: '#/line' }, '前往 LINE 小幫手設定')));
}

// ───────── 用量與任務 ─────────
function usageBar(pct, label) {
  const p = pct === null || pct === undefined ? 0 : Math.max(0, Math.min(100, pct));
  return h('div', { class: 'usage' }, h('div', { class: 'usage-bar', role: 'img', 'aria-label': label + ' ' + (pct ?? '—') + '%' }, h('i', { style: 'width:' + p + '%', class: p >= 90 ? 'hi' : p >= 70 ? 'mid' : '' })));
}

function limitsDialog(q, reload) {
  const cur = {}; q.rows.forEach((r) => { cur[r.metric] = r.limit; });
  formDialog({ title: '每日上限（自行填寫）', lead: '依你的 Google 帳號類型與 LINE 方案填寫；留空代表不判斷，只統計。系統不會替你假設任何官方額度。',
    fields: [['urlfetch', '外部請求次數／日'], ['ocr', '文件辨識次數／日'], ['line_reply', 'LINE 回覆則數／日']].map(([name, label]) => ({ name, label, type: 'number', min: 1, value: cur[name] ?? '' })),
    submitText: '儲存', onSubmit: async (v, key) => {
      await api('settings.update', { key: 'quota.daily_limits', value: { urlfetch: v.urlfetch, ocr: v.ocr, line_reply: v.line_reply }, reason: '調整每日上限' }, key);
      toast('已儲存', 'ok'); reload();
    } });
}

function thresholdsDialog(reload) {
  api('settings.list').then((list) => {
    const get = (k) => (list.find((s) => s.key === k) || {}).value;
    const defs = [['quota.sheet_cells_warn_pct', '試算表儲存格警示（%）', 10, 99], ['quota.drive_warn_pct', '雲端硬碟警示（%）', 10, 99], ['quota.exec_warn_seconds', '排程任務偏慢警示（秒）', 30, 340]];
    formDialog({ title: '警示門檻', lead: '超過門檻時，系統會通知 Owner（每項每天最多一次）。',
      fields: defs.map(([name, label, min, max]) => ({ name, label, type: 'number', min, max, required: true, value: get(name) })),
      submitText: '儲存', onSubmit: async (v) => {
        for (const [name, , min, max] of defs) {
          if (v[name] < min || v[name] > max) throw new Error('請輸入 ' + min + '–' + max + ' 的整數');
        }
        for (const [name] of defs) if (v[name] !== get(name)) await api('settings.update', { key: name, value: v[name], reason: '調整警示門檻' }, newKey('thr'));
        toast('已儲存', 'ok'); reload();
      } });
  }).catch((e) => toast(e.message, 'bad'));
}

async function usageTab(el, reload) {
  mount(el, loading());
  let q;
  try { q = await api('ops.quota'); } catch (e) { mount(el, errorState(e, reload)); return; }
  const gb = (n) => (n / 1073741824).toFixed(2) + ' GB';
  const jobsTable = { columns: [{ key: 'at', label: '時間', type: 'text' }, { key: 'job', label: '任務', type: 'text' }, { key: 'st', label: '結果', type: 'text' }, { key: 'sec', label: '耗時（秒）', type: 'text' }, { key: 'err', label: '錯誤', type: 'text' }],
    rows: q.jobs.map((j) => ({ at: fmtDateTime(j.started_at), job: j.job, st: (JOB_STATE[j.state] || [0, j.state])[1], sec: j.duration_ms === null ? '—' : (j.duration_ms / 1000).toFixed(1), err: j.error || '' })) };
  mount(el,
    q.warnings.length ? h('div', { class: 'stack' }, q.warnings.map((w) => h('div', { class: 'notice ' + (w.severity === 'HIGH' ? 'bad' : 'warn'), role: 'alert' }, w.text))) : h('div', { class: 'notice' }, '目前沒有用量警示。'),
    h('p', { class: 'meta', style: 'margin-top:8px' }, q.note),
    section('今天的用量', '次數由系統自己累計；上限是你填的，不代表 Google 或 LINE 的官方額度。',
      h('div', { class: 'list' }, q.rows.map((r) => h('div', { class: 'list-item' },
        h('div', { class: 'grow' }, h('strong', null, METRIC[r.metric]), h('div', { class: 'meta' }, r.metric === 'line_push' ? '每月額度請到「LINE 小幫手」設定' : r.limit ? '上限 ' + num(r.limit) : '上限未設定（只統計）')),
        h('div', { class: 'grow' }, r.limit ? usageBar(r.pct, METRIC[r.metric]) : null), h('strong', null, num(r.used_today))))),
      h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => limitsDialog(q, reload) }, '設定每日上限'), h('button', { class: 'btn ghost', onclick: () => thresholdsDialog(reload) }, '警示門檻')),
      q.month_push.limit ? h('div', { class: 'stack' }, h('strong', null, '本月 LINE 推播 ' + num(q.month_push.used) + ' / ' + num(q.month_push.limit)), usageBar(q.month_push.pct, '本月推播')) : h('p', { class: 'meta' }, '本月 LINE 推播 ' + num(q.month_push.used) + ' 則（未設定月額度）')),
    section('近 7 天', null, barChart(q.days.map((d) => Object.assign({}, d, { day: d.day.slice(5) })), 'day', [{ key: 'urlfetch', label: '外部請求' }, { key: 'line_push', label: 'LINE 推播' }, { key: 'ocr', label: '文件辨識' }], { fmt: num })),
    section('儲存空間', '試算表上限約 1,000 萬個儲存格；稽核紀錄是成長最快的部分，可在「稽核封存」處理。',
      q.sheet && !q.sheet.error ? h('div', { class: 'stack' }, h('strong', null, '試算表：' + num(q.sheet.total_cells) + ' 格（' + q.sheet.pct + '%）'), usageBar(q.sheet.pct, '試算表儲存格'),
        h('div', { class: 'meta' }, '最大的工作表：' + q.sheet.top.map((t) => t.name + ' ' + num(t.cells)).join('、'))) : h('p', { class: 'meta' }, (q.sheet && q.sheet.error) || '無法讀取'),
      q.drive && !q.drive.error ? h('div', { class: 'stack' }, h('strong', null, '雲端硬碟：已用 ' + gb(q.drive.used) + (q.drive.limit ? ' / ' + gb(q.drive.limit) + '（' + q.drive.pct + '%）' : '（此帳號類型未提供上限）')), q.drive.pct !== null ? usageBar(q.drive.pct, '雲端硬碟') : null) : h('p', { class: 'meta' }, (q.drive && q.drive.error) || '')),
    section('排程任務紀錄', '只記錄失敗、偏慢，以及真的做了事的任務（例如推播、封存、每日備份）；每小時的例行空轉不記。',
      q.jobs.length ? (isMobile() ? dataCards(jobsTable) : dataTable(jobsTable)) : empty('還沒有任務紀錄')));
}

// ───────── 稽核封存 ─────────
function pruneDialog(a, cutoff, reload) {
  api('audit.archivePrunePlan', { period: a.period }).then((plan) => {
    const key = newKey('prune');
    const fields = [{ name: 'reason', label: '精簡原因', type: 'text', required: true }, { name: 'confirm_text', label: '輸入 ' + a.period + ' 以確認', type: 'text', required: true }];
    const lead = plan.ok ? '會刪除 ' + plan.rows + ' 列（' + plan.periods.map((p) => p.period + '：' + p.rows).join('、') + '）。系統會先重新讀取封存檔驗證、先做一份快照備份，之後的稽核鏈以最後一個精簡月份的 hash 當檢查點，仍可驗證。精簡後完整紀錄只存在封存檔，請確認封存資料夾已納入你自己的備份。'
      : '目前不能精簡：' + plan.blockers.join('；');
    if (!plan.ok) { formDialog({ title: '精簡 ' + a.period + ' 以前的稽核列', lead, fields: [], submitText: '關閉', onSubmit: async () => {} }); return; }
    formDialog({ title: '精簡 ' + a.period + ' 以前的稽核列', lead, fields, submitText: '確認精簡',
      onSubmit: async (v) => {
        const r = await api('audit.archivePrune', { period: a.period, reason: v.reason, confirm_text: v.confirm_text, idempotency_key: key }, key);
        toast('已精簡 ' + r.pruned_rows + ' 列', 'ok'); reload();
      } });
  }).catch((e) => toast(e.message, 'bad'));
}

async function archiveTab(el, reload) {
  mount(el, loading());
  let a;
  try { a = await api('audit.archiveList'); } catch (e) { mount(el, errorState(e, reload)); return; }
  const verify = (period) => async (ev) => {
    await busy(ev.currentTarget, async () => {
      try { const r = await api('audit.archiveVerify', { period }, newKey('arcv')); toast(r.ok ? period + ' 驗證通過' : period + ' 驗證未通過：' + r.problems.join('；'), r.ok ? 'ok' : 'bad'); reload(); }
      catch (e) { toast(e.message, 'bad'); }
    });
  };
  const rows = a.archives.map((x) => h('div', { class: 'list-item' },
    h('div', { class: 'grow' }, h('strong', null, x.period), h('div', { class: 'meta' }, num(x.row_count) + ' 列｜' + (x.pruned_at ? '精簡於 ' + fmtDateTime(x.pruned_at) : x.verified_at ? '驗證於 ' + fmtDateTime(x.verified_at) : '尚未驗證'))),
    badge(ARC_STATE, x.state),
    h('button', { class: 'btn ghost sm', onclick: verify(x.period) }, '重新驗證'),
    x.state === 'VERIFIED' && x.period < a.cutoff ? h('button', { class: 'btn ghost sm', onclick: () => pruneDialog(x, a.cutoff, reload) }, '精簡…') : null));
  mount(el,
    h('div', { class: 'card stack' },
      h('p', null, '稽核紀錄目前共 ', h('strong', null, num(a.total_rows)), ' 列。滿 ', h('strong', null, a.months + ' 個月'), ' 的月份（' + a.cutoff + ' 以前）可封存成獨立檔案，放在私有雲端硬碟。'),
      h('p', { class: 'meta' }, '封存只是複製，不會刪除任何資料；封存後系統會立刻重新讀檔驗證。「精簡」是另一個需要重新驗證身分的動作，只會刪除已驗證封存的最舊月份，並保留可驗證的檢查點。' + (a.checkpoint !== 'GENESIS' ? '目前已有檢查點。' : '')),
      h('div', { class: 'row', style: 'flex-wrap:wrap' },
        (() => { const b = h('button', { class: 'btn primary', disabled: a.pending.length ? null : true, onclick: () => busy(b, async () => {
          try { const r = await api('audit.archiveRun', {}, newKey('arc')); toast('已封存 ' + r.archived.length + ' 個月', 'ok'); reload(); } catch (e) { toast(e.message, 'bad'); }
        }) }, h('span', { class: 'lbl' }, '立即封存（' + a.pending.length + ' 個月待封存）')); return b; })(),
        h('button', { class: 'btn ghost', onclick: () => formDialog({ title: '封存月數', lead: '滿幾個月後才封存（3–120）。', fields: [{ name: 'months', label: '月數', type: 'number', min: 3, max: 120, required: true, value: a.months }], submitText: '儲存',
          onSubmit: async (v, key) => { await api('settings.update', { key: 'audit.archive_after_months', value: v.months, reason: '調整封存月數' }, key); toast('已儲存', 'ok'); reload(); } }) }, '調整月數'))),
    a.pending.length ? section('待封存', '每天凌晨 5 點的排程會自動處理（每次最多 3 個月）。', h('div', { class: 'chips' }, a.pending.map((p) => h('span', { class: 'badge' }, p.period + '｜' + num(p.rows) + ' 列')))) : null,
    h('h3', { style: 'margin-top:18px' }, '已封存'),
    a.archives.length ? h('div', { class: 'list' }, rows) : empty('還沒有封存'));
}

const TABS = [['env', '環境檢查', envTab], ['usage', '用量與任務', usageTab], ['archive', '稽核封存', archiveTab]];

export async function render(el, ctx) {
  const active = TABS.some((t) => t[0] === ctx.query.get('tab')) ? ctx.query.get('tab') : 'env';
  const body = h('div', { role: 'tabpanel' });
  const reload = () => (TABS.find((t) => t[0] === active)[2])(body, reload);
  mount(el, h('div', { class: 'page-head' }, h('h2', null, '環境與配額')),
    h('div', { class: 'tabs', role: 'tablist' }, TABS.map(([k, label]) => h('button', { class: 'tab', role: 'tab', 'aria-selected': String(k === active), onclick: () => { location.hash = '#/ops?tab=' + k; } }, label))), body);
  reload();
}

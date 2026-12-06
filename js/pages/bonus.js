/**
 * 台數獎金（§12）：本期進度（級距階梯圖＋目前位置）、下一台增量、情境、逐筆認列原因；規則管理與月結確認。
 * 公司實際級距由業主輸入；「載入規格示例」只建立標記為測試資料的規則，不能入帳。
 */
import { h, mount, loading, errorState, toast, dialog, newKey, busy, icon } from '../ui.js';
import { api } from '../api.js';
import { dateAfter } from '../forms.js';

export const title = '台數獎金';
export const perm = ['internal_pricing', 'read'];
const ntd = (v) => (v === null || v === undefined ? '未設定' : (v < 0 ? '−' : '') + 'NT$ ' + Math.abs(Math.round(v)).toLocaleString('zh-TW'));
export const MODES = { FULL_RETRO: '全數回溯', PROGRESSIVE: '分段累進', TOP_TIER_FIXED: '最高級距固定', STEP_FIXED_SUM: '逐階固定累加' };
const MODE_HELP = { FULL_RETRO: '達到某級距後，所有台數都用該級距單價計算', PROGRESSIVE: '每台依其所在區間的單價計算', TOP_TIER_FIXED: '只領達到的最高級距固定金額', STEP_FIXED_SUM: '每達一階加領該階固定金額' };
const EVENTS = { SIGNED: '簽約', REGISTERED: '領牌', DELIVERED: '交車', COMPANY_CONFIRMED: '公司確認' };
const PERIODS = { MONTH: '月', QUARTER: '季', CAMPAIGN: '活動期間' };
const SPEC_EXAMPLE = [{ threshold: 1, upper_bound: 4, amount: 0 }, { threshold: 5, upper_bound: 9, amount: 2000 }, { threshold: 10, upper_bound: 14, amount: 4000 }, { threshold: 15, upper_bound: 19, amount: 6000 }, { threshold: 20, upper_bound: null, amount: 10000 }];

/** 級距階梯：每階一格，高度依金額；目前台數以墨線標示 */
function ladder(st) {
  const tiers = st.tiers;
  if (!tiers.length) return null;
  const maxT = Math.max(st.units + 2, (tiers[tiers.length - 1].threshold || 0) + 4);
  const maxA = Math.max(...tiers.map((t) => t.amount), 1);
  const pos = (u) => (Math.min(u, maxT) / maxT * 100).toFixed(2) + '%';
  const steps = tiers.map((t, i) => {
    const end = t.upper_bound !== null ? t.upper_bound + 1 : (tiers[i + 1] ? tiers[i + 1].threshold : maxT);
    const reached = st.units >= t.threshold;
    return h('div', { class: 'lad-step' + (reached ? ' on' : ''), style: `left:${pos(t.threshold - 1 < 0 ? 0 : t.threshold - 1)};width:calc(${pos(end - 1)} - ${pos(t.threshold - 1 < 0 ? 0 : t.threshold - 1)});height:${12 + t.amount / maxA * 60}%`, title: t.threshold + ' 台起 ' + t.amount },
      h('span', { class: 'lad-amt' }, t.amount ? (t.amount >= 10000 ? (t.amount / 10000) + '萬' : t.amount.toLocaleString('zh-TW')) : '0'));
  });
  return h('div', { class: 'ladder', role: 'img', 'aria-label': `目前 ${st.units} 台，${st.next_threshold ? '再 ' + st.units_to_next + ' 台到下一級' : '已在最高級距'}` },
    h('div', { class: 'lad-plot' }, steps, h('div', { class: 'lad-now', style: 'left:' + pos(st.units) }, h('span', null, st.units + ' 台')),
      st.pending_units ? h('div', { class: 'lad-pending', style: `left:${pos(st.units)};width:calc(${pos(st.units + st.pending_units)} - ${pos(st.units)})` }) : null),
    h('div', { class: 'lad-axis' }, tiers.map((t) => h('span', { style: 'left:' + pos(t.threshold - 1 < 0 ? 0 : t.threshold - 1) }, t.threshold))));
}

function statusCard(st, canClose, reload) {
  return h('section', { class: 'bonus-card' },
    h('div', { class: 'row' }, h('h3', { class: 'spacer' }, st.name), st.is_test_data ? h('span', { class: 'badge warn' }, '測試資料，非公司制度') : null, h('span', { class: 'badge' }, MODES[st.mode])),
    h('div', { class: 'bonus-kpis' },
      h('div', null, h('div', { class: 'meta' }, '已認列（' + EVENTS[st.recognition_event] + '）'), h('div', { class: 'big' }, st.units + ' 台')),
      h('div', null, h('div', { class: 'meta' }, '目前獎金'), h('div', { class: 'big' }, ntd(st.amount))),
      h('div', null, h('div', { class: 'meta' }, '下一台增量'), h('div', { class: 'big profit' }, '+' + ntd(st.next_unit_increment))),
      h('div', null, h('div', { class: 'meta' }, '距下一級'), h('div', { class: 'big' }, st.units_to_next === null ? '—' : st.units_to_next + ' 台'))),
    ladder(st),
    st.below_min ? h('div', { class: 'notice warn' }, '未達最低台數') : null, st.capped ? h('div', { class: 'notice' }, '已達上限') : null,
    h('div', { class: 'scen' }, st.scenarios.map((s) => h('div', { class: 'scen-item' }, h('div', { class: 'meta' }, s.label + (s.extra_units ? '（再認列 ' + s.extra_units + ' 台）' : '（只算已認列）')), h('strong', null, ntd(s.amount)), s.increment ? h('small', { class: 'meta' }, '　+' + ntd(s.increment)) : null))),
    h('p', { class: 'meta' }, '情境以待認列案件推估，不是保證收入。待認列 ' + st.pending_units + ' 台。'),
    h('details', null, h('summary', null, '逐筆認列明細（' + st.orders.length + '）'), h('div', { class: 'list', style: 'margin-top:8px' }, st.orders.map((o) => h('a', { class: 'list-item entity-row', href: '#/order?id=' + encodeURIComponent(o.order_id) },
      h('div', { class: 'grow' }, h('div', { class: 'title' }, (o.customer || '—') + '　' + (o.variant || '')), h('div', { class: 'meta' }, o.display_no + '　' + o.reason)),
      h('span', { class: 'badge ' + (o.recognized ? 'ok' : (o.pending ? '' : 'bad')) }, o.recognized ? '認列' + (o.weight !== 1 ? ' ×' + o.weight : '') : (o.pending ? '待認列' : '不認列')))))),
    canClose && !st.is_test_data ? h('button', { class: 'btn', onclick: (e) => busy(e.currentTarget, async () => {
      try { const r = await api('bonus.confirm', { bonus_rule_version_id: st.rule_version_id, period: st.period }, newKey('bconf'));
        toast(r.unchanged ? '金額未變，不重複入帳' : (r.adjusted ? '已寫入調整 ' + ntd(r.entry_amount) : '已確認並入帳 ' + ntd(r.amount)), 'ok'); reload(); } catch (x) { toast(x.message, 'bad'); }
    }) }, h('span', { class: 'lbl' }, '月結確認並入帳（' + st.period + '）')) : null);
}

export function openRuleForm(rv, onSaved) {
  rv = rv || {};
  const st = { mode: rv.mode || 'FULL_RETRO', event: rv.recognition_event || 'REGISTERED', period: rv.period_type || 'MONTH', test: !!rv.is_test_data };
  const name = h('input', { id: 'br-name', maxlength: '80', value: rv.name || '', placeholder: '例如：2027 Q1 台數獎金' });
  const from = h('input', { id: 'br-from', type: 'date', value: rv.period_from || dateAfter(0).slice(0, 8) + '01' });
  const to = h('input', { id: 'br-to', type: 'date', value: rv.period_to || '' });
  const minU = h('input', { id: 'br-min', type: 'number', min: '0', step: '1', value: rv.min_units ?? '', placeholder: '可留空' });
  const cap = h('input', { id: 'br-cap', type: 'number', min: '0', step: '1000', value: rv.cap ?? '', placeholder: '不限可留空' });
  const group = h('input', { id: 'br-group', maxlength: '40', value: rv.bonus_group || '', placeholder: '只計入同獎金群組的版本，可留空' });
  const claw = h('textarea', { id: 'br-claw', maxlength: '300', placeholder: '例如：認列後取消，於次月扣回' }); claw.value = (rv.clawback && rv.clawback.note) || '';
  const rows = (rv.tiers && rv.tiers.length ? rv.tiers : [{ threshold: 1, upper_bound: null, amount: null }]).map((t) => Object.assign({}, t));
  const tierBox = h('div', { class: 'stack' });
  const preview = h('div', { class: 'meta' });
  const fixed = () => st.mode === 'TOP_TIER_FIXED' || st.mode === 'STEP_FIXED_SUM';
  let pt = null;
  const doPreview = () => { clearTimeout(pt); pt = setTimeout(async () => {
    try {
      const sim = await api('bonus.simulate', { rule: payload(), units: [1, 3, 5, 8, 10, 12, 15, 18, 20, 25] });
      mount(preview, h('div', { class: 'sim' }, sim.map((s) => h('div', { class: 'sim-item' }, h('span', { class: 'meta' }, s.units + ' 台'), h('strong', null, ntd(s.amount))))));
    } catch (e) { preview.textContent = e.message; }
  }, 300); };
  const drawTiers = () => mount(tierBox, rows.map((r, i) => {
    const th = h('input', { type: 'number', min: '0', step: '1', value: r.threshold ?? '', 'aria-label': '第 ' + (i + 1) + ' 級起始台數' });
    const ub = h('input', { type: 'number', min: '0', step: '1', value: r.upper_bound ?? '', placeholder: '以上', 'aria-label': '第 ' + (i + 1) + ' 級上限' });
    const am = h('input', { type: 'number', min: '0', step: '500', value: r.amount ?? '', 'aria-label': '第 ' + (i + 1) + ' 級金額' });
    th.addEventListener('input', () => { r.threshold = th.value === '' ? null : Number(th.value); doPreview(); });
    ub.addEventListener('input', () => { r.upper_bound = ub.value === '' ? null : Number(ub.value); doPreview(); });
    am.addEventListener('input', () => { r.amount = am.value === '' ? null : Number(am.value); doPreview(); });
    return h('div', { class: 'tier-row' }, th, h('span', { class: 'meta' }, '～'), ub, h('span', { class: 'meta' }, '台'), am, h('span', { class: 'meta' }, fixed() ? '元（固定）' : '元／台'),
      h('button', { type: 'button', class: 'btn ghost sm', onclick: () => { rows.splice(i, 1); drawTiers(); doPreview(); } }, '刪除'));
  }));
  drawTiers();
  const payload = () => ({ name: name.value.trim() || '未命名', period_type: st.period, period_from: from.value, period_to: to.value || null, mode: st.mode, recognition_event: st.event,
    bonus_group: group.value.trim() || null, min_units: minU.value === '' ? null : Number(minU.value), cap: cap.value === '' ? null : Number(cap.value),
    clawback: claw.value.trim() ? { note: claw.value.trim() } : null, is_test_data: st.test, tiers: rows.map((r) => ({ threshold: r.threshold, upper_bound: r.upper_bound, amount: r.amount, amount_type: fixed() ? 'FIXED' : 'PER_UNIT' })) });
  const choice = (opts, val, set, help) => { const w = h('div', { class: 'chips' }); Object.entries(opts).forEach(([k, l]) => { const b = h('button', { type: 'button', class: 'chip sm', 'aria-pressed': String(k === val), onclick: () => { w.querySelectorAll('.chip').forEach((c) => c.setAttribute('aria-pressed', String(c === b))); set(k); if (help) help.textContent = MODE_HELP[k]; drawTiers(); doPreview(); } }, l); w.appendChild(b); }); return w; };
  const modeHelp = h('div', { class: 'hint' }, MODE_HELP[st.mode]);
  const err = h('div', { class: 'err', role: 'alert' });
  const key = newKey('brule');
  const save = h('button', { class: 'btn primary', onclick: () => busy(save, async () => {
    err.textContent = '';
    const p = payload();
    if (rv.rule_id) { p.rule_id = rv.rule_id; p.expected_row_version = rv.row_version; }
    try { const r = await api('bonus.saveRule', p, key); const out = r && r.replayed ? r.data : r; toast(rv.rule_id && out.version > rv.version ? '已建立新版本 v' + out.version : '已儲存規則（草稿，啟用後才計算）', 'ok'); d.close(); onSaved(out); }
    catch (e) { err.textContent = e.message; }
  }) }, h('span', { class: 'lbl' }, '儲存'));
  const d = dialog({ title: rv.rule_id ? '編輯台數獎金規則' : '新增台數獎金規則', drawer: true, body: h('div', { class: 'stack' },
    rv.state && rv.state !== 'DRAFT' ? h('div', { class: 'notice' }, '這條規則已啟用或已入帳，儲存會建立新版本草稿；已確認的月份不受影響。') : null,
    st.test ? h('div', { class: 'notice warn' }, '測試資料：用於熟悉操作，不能月結入帳。') : null,
    h('div', { class: 'field' }, h('label', { for: 'br-name', class: 'req' }, '名稱'), name),
    h('div', { class: 'field' }, h('label', { class: 'req' }, '計算方式'), choice(MODES, st.mode, (k) => { st.mode = k; }, modeHelp), modeHelp),
    h('div', { class: 'field' }, h('label', { class: 'req' }, '以哪個事件認列'), choice(EVENTS, st.event, (k) => { st.event = k; }), h('div', { class: 'hint' }, '不會用簽約數無條件代替認列數')),
    h('div', { class: 'field' }, h('label', { class: 'req' }, '週期'), choice(PERIODS, st.period, (k) => { st.period = k; })),
    h('div', { class: 'grid cols-2' }, h('div', { class: 'field' }, h('label', { for: 'br-from', class: 'req' }, '規則生效日'), from), h('div', { class: 'field' }, h('label', { for: 'br-to' }, '截止日'), to)),
    h('div', { class: 'field' }, h('label', { class: 'req' }, '級距'), tierBox, h('button', { type: 'button', class: 'btn ghost', onclick: () => { const last = rows[rows.length - 1]; rows.push({ threshold: last && last.upper_bound !== null && last.upper_bound !== undefined ? last.upper_bound + 1 : null, upper_bound: null, amount: null }); drawTiers(); } }, icon('plus'), '新增級距')),
    h('div', { class: 'field' }, h('label', null, '試算預覽'), preview),
    h('details', { class: 'more-fields' }, h('summary', null, '最低台數、上限、獎金群組、追回'), h('div', { class: 'stack' },
      h('div', { class: 'grid cols-2' }, h('div', { class: 'field' }, h('label', { for: 'br-min' }, '最低台數'), minU), h('div', { class: 'field' }, h('label', { for: 'br-cap' }, '上限（元）'), cap)),
      h('div', { class: 'field' }, h('label', { for: 'br-group' }, '獎金群組'), group), h('div', { class: 'field' }, h('label', { for: 'br-claw' }, '取消追回說明'), claw))), err),
    actions: [h('button', { class: 'btn ghost', onclick: () => d.close() }, '取消'), save] });
  doPreview();
}

export async function render(el, ctx) {
  const reload = () => render(el, ctx);
  const canManage = ctx.can('rules', 'manage');
  const canClose = ctx.can('finance', 'close');
  const month = h('input', { type: 'month', value: ctx.query.get('period') || dateAfter(0).slice(0, 7), 'aria-label': '期間' });
  const statusBox = h('div'), rulesBox = h('div');
  async function loadStatus() {
    mount(statusBox, loading());
    let s;
    try { s = await api('bonus.status', { period: month.value }); } catch (e) { mount(statusBox, errorState(e, loadStatus)); return; }
    mount(statusBox, !s.configured ? h('div', { class: 'notice warn' }, '尚未設定公司實際的台數獎金規則。請依公司公告在下方新增；系統不會假設任何級距。') : null,
      s.rules.length ? s.rules.map((r) => statusCard(r, canClose, loadStatus)) : h('p', { class: 'meta' }, '這個期間沒有啟用中的規則'));
  }
  async function loadRules() {
    let rules;
    try { rules = await api('bonus.rules'); } catch (e) { mount(rulesBox, h('p', { class: 'meta' }, e.message)); return; }
    mount(rulesBox, rules.length ? h('div', { class: 'list' }, rules.map((r) => h('div', { class: 'list-item' },
      h('div', { class: 'grow' }, h('div', { class: 'title' }, r.name, h('small', { class: 'meta' }, '　v' + r.version), r.is_test_data ? h('span', { class: 'badge warn', style: 'margin-left:6px' }, '測試資料') : null),
        h('div', { class: 'meta' }, [MODES[r.mode], '以' + EVENTS[r.recognition_event] + '認列', '每' + PERIODS[r.period_type], r.tiers.length + ' 級', r.period_from + ' 起'].join('　')),
        r.confirmed_periods.length ? h('div', { class: 'meta' }, '已入帳：' + r.confirmed_periods.join('、')) : null),
      h('span', { class: 'badge ' + (r.state === 'ACTIVE' || r.state === 'LOCKED' ? 'ok' : '') }, { DRAFT: '草稿', ACTIVE: '啟用', LOCKED: '已入帳（鎖定）', RETIRED: '停用' }[r.state]),
      canManage ? h('div', { class: 'row' },
        h('button', { class: 'btn ghost sm', onclick: () => openRuleForm(r, reload) }, '編輯'),
        r.state === 'DRAFT' ? h('button', { class: 'btn sm', onclick: async () => { try { await api('bonus.setRuleState', { bonus_rule_version_id: r.bonus_rule_version_id, state: 'ACTIVE', expected_row_version: r.row_version }, newKey('bact')); toast('已啟用', 'ok'); reload(); } catch (e) { toast(e.message, 'bad'); } } }, '啟用') : null,
        r.state !== 'RETIRED' ? h('button', { class: 'btn ghost sm', onclick: async () => { try { await api('bonus.setRuleState', { bonus_rule_version_id: r.bonus_rule_version_id, state: 'RETIRED', expected_row_version: r.row_version }, newKey('bret')); toast('已停用', 'ok'); reload(); } catch (e) { toast(e.message, 'bad'); } } }, '停用') : null) : null)))
      : h('p', { class: 'meta' }, '尚無規則'));
  }
  month.addEventListener('change', loadStatus);
  mount(el, h('div', { class: 'page-head' }, h('h2', null, '台數獎金'), month), statusBox,
    h('section', null, h('div', { class: 'row' }, h('h3', { class: 'spacer' }, '規則'),
      canManage ? h('button', { class: 'btn ghost', onclick: () => openRuleForm({ name: '規格示例（測試資料）', mode: 'FULL_RETRO', recognition_event: 'REGISTERED', period_type: 'MONTH', is_test_data: true, tiers: SPEC_EXAMPLE }, reload) }, '載入規格示例（測試）') : null,
      canManage ? h('button', { class: 'btn primary', onclick: () => openRuleForm(null, reload) }, icon('plus'), '新增規則') : null), rulesBox));
  loadStatus(); loadRules();
}

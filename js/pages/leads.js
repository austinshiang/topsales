/**
 * 商機看板（§08 進階）：自動評分排序、分數怎麼來的、月底候選。
 * 分數只是排序與提醒的參考，不是成交機率；各項加減分可在「客戶與商機規則」調整。
 */
import { h, mount, loading, errorState, empty, toast, newKey, busy, dialog, icon } from '../ui.js';
import { api } from '../api.js';
import { ntd, formDialog, monthPicker, todayStr, stateBadge } from '../finance-ui.js';
import { openForm } from '../forms.js';

export const title = '商機與月底候選';
export const perm = ['customers', 'read'];

const leadRowOf = (id) => api('entity.get', { type: 'leads', id });
const tone = (s) => (s === null || s === undefined ? '' : s >= 70 ? 'ok' : s >= 40 ? 'warn' : '');

function scoreMeter(score, source) {
  const v = score === null || score === undefined ? null : score;
  return h('div', { class: 'score-meter', role: 'img', 'aria-label': v === null ? '尚未評分' : '分數 ' + v + (source === 'MANUAL' ? '（手動）' : '') },
    h('div', { class: 'score-bar' }, h('i', { style: 'width:' + (v || 0) + '%', class: tone(v) })),
    h('span', { class: 'score-num' }, v === null ? '—' : String(v)), source === 'MANUAL' ? h('span', { class: 'badge' }, '手動') : null);
}

async function explain(lead, ctx, reload) {
  let r;
  try { r = await api('leads.explain', { lead_id: lead.lead_id }); } catch (e) { toast(e.message, 'bad'); return; }
  const c = r.computed, manual = r.stored.source === 'MANUAL';
  const rows = c.items.map((i) => h('div', { class: 'list-item' }, h('div', { class: 'grow' }, h('div', { class: 'title' }, i.label), i.note ? h('div', { class: 'meta' }, i.note) : null),
    h('strong', { class: i.points < 0 ? 'neg' : 'pos' }, (i.points > 0 ? '+' : '') + i.points)));
  const body = h('div', { class: 'stack' },
    h('p', null, [lead.customer, lead.variant].filter(Boolean).join('　') + '　' + lead.stage_label),
    h('div', { class: 'row' }, h('div', { class: 'big' }, String(c.total)), h('div', { class: 'meta' }, manual ? `目前是你手動設定的分數 ${r.stored.score}；規則算出來是 ${c.total}。` : '規則自動計算' + (c.clamped ? `（合計 ${c.raw}，限制在 0–100）` : ''))),
    rows.length ? h('div', { class: 'list' }, rows) : empty('沒有任何加減分項目；請確認「客戶與商機規則」。'),
    h('p', { class: 'meta' }, r.basis));
  const actions = [h('button', { class: 'btn ghost', onclick: () => d.close() }, '關閉')];
  if (ctx.can('customers', 'write')) {
    actions.unshift(h('button', { class: 'btn', onclick: () => { d.close(); manualScore(lead, r, reload); } }, manual ? '修改手動分數' : '手動設定分數'));
    if (manual) actions.unshift(h('button', { class: 'btn', onclick: async (e) => { await busy(e.currentTarget, async () => {
      try {
        const row = await leadRowOf(lead.lead_id);
        await api('entity.update', { type: 'leads', id: lead.lead_id, data: { score: null }, expected_row_version: row.row_version }, newKey('score-auto'));
        await api('leads.rescoreAll', {}, newKey('rescore'));
        toast('已改回自動評分', 'ok'); d.close(); reload();
      } catch (x) { toast(x.message, 'bad'); }
    }); } }, '改回自動'));
  }
  const d = dialog({ title: '分數怎麼來的', body, actions });
}

function manualScore(lead, r, reload) {
  formDialog({ title: '手動設定分數', lead: '手動分數會標記為「手動」，自動重算不會覆蓋它。', submitText: '儲存',
    fields: [{ name: 'score', label: '分數（0–100）', type: 'number', min: 0, required: true, value: r.stored.score ?? r.computed.total }],
    onSubmit: async (v, key) => {
      if (v.score < 0 || v.score > 100) throw new Error('分數須介於 0 到 100');
      const row = await leadRowOf(lead.lead_id);
      await api('entity.update', { type: 'leads', id: lead.lead_id, data: { score: v.score }, expected_row_version: row.row_version }, key); toast('已儲存', 'ok'); reload();
    } });
}

function leadRow(l, ctx, reload) {
  const late = l.followup_date && l.followup_date < todayStr();
  return h('div', { class: 'card lead-card' },
    h('div', { class: 'row' }, h('div', { class: 'grow' }, h('a', { class: 'title', href: '#/customer360?id=' + encodeURIComponent(l.customer_id) }, l.customer || '客戶'), h('div', { class: 'meta' }, [l.variant, l.stage_label].filter(Boolean).join('　'))),
      stateBadge(l.stage_label)),
    scoreMeter(l.score, l.score_source),
    h('div', { class: 'meta' }, [l.estimated_amount ? '預估 ' + ntd(l.estimated_amount) : null, l.estimated_close ? '預計成交 ' + l.estimated_close : null, l.followup_date ? (late ? '追蹤逾期 ' : '下次追蹤 ') + l.followup_date : null,
      l.blocker ? '卡關：' + l.blocker : null].filter(Boolean).join('　')),
    h('div', { class: 'row', style: 'margin-top:8px' }, h('button', { class: 'btn sm', onclick: () => explain(l, ctx, reload) }, '分數怎麼來的'),
      ctx.can('customers', 'write') ? h('button', { class: 'btn sm ghost', onclick: async () => { try { openForm('leads', { row: await leadRowOf(l.lead_id), onSaved: reload }); } catch (x) { toast(x.message, 'bad'); } } }, '編輯') : null));
}

async function boardTab(box, ctx, state) {
  mount(box, loading());
  let b;
  try { b = await api('leads.board', state.stage ? { stage: state.stage } : {}); } catch (e) { mount(box, errorState(e, () => boardTab(box, ctx, state))); return; }
  const reload = () => boardTab(box, ctx, state);
  const chips = h('div', { class: 'chips', role: 'group', 'aria-label': '階段' }, [h('button', { class: 'chip', 'aria-pressed': String(!state.stage), onclick: () => { state.stage = null; reload(); } }, '全部')]
    .concat(b.stages.map((s) => h('button', { class: 'chip', 'aria-pressed': String(state.stage === s.stage), onclick: () => { state.stage = s.stage; reload(); } }, s.label + ' ' + s.count))));
  const actions = ctx.can('customers', 'write') ? h('div', { class: 'row' }, h('button', { class: 'btn', onclick: (e) => busy(e.currentTarget, async () => {
    try { const r = await api('leads.rescoreAll', {}, newKey('rescore')); toast(`已重算 ${r.total} 筆，變動 ${r.changed} 筆${r.manual_kept ? '，手動分數 ' + r.manual_kept + ' 筆維持不變' : ''}`, 'ok'); reload(); } catch (x) { toast(x.message, 'bad'); }
  }) }, '重新計算全部分數'), h('a', { class: 'btn ghost', href: '#/settings-crm' }, '調整評分規則')) : null;
  mount(box, chips, actions, b.items.length ? h('div', { class: 'grid cols-1 cols-2-md', style: 'margin-top:12px' }, b.items.map((l) => leadRow(l, ctx, reload))) : empty('沒有進行中的商機。在客戶頁建立商機後，會依規則自動評分。'));
}

function groupSection(label, hint, items) {
  return h('section', { style: 'margin-top:18px' }, h('h3', null, label + '（' + items.length + '）'), h('p', { class: 'meta' }, hint),
    items.length ? h('div', { class: 'list' }, items.map((l) => h('a', { class: 'list-item entity-row', href: '#/customer360?id=' + encodeURIComponent(l.customer_id), style: 'text-decoration:none;color:inherit' },
      h('div', { class: 'grow' }, h('div', { class: 'title' }, (l.customer || '') + (l.variant ? '　' + l.variant : '')), h('div', { class: 'meta' }, l.reason + (l.overdue_followup ? '　追蹤已逾期' : ''))),
      l.estimated_amount ? h('span', { class: 'meta' }, ntd(l.estimated_amount)) : null, scoreMeter(l.score, l.score_source)))) : empty('沒有'));
}

async function monthTab(box, ctx, state) {
  mount(box, loading());
  let r;
  try { r = await api('leads.monthEnd', { period: state.period }); } catch (e) { mount(box, errorState(e, () => monthTab(box, ctx, state))); return; }
  const pm = monthPicker(state.period, (v) => { state.period = v; monthTab(box, ctx, state); });
  mount(box, pm.el,
    h('dl', { class: 'facts' }, h('dt', null, '預計成交'), h('dd', null, r.summary.close + ' 筆'), h('dt', null, '預計認列'), h('dd', null, r.summary.recognize + ' 筆'),
      h('dt', null, '高分未填日期'), h('dd', null, r.summary.high_score + ' 筆' + (r.min_score !== null ? '（≥ ' + r.min_score + ' 分）' : '')), h('dt', null, '未交車訂單'), h('dd', null, r.summary.pending_orders + ' 張'),
      h('dt', null, '預估金額合計'), h('dd', null, ntd(r.summary.estimated_amount))),
    groupSection('預計本月成交', '你在商機上填了預計成交日的案件。', r.close),
    groupSection('預計本月認列', '你填了預計認列日的案件。', r.recognize),
    groupSection('高分但沒填日期', '分數達門檻、階段已到試乘以後，但尚未填預計日期；補上日期後會移到上面。', r.high_score),
    r.pending_orders.length ? h('section', { style: 'margin-top:18px' }, h('h3', null, '本月預計認列的訂單（' + r.pending_orders.length + '）'), h('div', { class: 'list' }, r.pending_orders.map((o) => h('a', { class: 'list-item entity-row', href: '#/order?id=' + encodeURIComponent(o.order_id), style: 'text-decoration:none;color:inherit' },
      h('div', { class: 'grow' }, h('div', { class: 'title' }, (o.display_no || '') + '　' + (o.customer || '')), h('div', { class: 'meta' }, [o.variant, o.expected_arrival ? '預計到車 ' + o.expected_arrival : null].filter(Boolean).join('　')))))) ) : null,
    h('p', { class: 'meta', style: 'margin-top:14px' }, r.basis));
}

export async function render(el, ctx) {
  const state = { tab: ctx.query.get('tab') === 'month' ? 'month' : 'board', stage: null, period: todayStr().slice(0, 7) };
  const box = h('div');
  const tabs = h('div', { class: 'tabs', role: 'tablist' });
  function draw() {
    mount(tabs, [['board', '商機看板'], ['month', '月底候選']].map(([k, l]) => h('button', { role: 'tab', class: 'tab', 'aria-selected': String(state.tab === k), onclick: () => { state.tab = k; draw(); } }, l)));
    (state.tab === 'month' ? monthTab : boardTab)(box, ctx, state);
  }
  mount(el, h('div', { class: 'page-head' }, h('h2', null, '商機'), ctx.can('customers', 'write') ? h('button', { class: 'btn primary', onclick: () => openForm('leads', { onSaved: draw }) }, icon('plus'), '新增商機') : null),
    h('p', { class: 'meta' }, '分數只是幫你排優先順序的參考，不是成交機率；每一分都可以展開看原因。'), tabs, box);
  draw();
}

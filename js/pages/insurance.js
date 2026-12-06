/**
 * 保險續約中心（§16）：到期分級看板、續保流程（保留歷年保單）、流失原因、續保率與佣金。
 * 收益金額由你輸入（系統不假設任何費率）；入帳為「預估」，之後在「與公司對帳」用保險公司明細核對。
 */
import { h, mount, loading, errorState, empty, toast, newKey, busy, icon, dialog } from '../ui.js';
import { api } from '../api.js';
import { ntd, formDialog, todayStr, stateBadge } from '../finance-ui.js';
import { openForm } from '../forms.js';

export const title = '保險續約';
export const perm = ['customers', 'read'];

const STATE_KIND = { ACTIVE: '', RENEWING: 'info', RENEWED: 'ok', LAPSED: 'bad', LOST: 'bad' };
const LOST_REASONS = ['價格太高', '轉投其他業務', '客戶自行處理', '已賣車', '聯絡不上', '其他'];

function policyCard(p, ctx, reload) {
  const left = p.days_left;
  const tone = p.expired ? 'bad' : left !== null && left <= 7 ? 'bad' : left !== null && left <= 30 ? 'warn' : '';
  const canWrite = ctx.can('customers', 'write');
  return h('div', { class: 'card pol-card' },
    h('div', { class: 'row' },
      h('div', { class: 'grow' }, h('a', { class: 'title', href: '#/view?type=insurance&id=' + encodeURIComponent(p.insurance_id) }, p.vehicle || '未指定車輛'), h('div', { class: 'meta' }, [p.customer, p.insurer].filter(Boolean).join('｜'))),
      stateBadge(p.state_label, STATE_KIND[p.renewal_state || 'ACTIVE'])),
    h('div', { class: 'row', style: 'margin:8px 0' }, h('span', { class: 'badge ' + tone }, p.expired ? '已過期 ' + Math.abs(left) + ' 天' : left === null ? '未填到期日' : left === 0 ? '今天到期' : left + ' 天後到期'),
      p.end_date ? h('span', { class: 'meta' }, p.end_date.replace(/-/g, '/')) : null, p.premium !== undefined && p.premium !== null ? h('span', { class: 'meta' }, '保費 ' + ntd(p.premium)) : null),
    p.quote_premium ? h('div', { class: 'meta' }, '續保報價：' + ntd(p.quote_premium) + (p.quote_insurer ? '（' + p.quote_insurer + '）' : '')) : null,
    canWrite ? h('div', { class: 'row', style: 'margin-top:10px' },
      p.renewal_state !== 'RENEWING' ? h('button', { class: 'btn sm', onclick: () => startRenewal(p, reload) }, '開始續保') : null,
      h('button', { class: 'btn sm primary', onclick: () => renew(p, ctx, reload) }, '續約完成'),
      h('button', { class: 'btn sm ghost', onclick: () => closeOut(p, ctx, reload) }, '未續保'),
      h('a', { class: 'btn sm ghost', href: '#/insurance?vehicle=' + encodeURIComponent(p.vehicle_id) }, '歷年保單')) : null);
}

function startRenewal(p, reload) {
  formDialog({ title: '開始續保', lead: p.vehicle + '：記下這次的續保報價，之後比較。', submitText: '記錄',
    fields: [{ name: 'quote_insurer', label: '報價保險公司', type: 'text', value: p.quote_insurer || p.insurer || '' }, { name: 'quote_premium', label: '報價保費（元）', type: 'number', min: 0, value: p.quote_premium ?? null },
      { name: 'note', label: '備註', type: 'textarea', value: p.renewal_note || '' }],
    onSubmit: async (v, key) => { await api('insurance.startRenewal', { insurance_id: p.insurance_id, quote_insurer: v.quote_insurer || undefined, quote_premium: v.quote_premium ?? undefined, note: v.note || undefined, expected_row_version: p.row_version }, key); toast('已標為續保中', 'ok'); reload(); } });
}

function renew(p, ctx, reload) {
  const internal = ctx.can('internal_pricing', 'read');
  const start = p.end_date || todayStr();
  formDialog({ title: '續約完成', lead: '會建立新保單並連結舊保單；舊保單保留並標為「已續保」。', submitText: '建立新保單',
    fields: [{ name: 'policy_no', label: '新保單號碼', type: 'text' }, { name: 'insurer', label: '保險公司', type: 'text', value: p.quote_insurer || p.insurer || '' },
      { name: 'premium', label: '新保費（元）', type: 'number', min: 0, required: true, value: p.quote_premium ?? null },
      { name: 'start_date', label: '起日', type: 'date', value: start }, { name: 'end_date', label: '迄日（預設一年）', type: 'date', hint: '留空＝起日後一年' }]
      .concat(internal ? [{ name: 'revenue', label: '預估收益（元，內部）', type: 'number', min: 0, hint: '依你與保險公司的約定自行輸入；入帳為「預估」，對帳後確認。' }] : []),
    onSubmit: async (v, key) => {
      const body = { insurance_id: p.insurance_id, premium: v.premium };
      ['policy_no', 'insurer', 'start_date', 'end_date'].forEach((k) => { if (v[k]) body[k] = v[k]; });
      if (v.revenue !== null && v.revenue !== undefined) body.revenue = v.revenue;
      await api('insurance.renew', body, key); toast('已建立新保單', 'ok'); reload();
    } });
}

function closeOut(p, ctx, reload) {
  formDialog({ title: '未續保', lead: '填寫原因，月底可以看到流失分析。', submitText: '確認',
    fields: [{ name: 'outcome', label: '結果', type: 'chips', value: 'LOST', options: [['LOST', '客戶不續（流失）'], ['LAPSED', '脫保（尚未處理）']] },
      { name: 'preset', label: '原因（快選）', type: 'chips', options: LOST_REASONS.map((x) => [x, x]), showIf: (v) => v.outcome === 'LOST' },
      { name: 'reason', label: '補充說明', type: 'text', hint: '快選後可再補充；選「其他」請在此說明。' },
      p.revenue_posted ? { name: 'reverse_revenue', label: '沖銷已入帳的預估收益', type: 'check', checkLabel: '沖銷這份保單已入帳的預估收益（會留下沖銷分錄）', value: true } : null].filter(Boolean),
    onSubmit: async (v, key) => {
      const reason = [v.preset, v.reason].filter(Boolean).join('：');
      await api('insurance.close', { insurance_id: p.insurance_id, outcome: v.outcome, reason: reason || undefined, reverse_revenue: !!v.reverse_revenue, expected_row_version: p.row_version }, key); toast('已記錄', 'ok'); reload();
    } });
}

async function history(el, ctx, vehicleId) {
  mount(el, loading());
  let r;
  try { r = await api('insurance.history', { vehicle_id: vehicleId }); } catch (e) { mount(el, errorState(e, () => history(el, ctx, vehicleId))); return; }
  mount(el, h('a', { class: 'back', href: '#/insurance' }, '← 保險續約'), h('div', { class: 'page-head' }, h('h2', null, (r.vehicle || '車輛') + ' 歷年保單')),
    h('dl', { class: 'facts' }, h('dt', null, '保單數'), h('dd', null, r.count + ' 份'), h('dt', null, '保費合計'), h('dd', null, ntd(r.premium_total))),
    r.policies.length ? h('div', { class: 'list' }, r.policies.map((p) => h('a', { class: 'list-item entity-row', href: '#/view?type=insurance&id=' + encodeURIComponent(p.insurance_id), style: 'text-decoration:none;color:inherit' },
      h('div', { class: 'grow' }, h('div', { class: 'title' }, [p.insurer, p.policy_no].filter(Boolean).join('　') || '保單'), h('div', { class: 'meta' }, (p.start_date || '?') + ' ～ ' + (p.end_date || '?') + '　保費 ' + ntd(p.premium))),
      stateBadge(p.state_label, STATE_KIND[p.renewal_state || 'ACTIVE'])))) : empty('這台車還沒有保單'));
}

export async function render(el, ctx) {
  const veh = ctx.query.get('vehicle');
  if (veh) return history(el, ctx, veh);
  const box = h('div');
  const reload = () => load();
  async function load() {
    mount(box, loading());
    let b;
    try { b = await api('insurance.board', {}); } catch (e) { mount(box, errorState(e, load)); return; }
    const total = b.buckets.reduce((s, x) => s + x.items.length, 0);
    const st = b.stats;
    mount(box,
      h('div', { class: 'grid cols-1 cols-2-md' },
        h('div', { class: 'card' }, h('h3', null, '續保率'), h('div', { class: 'big' }, st.renewal_rate === null ? '—' : st.renewal_rate + '%'),
          h('div', { class: 'meta' }, `${st.from.replace(/-/g, '/')} ～ ${st.to.replace(/-/g, '/')}：已到期／已定案 ${st.ended}，續保 ${st.renewed}，未續 ${st.lost}，脫保 ${st.lapsed}，未處理 ${st.unresolved}`)),
        h('div', { class: 'card' }, h('h3', null, '保費'), h('div', { class: 'big' }, ntd(st.premium_total)), h('div', { class: 'meta' }, `期間新保單 ${st.policies} 份` + (st.premium_avg ? '，平均 ' + ntd(st.premium_avg) : '') +
          (st.revenue ? `｜預估收益 ${ntd(st.revenue.expected)}　已確認 ${ntd(st.revenue.confirmed)}` : '')))),
      st.lost_reasons.length ? h('section', { style: 'margin-top:16px' }, h('h3', null, '流失原因'), h('div', { class: 'chips' }, st.lost_reasons.map((r) => h('span', { class: 'badge' }, r.reason + '　' + r.count)))) : null,
      total ? b.buckets.filter((x) => x.items.length).map((x) => h('section', { style: 'margin-top:20px' }, h('h3', null, x.label + '（' + x.items.length + '）'),
        h('div', { class: 'grid cols-1 cols-2-md' }, x.items.map((p) => policyCard(p, ctx, reload))))) : empty('目前沒有需要追蹤的保單。可以在客戶或車輛頁新增保單，或用上方按鈕新增。'),
      h('p', { class: 'meta', style: 'margin-top:16px' }, '口徑：' + b.basis + '　提醒天數：' + b.reminder_days.join('／') + ' 天（可在「客戶與商機規則」調整）。'));
  }
  mount(el, h('div', { class: 'page-head' }, h('h2', null, '保險續約'),
    ctx.can('customers', 'write') ? h('button', { class: 'btn primary', onclick: () => openForm('insurance', { onSaved: reload }) }, icon('plus'), '新增保單') : null),
  h('p', { class: 'meta' }, '到期前依天數分級提醒；續約會保留舊保單、建立新保單。佣金金額由你輸入，系統不假設費率；入帳為預估，需在「與公司對帳」確認。'), box);
  load();
}

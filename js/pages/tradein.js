/**
 * 舊車估價與多家比價（§27 進階）：蒐集車商／平台的估價，用「淨額 = 報價 − 費用」比較，選定後完成。
 * 不自動入帳：舊車款項是否經你的手、有沒有仲介收益因人而異，請用手動費用／收入另行記錄，避免重複計算。
 */
import { h, mount, loading, errorState, empty, toast, newKey, busy, icon, confirmDanger } from '../ui.js';
import { api } from '../api.js';
import { ntd, formDialog, stateBadge, todayStr } from '../finance-ui.js';
import { wan } from '../forms.js';

export const title = (q) => (q && q.get && q.get('id') ? '舊車估價' : '舊車估價');
export const perm = ['customers', 'read'];

const STATE_KIND = { OPEN: '', QUOTED: 'info', SELECTED: 'warn', COMPLETED: 'ok', CANCELLED: 'bad' };
const BUYERS = [['DEALER', '車商'], ['PLATFORM', '平台'], ['COMPANY', '公司'], ['OTHER', '其他']];

function tradeFields(t) {
  t = t || {};
  return [{ name: 'brand', label: '廠牌', type: 'text', value: t.brand || '' }, { name: 'model_name', label: '車型', type: 'text', required: true, value: t.model_name || '' },
    { name: 'model_year', label: '年式', type: 'number', min: 1980, value: t.model_year ?? null }, { name: 'plate', label: '車牌', type: 'text', value: t.plate || '' },
    { name: 'mileage', label: '里程（公里）', type: 'number', min: 0, value: t.mileage ?? null }, { name: 'color', label: '顏色', type: 'text', value: t.color || '' },
    { name: 'condition', label: '車況', type: 'chips', value: t.condition || null, options: [['優', '優'], ['良', '良'], ['普通', '普通'], ['待修', '待修']] }, { name: 'note', label: '備註', type: 'textarea', value: t.note || '' }];
}
const clean = (v) => { const o = {}; Object.keys(v).forEach((k) => { if (v[k] !== null && v[k] !== '') o[k] = v[k]; }); return o; };

function createForm(prefill, onDone) {
  formDialog({ title: '新增舊車', submitText: '建立',
    fields: [prefill && prefill.customer_id ? null : { name: 'customer_id', label: '客戶', type: 'fk', ref: 'customers', required: true }].filter(Boolean).concat(tradeFields()),
    onSubmit: async (v, key) => { const body = clean(v); if (prefill && prefill.customer_id) body.customer_id = prefill.customer_id; const r = await api('tradein.create', body, key); toast('已建立', 'ok'); onDone(r); } });
}

function quoteForm(d, q, reload) {
  formDialog({ title: q ? '修改估價' : '新增估價', lead: '費用填「過戶、整備、仲介等會從報價扣掉的金額」；系統用「報價 − 費用」算淨額。', submitText: '儲存',
    fields: [{ name: 'buyer', label: '估價單位', type: 'text', required: true, value: q ? q.buyer : '' }, { name: 'buyer_type', label: '類型', type: 'chips', value: q ? q.buyer_type : null, options: BUYERS },
      { name: 'amount', label: '報價（元）', type: 'number', min: 0, required: true, value: q ? q.amount : null }, { name: 'fees', label: '費用（元）', type: 'number', min: 0, value: q ? q.fees : 0 },
      { name: 'quoted_on', label: '估價日', type: 'date', value: q ? q.quoted_on : todayStr() }, { name: 'valid_until', label: '報價有效至', type: 'date', value: q ? q.valid_until : null },
      { name: 'conditions', label: '條件', type: 'text', value: q ? q.conditions || '' : '', hint: '例如：需實車鑑價、須在 3 天內成交。' }],
    onSubmit: async (v, key) => {
      const body = Object.assign({ tradein_id: d.tradein.tradein_id }, clean(v)); body.fees = v.fees || 0;
      if (q) { body.tradein_quote_id = q.tradein_quote_id; body.expected_row_version = q.row_version; }
      await api('tradein.quoteSave', body, key); toast('已儲存', 'ok'); reload();
    } });
}

function quoteCard(q, d, ctx, reload, max) {
  const canWrite = ctx.can('customers', 'write'), t = d.tradein, locked = ['COMPLETED', 'CANCELLED'].includes(t.state);
  const pct = max > 0 ? Math.max(2, Math.round((Math.max(q.net, 0) / max) * 100)) : 2;
  return h('div', { class: 'card quote-card' + (q.selected ? ' picked' : '') },
    h('div', { class: 'row' }, h('div', { class: 'grow' }, h('div', { class: 'title' }, q.buyer), h('div', { class: 'meta' }, [q.buyer_type_label, q.quoted_on ? '估價 ' + q.quoted_on : null].filter(Boolean).join('　'))),
      q.selected ? h('span', { class: 'badge ok' }, '已選定') : q.is_best ? h('span', { class: 'badge info' }, '淨額最高') : null, q.expired ? h('span', { class: 'badge bad' }, '報價已過期') : null),
    h('div', { class: 'bar-track', role: 'img', 'aria-label': '淨額 ' + q.net }, h('i', { class: q.is_best ? 'best' : '', style: 'width:' + pct + '%' })),
    h('div', { class: 'row' }, h('strong', { class: 'big-sm' }, ntd(q.net)), h('span', { class: 'meta' }, '報價 ' + ntd(q.amount) + ' − 費用 ' + ntd(q.fees) + (q.gap_to_best ? '　比最高少 ' + ntd(q.gap_to_best) : ''))),
    q.valid_until ? h('div', { class: 'meta' }, '有效至 ' + q.valid_until) : null, q.conditions ? h('div', { class: 'meta' }, '條件：' + q.conditions) : null,
    canWrite && !locked ? h('div', { class: 'row', style: 'margin-top:8px' },
      !q.selected && d.can_select ? h('button', { class: 'btn sm primary', onclick: () => select(q, d, reload) }, '選這家') : null,
      h('button', { class: 'btn sm ghost', onclick: () => quoteForm(d, q, reload) }, '修改'),
      h('button', { class: 'btn sm ghost', onclick: async (e) => { await busy(e.currentTarget, async () => { try { await api('tradein.quoteRemove', { tradein_id: t.tradein_id, tradein_quote_id: q.tradein_quote_id }, newKey('tq-rm')); reload(); } catch (x) { toast(x.message, 'bad'); } }); } }, '刪除')) : null);
}

function select(q, d, reload) {
  const best = d.compare.quotes.find((x) => x.is_best);
  const notBest = best && best.tradein_quote_id !== q.tradein_quote_id;
  formDialog({ title: '選定：' + q.buyer, lead: `淨額 ${ntd(q.net)}。` + (notBest ? `目前淨額最高是「${best.buyer}」${ntd(best.net)}。` : ''), submitText: '選定',
    fields: [notBest ? { name: 'reason', label: '為什麼不選淨額最高的？', type: 'text', required: true, hint: '例如：客戶偏好、付款較快、過戶較省事。會留作紀錄。' } : null,
      q.expired ? { name: 'confirm_expired', label: '報價已過期', type: 'check', checkLabel: '我確認這家的報價仍然有效', required: true } : null].filter(Boolean),
    onSubmit: async (v, key) => {
      if (q.expired && !v.confirm_expired) throw new Error('報價已過期，請確認對方仍願意以此價格收購');
      await api('tradein.select', { tradein_id: d.tradein.tradein_id, tradein_quote_id: q.tradein_quote_id, reason: v.reason || undefined, confirm_expired: !!v.confirm_expired, expected_row_version: d.tradein.row_version }, key); toast('已選定', 'ok'); reload();
    } });
}

function completeForm(d, reload) {
  const sel = d.compare.quotes.find((x) => x.selected);
  formDialog({ title: '完成舊車交易', lead: '填入最後實際成交的淨額（已扣掉費用）。系統不會自動入帳，請依實際情況另行記錄收支。', submitText: '完成',
    fields: [{ name: 'final_amount', label: '實際成交淨額（元）', type: 'number', min: 0, required: true, value: sel ? sel.net : null }, { name: 'completed_on', label: '完成日', type: 'date', value: todayStr() },
      { name: 'reason', label: '與選定估價不同的原因', type: 'text', hint: '實際金額和選定的估價淨額不同時必填。', showIf: (v) => !sel || v.final_amount !== sel.net }],
    onSubmit: async (v, key) => { await api('tradein.complete', { tradein_id: d.tradein.tradein_id, final_amount: v.final_amount, completed_on: v.completed_on || undefined, reason: v.reason || undefined, expected_row_version: d.tradein.row_version }, key); toast('已完成', 'ok'); reload(); } });
}

async function detail(el, ctx, id) {
  const reload = () => detail(el, ctx, id);
  mount(el, loading());
  let d;
  try { d = await api('tradein.get', { tradein_id: id }); } catch (e) { mount(el, errorState(e, reload)); return; }
  const t = d.tradein, canWrite = ctx.can('customers', 'write'), locked = ['COMPLETED', 'CANCELLED'].includes(t.state);
  const max = Math.max.apply(null, d.compare.quotes.map((q) => q.net).concat(0));
  const act = (fn) => (e) => busy(e.currentTarget, async () => { try { await fn(); } catch (x) { toast(x.message, 'bad'); } });
  mount(el, h('a', { class: 'back', href: '#/tradein' + (t.customer_id ? '?customer=' + encodeURIComponent(t.customer_id) : '') }, '← 舊車估價'),
    h('header', { class: 'entity-hero' }, h('div', { class: 'row' }, h('h2', { class: 'spacer' }, t.vehicle_label || '舊車'), stateBadge(t.state_label, STATE_KIND[t.state])),
      h('p', { class: 'meta' }, [t.customer, t.mileage !== undefined && t.mileage !== null ? Number(t.mileage).toLocaleString('zh-TW') + ' 公里' : null, t.color, t.condition ? '車況 ' + t.condition : null].filter(Boolean).join('　')),
      t.note ? h('p', null, t.note) : null,
      t.final_amount !== undefined && t.final_amount !== null ? h('div', { class: 'notice' }, '實際成交淨額 ' + ntd(t.final_amount) + '（' + wan(t.final_amount) + '）' + (t.completed_on ? '　' + t.completed_on : '')) : null,
      canWrite ? h('div', { class: 'row' },
        !locked ? h('button', { class: 'btn primary', onclick: () => quoteForm(d, null, reload) }, icon('plus'), '新增估價') : null,
        d.can_complete ? h('button', { class: 'btn', onclick: () => completeForm(d, reload) }, '完成交易') : null,
        t.state === 'SELECTED' ? h('button', { class: 'btn ghost', onclick: act(async () => { await api('tradein.reopen', { tradein_id: id, reason: '重新比價' }, newKey('ti-reopen')); reload(); }) }, '改選別家') : null,
        !locked ? h('button', { class: 'btn ghost', onclick: act(async () => { const c = await confirmDanger({ title: '取消舊車估價', impact: '估價資料會保留，狀態改為已取消。', confirmText: '取消估價', requireReason: true }); if (!c.ok) return;
          await api('tradein.cancel', { tradein_id: id, reason: c.reason, expected_row_version: t.row_version }, newKey('ti-cancel')); reload(); }) }, '取消') : null) : null),
    h('section', { style: 'margin-top:16px' }, h('h3', null, '各家估價（' + d.compare.quotes.length + '）'),
      d.compare.quotes.length ? [h('div', { class: 'grid cols-1 cols-2-md' }, d.compare.quotes.map((q) => quoteCard(q, d, ctx, reload, max))),
        d.compare.expired_count ? h('p', { class: 'meta' }, d.compare.expired_count + ' 家報價已過期，不列入「淨額最高」。') : null] : empty('還沒有估價。多問幾家車商或平台，這裡會幫你排出淨額高低。')));
}

async function list(el, ctx) {
  const customer = ctx.query.get('customer');
  const box = h('div');
  async function load() {
    mount(box, loading());
    let rows;
    try { rows = await api('tradein.list', customer ? { customer_id: customer } : {}); } catch (e) { mount(box, errorState(e, load)); return; }
    mount(box, rows.length ? h('div', { class: 'list' }, rows.map((t) => h('a', { class: 'list-item entity-row', href: '#/tradein?id=' + encodeURIComponent(t.tradein_id), style: 'text-decoration:none;color:inherit' },
      h('div', { class: 'grow' }, h('div', { class: 'title' }, t.vehicle_label || '舊車'), h('div', { class: 'meta' }, [t.customer, t.quote_count + ' 家估價', t.best_net !== null ? '最高淨額 ' + ntd(t.best_net) : null].filter(Boolean).join('　'))),
      stateBadge(t.state_label, STATE_KIND[t.state])))) : empty('還沒有舊車估價。客戶要換車時，先在這裡記下舊車，再蒐集估價。'));
  }
  mount(el, customer ? h('a', { class: 'back', href: '#/customer360?id=' + encodeURIComponent(customer) }, '← 客戶 360') : null,
    h('div', { class: 'page-head' }, h('h2', null, '舊車估價'), ctx.can('customers', 'write') ? h('button', { class: 'btn primary', onclick: () => createForm(customer ? { customer_id: customer } : null, (r) => { location.hash = '#/tradein?id=' + encodeURIComponent((r.tradein || r).tradein_id); }) }, icon('plus'), '新增舊車') : null), box);
  load();
}

export async function render(el, ctx) {
  const id = ctx.query.get('id');
  return id ? detail(el, ctx, id) : list(el, ctx);
}

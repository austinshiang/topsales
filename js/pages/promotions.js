/**
 * 優惠活動（§06）：清單依狀態排序（進行中→排程→草稿→暫停→結束），抽屜式編輯，版本保留。
 * 每項活動都必須標示：資金來源、是否已含在結算價、對客或對業務 —— 防止重複計算。
 */
import { h, mount, loading, errorState, toast, dialog, newKey, busy, icon, confirmDanger } from '../ui.js';
import { api } from '../api.js';
import { catalogList } from '../car-visual.js';
import { dateAfter, wan } from '../forms.js';

export const title = '優惠活動';
export const perm = ['rules', 'read'];
export const PSTATE = { ACTIVE: ['進行中', 'ok'], SCHEDULED: ['排程', ''], DRAFT: ['草稿', ''], PAUSED: ['暫停', 'warn'], ENDED: ['已結束', ''] };
const TYPES = { FIXED: '固定金額', PERCENT: '百分比', ACCESSORY_SUBSIDY: '配件補助', COMPANY_SUBSIDY: '公司補貼', EXTRA_BONUS: '額外業務獎金', STOCK_PROJECT: '指定庫存專案' };
const BASIS = { SIGNED: '簽約日', REGISTERED: '領牌日', DELIVERED: '交車日', RECOGNIZED: '公司認列日' };
const PBASE = { MSRP: '建議售價', DEAL_PRICE: '成交價', SETTLEMENT: '公司結算金額' };
const ntd = (v) => (v === null || v === undefined ? '—' : 'NT$ ' + Math.round(v).toLocaleString('zh-TW'));

function chips(options, value, onPick) {
  const wrap = h('div', { class: 'chips', role: 'group' });
  Object.entries(options).forEach(([k, l]) => {
    const b = h('button', { type: 'button', class: 'chip sm', 'aria-pressed': String(k === value), onclick: () => { wrap.querySelectorAll('.chip').forEach((c) => c.setAttribute('aria-pressed', String(c === b))); onPick(k); } }, l);
    wrap.appendChild(b);
  });
  return wrap;
}

/** 版本多選：依車系分組，可整個車系全選 */
function variantMulti(selected) {
  const sel = new Set(selected || []);
  const box = h('div', { class: 'stack' }, h('p', { class: 'meta' }, '載入車型…'));
  const count = h('span', { class: 'meta' });
  const upd = () => { count.textContent = '已選 ' + sel.size + ' 個版本'; };
  (async () => {
    try {
      const list = await catalogList();
      const details = await Promise.all(list.map((m) => api('catalog.detail', { model_id: m.model_id })));
      mount(box, details.map((m) => {
        const vs = m.variants.filter((v) => v.active);
        const chipsEl = h('div', { class: 'chips' }, vs.map((v) => {
          const b = h('button', { type: 'button', class: 'chip sm', 'aria-pressed': String(sel.has(v.variant_id)), onclick: () => {
            if (sel.has(v.variant_id)) sel.delete(v.variant_id); else sel.add(v.variant_id); b.setAttribute('aria-pressed', String(sel.has(v.variant_id))); upd();
          } }, v.name);
          return b;
        }));
        const all = h('button', { type: 'button', class: 'btn ghost sm', onclick: () => {
          const on = !vs.every((v) => sel.has(v.variant_id));
          vs.forEach((v) => (on ? sel.add(v.variant_id) : sel.delete(v.variant_id)));
          chipsEl.querySelectorAll('.chip').forEach((c, i) => c.setAttribute('aria-pressed', String(sel.has(vs[i].variant_id)))); upd();
        } }, '整個車系');
        return h('details', { class: 'vm-group', open: vs.some((v) => sel.has(v.variant_id)) ? true : null }, h('summary', null, h('span', { class: 'vp-name' }, m.series), ' ', all), chipsEl);
      }));
      upd();
    } catch (e) { mount(box, h('p', { class: 'err' }, e.message)); }
  })();
  return { el: h('div', null, count, box), value: () => [...sel] };
}

export function openPromoForm(pv, onSaved) {
  pv = pv || {};
  const st = { type: pv.type || 'FIXED', date_basis: pv.date_basis || 'SIGNED', beneficiary: pv.beneficiary || 'CUSTOMER', included: pv.included_in_settlement === undefined ? null : pv.included_in_settlement, basis: pv.basis || null };
  const name = h('input', { id: 'pm-name', maxlength: '80', value: pv.name || '', placeholder: '例如：12 月原廠購車金' });
  const from = h('input', { id: 'pm-from', type: 'date', value: (pv.effective_from || dateAfter(0)).slice(0, 10) });
  const to = h('input', { id: 'pm-to', type: 'date', value: pv.effective_to ? pv.effective_to.slice(0, 10) : '' });
  const value = h('input', { id: 'pm-value', type: 'number', inputmode: 'numeric', min: '0', step: '1000', value: pv.value ?? '' });
  const vHint = h('span', { class: 'meta' }, pv.value ? wan(pv.value) : '');
  value.addEventListener('input', () => { vHint.textContent = wan(value.value); });
  const percent = h('input', { id: 'pm-pct', type: 'number', min: '0', max: '100', step: '0.1', value: pv.percent ?? '' });
  const amountBox = h('div');
  const drawAmount = () => mount(amountBox, st.type === 'PERCENT'
    ? h('div', { class: 'stack' }, h('div', { class: 'field' }, h('label', { for: 'pm-pct', class: 'req' }, '百分比（%）'), percent),
      h('div', { class: 'field' }, h('label', { class: 'req' }, '計算基數'), chips(PBASE, st.basis, (k) => { st.basis = k; })))
    : h('div', { class: 'field' }, h('label', { for: 'pm-value', class: 'req' }, '金額（元）'), h('div', { class: 'row' }, value, vHint)));
  drawAmount();
  const funding = h('input', { id: 'pm-fund', maxlength: '40', value: pv.funding_source || '', list: 'pm-fund-list', placeholder: '原廠／經銷公司／個人／廠商' });
  const fundList = h('datalist', { id: 'pm-fund-list' }, ['原廠', '經銷公司', '個人', '廠商'].map((x) => h('option', { value: x })));
  const excl = h('input', { id: 'pm-excl', maxlength: '40', value: pv.exclusive_group || '', placeholder: '同群組只能擇一，例如：購車金' });
  const prio = h('input', { id: 'pm-prio', type: 'number', min: '0', step: '1', value: pv.priority ?? '', placeholder: '數字小者優先' });
  const best = h('input', { type: 'checkbox', id: 'pm-best', checked: pv.pick_best ? true : null });
  const quota = h('input', { id: 'pm-quota', type: 'number', min: '0', step: '1', value: pv.quota_personal ?? '', placeholder: '不限可留空' });
  const quotaCo = h('input', { id: 'pm-quota-co', type: 'number', min: '0', step: '1', value: pv.quota_company ?? '', placeholder: '公司總量（僅提示）' });
  const cond = h('textarea', { id: 'pm-cond', maxlength: '500', placeholder: '例如：限舊車換購、限首購' }); cond.value = (pv.criteria && pv.criteria.customer_conditions) || '';
  const approve = h('input', { type: 'checkbox', id: 'pm-appr', checked: pv.requires_approval ? true : null });
  const proof = h('input', { type: 'checkbox', id: 'pm-proof', checked: pv.requires_proof ? true : null });
  const visible = h('input', { type: 'checkbox', id: 'pm-vis', checked: pv.customer_visible ? true : null });
  const vins = h('textarea', { id: 'pm-vins', maxlength: '2000', placeholder: '指定庫存車才需要，每行一個 VIN' }); vins.value = (pv.targets || []).filter((t) => t.vin).map((t) => t.vin).join('\n');
  const variants = variantMulti((pv.targets || []).filter((t) => t.variant_id).map((t) => t.variant_id));
  const includedChips = chips({ yes: '已含在公司結算價內', no: '未含（另外補助）' }, st.included === null ? null : (st.included ? 'yes' : 'no'), (k) => { st.included = k === 'yes'; });
  const banner = h('div');
  const key = newKey('promo');
  const save = h('button', { class: 'btn primary', onclick: () => busy(save, async () => {
    banner.replaceChildren();
    if (st.included === null) { mount(banner, h('div', { class: 'danger-box' }, '請標示這筆優惠是否已含在公司結算價內（避免重複計算）')); return; }
    const p = { name: name.value.trim(), effective_from: from.value, effective_to: to.value || null, date_basis: st.date_basis, type: st.type, funding_source: funding.value.trim(),
      included_in_settlement: st.included, beneficiary: st.type === 'EXTRA_BONUS' ? 'SALES' : st.beneficiary, exclusive_group: excl.value.trim() || null, priority: prio.value === '' ? null : Number(prio.value),
      pick_best: best.checked, quota_personal: quota.value === '' ? null : Number(quota.value), quota_company: quotaCo.value === '' ? null : Number(quotaCo.value),
      criteria: { customer_conditions: cond.value.trim() || null }, requires_approval: approve.checked, requires_proof: proof.checked, customer_visible: visible.checked,
      variant_ids: variants.value(), vins: vins.value.split(/\s+/).map((x) => x.trim()).filter(Boolean) };
    if (st.type === 'PERCENT') { p.percent = percent.value === '' ? null : Number(percent.value); p.basis = st.basis; } else p.value = value.value === '' ? null : Math.round(Number(value.value));
    if (pv.promotion_id) { p.promotion_id = pv.promotion_id; p.expected_row_version = pv.row_version; }
    try { const r = await api('promotions.save', p, key); const out = r && r.replayed ? r.data : r; toast(pv.promotion_id && out.version > pv.version ? '已建立新版本 v' + out.version + '（舊版本保留）' : '已儲存', 'ok'); d.close(); onSaved(out); }
    catch (e) { mount(banner, h('div', { class: 'danger-box' }, e.message)); }
  }) }, h('span', { class: 'lbl' }, '儲存'));
  const d = dialog({ title: pv.promotion_id ? '編輯優惠活動' : '新增優惠活動', drawer: true, body: h('div', { class: 'stack' }, banner,
    pv.state && pv.state !== 'DRAFT' ? h('div', { class: 'notice' }, '這個活動已經啟用，儲存會建立新版本；已建立的訂單保留原版本條件。') : null,
    h('div', { class: 'field' }, h('label', { for: 'pm-name', class: 'req' }, '活動名稱'), name),
    h('div', { class: 'field' }, h('label', { class: 'req' }, '類型'), chips(TYPES, st.type, (k) => { st.type = k; drawAmount(); })), amountBox,
    h('div', { class: 'field' }, h('label', { class: 'req' }, '對誰'), chips({ CUSTOMER: '對客戶折扣', SALES: '業務收入' }, st.beneficiary, (k) => { st.beneficiary = k; })),
    h('div', { class: 'field' }, h('label', { for: 'pm-fund', class: 'req' }, '資金來源'), funding, fundList),
    h('div', { class: 'field' }, h('label', { class: 'req' }, '與公司結算價的關係'), includedChips),
    h('div', { class: 'grid cols-2' }, h('div', { class: 'field' }, h('label', { for: 'pm-from', class: 'req' }, '生效日'), from), h('div', { class: 'field' }, h('label', { for: 'pm-to' }, '截止日'), to)),
    h('div', { class: 'field' }, h('label', { class: 'req' }, '依哪個日期判斷是否適用'), chips(BASIS, st.date_basis, (k) => { st.date_basis = k; }), h('div', { class: 'hint' }, '日期還不確定的案件只會列為「候選」，不保證取得')),
    h('div', { class: 'field' }, h('label', { class: 'req' }, '適用版本'), variants.el),
    h('details', { class: 'more-fields' }, h('summary', null, '互斥、配額、資格與核准'), h('div', { class: 'stack' },
      h('div', { class: 'field' }, h('label', { for: 'pm-excl' }, '互斥群組'), excl), h('label', { class: 'check' }, best, ' 同群組擇優（取金額最高）'),
      h('div', { class: 'field' }, h('label', { for: 'pm-prio' }, '優先順序'), prio),
      h('div', { class: 'grid cols-2' }, h('div', { class: 'field' }, h('label', { for: 'pm-quota' }, '個人配額'), quota), h('div', { class: 'field' }, h('label', { for: 'pm-quota-co' }, '公司配額'), quotaCo)),
      h('div', { class: 'field' }, h('label', { for: 'pm-cond' }, '客戶資格'), cond),
      h('label', { class: 'check' }, approve, ' 需要核准'), h('label', { class: 'check' }, proof, ' 需要證明文件'), h('label', { class: 'check' }, visible, ' 客戶展示模式可見'),
      h('div', { class: 'field' }, h('label', { for: 'pm-vins' }, '指定 VIN'), vins)))),
    actions: [h('button', { class: 'btn ghost', onclick: () => d.close() }, '取消'), save] });
}

export async function render(el, ctx) {
  const canManage = ctx.can('rules', 'manage');
  const box = h('div');
  const reload = () => render(el, ctx);
  mount(el, h('div', { class: 'page-head' }, h('h2', null, '優惠活動'), canManage ? h('button', { class: 'btn primary', onclick: () => openPromoForm(null, reload) }, icon('plus'), '新增') : null), box);
  mount(box, loading());
  let list;
  try { list = await api('promotions.list', {}); } catch (e) { mount(box, errorState(e, reload)); return; }
  if (!list.length) { mount(box, h('div', { class: 'state' }, h('p', null, '還沒有優惠活動。'), h('p', { class: 'meta' }, '請依公司公告建立；系統不內建任何活動內容。'))); return; }
  const act = async (pv, state) => {
    let reason;
    if (state === 'ENDED') { const c = await confirmDanger({ title: '提前終止', impact: pv.name + '：之後的新案件不再適用；已建立的訂單不受影響。', confirmText: '終止', requireReason: true }); if (!c.ok) return; reason = c.reason; }
    try { await api('promotions.setState', { promotion_version_id: pv.promotion_version_id, state, reason, expected_row_version: pv.row_version }, newKey('pst')); toast('已更新', 'ok'); reload(); } catch (e) { toast(e.message, 'bad'); }
  };
  mount(box, h('div', { class: 'list' }, list.map((pv) => {
    const [label, cls] = PSTATE[pv.effective_state];
    const ending = pv.effective_to && pv.effective_state === 'ACTIVE' && (new Date(pv.effective_to) - Date.now()) < 7 * 86400e3;
    return h('div', { class: 'list-item promo-row' },
      h('div', { class: 'grow' }, h('div', { class: 'title' }, pv.name, h('small', { class: 'meta' }, '　v' + pv.version)),
        h('div', { class: 'meta' }, [TYPES[pv.type], pv.type === 'PERCENT' ? pv.percent + '%（' + PBASE[pv.basis] + '）' : ntd(pv.value), pv.beneficiary === 'SALES' ? '業務收入' : '對客', pv.funding_source, pv.included_in_settlement ? '已含結算價' : '未含結算價'].join('　')),
        h('div', { class: 'meta' }, (pv.effective_from || '').slice(0, 10).replace(/-/g, '/') + ' ～ ' + (pv.effective_to ? pv.effective_to.slice(0, 10).replace(/-/g, '/') : '未定') + '　依' + BASIS[pv.date_basis] + '　' + pv.target_count + ' 個適用對象' + (pv.quota_left !== null ? '　配額剩 ' + pv.quota_left : '')),
        ending ? h('div', { class: 'meta', style: 'color:var(--c-warn)' }, '7 天內到期') : null),
      h('span', { class: 'badge ' + cls }, label),
      canManage ? h('div', { class: 'row' },
        h('button', { class: 'btn ghost sm', onclick: async () => { try { openPromoForm(await api('promotions.get', { promotion_version_id: pv.promotion_version_id }), reload); } catch (e) { toast(e.message, 'bad'); } } }, '編輯'),
        pv.state === 'DRAFT' || pv.state === 'PAUSED' ? h('button', { class: 'btn sm', onclick: () => act(pv, 'ACTIVE') }, '啟用') : null,
        pv.state === 'ACTIVE' || pv.state === 'SCHEDULED' ? h('button', { class: 'btn ghost sm', onclick: () => act(pv, 'PAUSED') }, '暫停') : null,
        pv.state !== 'ENDED' ? h('button', { class: 'btn ghost sm', onclick: () => act(pv, 'ENDED') }, '終止') : null,
        h('button', { class: 'btn ghost sm', onclick: async () => { try { await api('promotions.copy', { promotion_version_id: pv.promotion_version_id }, newKey('pcopy')); toast('已複製為草稿', 'ok'); reload(); } catch (e) { toast(e.message, 'bad'); } } }, '複製')) : null);
  })));
}

/**
 * 成交試算（§11）：點選車型 → 輸入成交價 → 即時看到單車淨利、損益兩平價、底價、台數獎金增量。
 * 缺少的公司規則或價格一律顯示「未設定」，不會用 0 代替；結果可一鍵轉成新車訂單。
 */
import { h, mount, toast, dialog, newKey, busy, icon } from '../ui.js';
import { api } from '../api.js';
import { carPicker } from '../car-visual.js';
import { wan } from '../forms.js';
import { openOrderForm } from './orders.js';
import { fkPicker } from '../forms.js';
import { carVisual } from '../car-visual.js';

/** 已保存的試算方案：最多勾 3 個並排比較；可轉報價 */
function scenarioPanel(ctx, onLoad) {
  const box = h('section', { class: 'scen-panel' });
  const picked = new Set();
  async function load() {
    let list;
    try { list = await api('deal.scenarios', {}); } catch (e) { mount(box, h('p', { class: 'meta' }, e.message)); return; }
    const compareBox = h('div');
    const drawCompare = () => {
      const sel = list.filter((s) => picked.has(s.scenario_id));
      if (sel.length < 2) { mount(compareBox, sel.length ? h('p', { class: 'meta' }, '再勾一個方案即可並排比較') : null); return; }
      const rows = [['車型', (s) => [s.color, s._labels.variant_id].filter(Boolean).join(' ')], ['成交價', (s) => ntd(s.params.deal_price)], ['單車淨利', (s) => ntd(s.result.result.profit)],
        ['整月增量', (s) => ntd(s.result.monthly_increment)], ['損益兩平', (s) => ntd(s.result.result.breakeven_price)], ['低於底價', (s) => (s.result.result.below_minimum === null ? '未設定' : s.result.result.below_minimum ? '是' : '否')],
        ['優惠', (s) => (s.result.promotions || []).map((p) => p.name).join('、') || '—'], ['配件', (s) => ((s.params.accessories || []).length ? (s.params.accessories || []).map((a) => wan(a.sale)).join('、') : '—')]];
      const best = sel.reduce((a, b) => ((b.result.result.profit ?? -Infinity) > (a.result.result.profit ?? -Infinity) ? b : a));
      mount(compareBox, h('div', { class: 'table-wrap' }, h('table', { class: 'cmp' }, h('thead', null, h('tr', null, h('th', null, ''), sel.map((s) => h('th', { class: s === best ? 'best' : null }, s.name)))),
        h('tbody', null, rows.map(([label, fn]) => h('tr', null, h('th', null, label), sel.map((s) => h('td', { class: s === best ? 'best' : null }, fn(s)))))))));
    };
    mount(box, h('div', { class: 'row' }, h('h3', { class: 'spacer' }, '已保存的方案'), h('span', { class: 'meta' }, '勾選 2–3 個比較')),
      list.length ? h('div', { class: 'scen-list' }, list.map((s) => {
        const cb = h('input', { type: 'checkbox', 'aria-label': '比較 ' + s.name, checked: picked.has(s.scenario_id) ? true : null });
        cb.addEventListener('change', () => { if (cb.checked) { if (picked.size >= 3) { cb.checked = false; toast('最多比較 3 個方案'); return; } picked.add(s.scenario_id); } else picked.delete(s.scenario_id); drawCompare(); });
        return h('div', { class: 'scen-row' }, cb, h('div', { class: 'scen-thumb' }, carVisual(s._visual, { size: 'sm', caption: false })),
          h('div', { class: 'grow' }, h('div', { class: 'title' }, s.name, s.stale ? h('span', { class: 'badge warn', style: 'margin-left:6px' }, '價格或規則已更新') : null),
            h('div', { class: 'meta' }, [s._labels.customer_id, wan(s.params.deal_price), '淨利 ' + ntd(s.result.result.profit)].filter(Boolean).join('　'))),
          h('div', { class: 'row' },
            h('button', { class: 'btn ghost sm', onclick: () => onLoad(s) }, '載入'),
            ctx.can('quotes', 'write') ? h('button', { class: 'btn ghost sm', onclick: () => toQuote(s) }, '轉報價') : null,
            h('button', { class: 'btn ghost sm', onclick: async (e) => busy(e.currentTarget, async () => { try { await api('deal.deleteScenario', { scenario_id: s.scenario_id }, newKey('sdel')); picked.delete(s.scenario_id); load(); } catch (x) { toast(x.message, 'bad'); } }) }, h('span', { class: 'lbl' }, '刪除'))));
      })) : h('p', { class: 'meta' }, '試算後按「保存方案」，可把不同成交價或配件組合並排比較'),
      compareBox);
    drawCompare();
  }
  function toQuote(s) {
    let cust = s.customer_id;
    const pick = s.customer_id ? h('div', { class: 'fk-current' }, s._labels.customer_id) : fkPicker('customers', null, null, (id) => { cust = id; });
    const btn = h('button', { class: 'btn primary', onclick: () => busy(btn, async () => {
      if (!cust) { toast('請選擇客戶', 'bad'); return; }
      try { const q = await api('deal.scenarioToQuote', { scenario_id: s.scenario_id, customer_id: cust }, newKey('s2q')); d.close(); toast('已建立報價草稿', 'ok'); location.hash = '#/quote?id=' + encodeURIComponent(q.quote_version_id); } catch (e) { toast(e.message, 'bad'); }
    }) }, h('span', { class: 'lbl' }, '建立報價草稿'));
    const d = dialog({ title: '「' + s.name + '」轉報價', body: h('div', { class: 'stack' }, h('div', { class: 'field' }, h('label', { class: 'req' }, '客戶'), pick), h('p', { class: 'meta' }, '會建立新車報價草稿：車款以建議售價列示並折讓到方案成交價，配件逐項列出。發送前可再編輯。')),
      actions: [h('button', { class: 'btn ghost', onclick: () => d.close() }, '取消'), btn] });
  }
  load();
  box.reload = load;
  return box;
}

export const title = '成交試算';
export const perm = ['internal_pricing', 'read'];
export const ntd = (v) => (v === null || v === undefined ? '未設定' : (v < 0 ? '−' : '') + 'NT$ ' + Math.abs(Math.round(v)).toLocaleString('zh-TW'));
const CERT = { ELIGIBLE: ['適用', 'ok'], CANDIDATE: ['候選', 'warn'], NO_QUOTA: ['配額用完', 'bad'] };

function moneyInput(id, placeholder) {
  const el = h('input', { id, type: 'number', inputmode: 'numeric', step: '1000', min: '0', placeholder: placeholder || '元' });
  const hint = h('span', { class: 'meta' });
  el.addEventListener('input', () => { hint.textContent = el.value ? wan(el.value) : ''; });
  return { el, wrap: h('div', { class: 'row' }, el, hint), val: () => (el.value === '' ? null : Math.round(Number(el.value))) };
}

/** 價格尺：成交價相對於底價、損益兩平、目標價、結算價的位置 */
function priceRuler(r, deal, msrp) {
  const marks = [
    ['公司底價', r.minimum_price, 'floor'], ['損益兩平', r.breakeven_price, 'even'], ['目標利潤價', r.target_price, 'target'],
    ['結算金額', r.settlement, 'settle'], ['建議售價', msrp, 'msrp']].filter(([, v]) => v !== null && v !== undefined);
  if (!marks.length && deal === null) return null;
  const vals = marks.map((m) => m[1]).concat(deal !== null ? [deal] : []);
  const lo = Math.min(...vals), hi = Math.max(...vals);
  const pad = Math.max((hi - lo) * 0.12, 20000);
  const min = lo - pad, max = hi + pad;
  const pos = (v) => ((v - min) / (max - min) * 100).toFixed(2) + '%';
  const track = h('div', { class: 'ruler-track' });
  if (r.breakeven_price !== null) track.appendChild(h('div', { class: 'ruler-loss', style: 'width:' + pos(r.breakeven_price) }));
  marks.forEach(([label, v, k]) => track.appendChild(h('div', { class: 'ruler-mark ' + k, style: 'left:' + pos(v), title: label + ' ' + ntd(v) })));
  if (deal !== null) track.appendChild(h('div', { class: 'ruler-deal' + (r.profit !== null && r.profit < 0 ? ' loss' : ''), style: 'left:' + pos(deal) }, h('span', null, wan(deal))));
  const legend = h('div', { class: 'ruler-legend' }, marks.map(([label, v, k]) => h('div', { class: 'rl-item' }, h('span', { class: 'rl-key ' + k }), h('span', { class: 'grow' }, label), h('strong', null, wan(v)))));
  return h('div', { class: 'ruler' }, track, legend);
}

function ruleDialog(cur, reload) {
  const r = cur.rule || {};
  const loss = h('input', { id: 'sr-loss', type: 'number', min: '0', max: '100', step: '1', value: r.loss_ratio !== undefined ? Math.round(r.loss_ratio * 100) : '' });
  const gain = h('input', { id: 'sr-gain', type: 'number', min: '0', max: '100', step: '1', value: r.gain_ratio !== undefined ? Math.round(r.gain_ratio * 100) : '' });
  const lossCap = h('input', { id: 'sr-lcap', type: 'number', min: '0', step: '1000', value: r.loss_cap ?? '', placeholder: '不限可留空' });
  const gainCap = h('input', { id: 'sr-gcap', type: 'number', min: '0', step: '1000', value: r.gain_cap ?? '', placeholder: '不限可留空' });
  const basis = h('input', { id: 'sr-basis', maxlength: '200', value: r.basis || '', placeholder: '例如：公司 2026/12 結算辦法第 3 條' });
  const err = h('div', { class: 'err', role: 'alert' });
  const key = newKey('srule');
  const save = h('button', { class: 'btn primary', onclick: () => busy(save, async () => {
    err.textContent = '';
    if (loss.value === '' || gain.value === '') { err.textContent = '請填寫兩個比例（不確定可先填 0 並註明）'; return; }
    try {
      await api('deal.setRule', { rule: { loss_ratio: Number(loss.value) / 100, gain_ratio: Number(gain.value) / 100, loss_cap: lossCap.value === '' ? null : Number(lossCap.value), gain_cap: gainCap.value === '' ? null : Number(gainCap.value), basis: basis.value.trim() } }, key);
      toast('已儲存結算差額規則', 'ok'); d.close(); reload();
    } catch (e) { err.textContent = e.message; }
  }) }, h('span', { class: 'lbl' }, '儲存規則'));
  const d = dialog({ title: '結算差額分攤規則', drawer: true, body: h('div', { class: 'stack' },
    h('p', { class: 'meta' }, '差額 D＝公司結算金額 − 成交價 − 未含在結算價內的補助。請依公司實際結算辦法填寫；系統不預設任何公司制度。'),
    h('div', { class: 'field' }, h('label', { for: 'sr-loss', class: 'req' }, '成交價低於結算價時，你要負擔差額的比例（%）'), loss, h('div', { class: 'hint' }, '全額由業務負擔填 100；公司全吸收填 0')),
    h('div', { class: 'field' }, h('label', { for: 'sr-lcap' }, '負擔上限（元）'), lossCap),
    h('div', { class: 'field' }, h('label', { for: 'sr-gain', class: 'req' }, '成交價高於結算價時，你能分得的比例（%）'), gain, h('div', { class: 'hint' }, '公司不分差價給業務填 0')),
    h('div', { class: 'field' }, h('label', { for: 'sr-gcap' }, '分得上限（元）'), gainCap),
    h('div', { class: 'field' }, h('label', { for: 'sr-basis', class: 'req' }, '規則依據'), basis), err),
    actions: [h('button', { class: 'btn ghost', onclick: () => d.close() }, '取消'), save] });
}

export async function render(el, ctx) {
  const st = { variant_id: ctx.query.get('variant') || null, color: null, variant: null, promotion_ids: null, last: null };
  const deal = moneyInput('d-price', '客戶車款成交價');
  const extras = {
    bonus_special: moneyInput('d-bs', '特殊獎金'), gifts_cost: moneyInput('d-gift', '免費贈品成本'), personal_subsidy: moneyInput('d-sub', '個人補貼'),
    rebates: moneyInput('d-reb', '返佣'), other_cost: moneyInput('d-oth', '其他支出'), target_profit: moneyInput('d-tp', '想賺多少')
  };
  const accSale = moneyInput('d-as', '配件實售'), accCost = moneyInput('d-ac', '配件成本');
  const result = h('div', { class: 'deal-result', 'aria-live': 'polite' }, h('p', { class: 'meta' }, '先點選車型與版本，再輸入成交價'));
  const promoBox = h('div');
  let timer = null;
  const schedule = () => { clearTimeout(timer); timer = setTimeout(run, 350); };
  [deal, accSale, accCost, ...Object.values(extras)].forEach((x) => x.el.addEventListener('input', schedule));

  async function run() {
    if (!st.variant_id) return;
    const p = { variant_id: st.variant_id, deal_price: deal.val(), accessories: accSale.val() !== null || accCost.val() !== null ? [{ sale: accSale.val() || 0, cost: accCost.val() || 0 }] : [] };
    Object.entries(extras).forEach(([k, x]) => { if (x.val() !== null) p[k] = x.val(); });
    if (st.promotion_ids) p.promotion_ids = st.promotion_ids;
    let r;
    try { r = await api('deal.calculate', p); } catch (e) { mount(result, h('div', { class: 'danger-box' }, e.message)); return; }
    st.last = { r, p };
    drawPromos(r); drawResult(r, p);
  }

  function drawPromos(r) {
    if (!r.promotions.length) { mount(promoBox, h('p', { class: 'meta' }, '此版本目前沒有設定中的優惠活動')); return; }
    const chosen = new Set(r.chosen_promotion_ids);
    mount(promoBox, h('div', { class: 'promo-picks' }, r.promotions.map((x) => {
      const b = h('button', { type: 'button', class: 'promo-pick', 'aria-pressed': String(chosen.has(x.promotion_version_id)), disabled: x.certainty === 'NO_QUOTA' ? true : null, onclick: () => {
        const ids = new Set(st.promotion_ids || r.chosen_promotion_ids);
        if (ids.has(x.promotion_version_id)) ids.delete(x.promotion_version_id); else ids.add(x.promotion_version_id);
        st.promotion_ids = [...ids]; run();
      } }, h('div', { class: 'row' }, h('strong', { class: 'spacer' }, x.name), h('span', { class: 'badge ' + CERT[x.certainty][1] }, CERT[x.certainty][0])),
        h('div', { class: 'pp-amt' }, x.amount === null ? '金額未定' : ntd(x.amount)),
        h('div', { class: 'meta' }, [x.beneficiary === 'SALES' ? '業務收入' : '對客折扣', x.funding_source, x.included_in_settlement ? '已含於結算價' : '未含於結算價'].join('　')),
        x.reasons.length ? h('div', { class: 'meta pp-why' }, x.reasons.join('；')) : null);
      return b;
    })));
  }

  function drawResult(r, p) {
    const res = r.result;
    const big = res.profit === null ? h('div', { class: 'deal-big muted' }, '不可試算') : h('div', { class: 'deal-big ' + (res.profit >= 0 ? 'profit' : 'loss') }, ntd(res.profit));
    const row = (label, v, note) => h('div', { class: 'dr-row' }, h('span', { class: 'grow' }, label, note ? h('small', { class: 'meta' }, '　' + note) : null), h('strong', { class: v === null || v === undefined ? 'unset' : '' }, typeof v === 'string' ? v : ntd(v)));
    mount(result,
      h('div', { class: 'deal-head' }, h('div', { class: 'meta' }, '單車淨利（不含台數增量）'), big,
        r.monthly_increment !== null && r.bonus_increments.length ? h('div', { class: 'deal-inc' }, '加上台數獎金增量，整月增量 ', h('strong', { class: r.monthly_increment >= 0 ? 'profit' : 'loss' }, ntd(r.monthly_increment))) : null),
      res.below_minimum ? h('div', { class: 'danger-box' }, '成交價低於公司核准底價 ' + ntd(res.minimum_price) + '，建立訂單時需要確認') : null,
      res.missing.length ? h('div', { class: 'notice warn' }, h('strong', null, '未設定：'), res.missing.join('、'), '。缺少的項目不會當作 0 計算。') : null,
      priceRuler(res, p.deal_price, r.price.msrp),
      h('div', { class: 'dr-list' },
        row('損益兩平成交價', res.breakeven_price), row('目標利潤價', res.target_price, p.target_profit !== undefined ? '淨利 ' + ntd(p.target_profit) : '輸入「想賺多少」'),
        row('公司核准底價', res.minimum_price), row('策略底價', res.strategic_floor, '兩平價與底價取高'),
        row('差額 D', res.diff, '結算 − 成交 − 未含補助'), row('你負擔（＋）／分得（−）', res.signed_settlement),
        row('個人收益', res.personal_income, '獎金＋配件毛利＋返佣＋業務優惠'), row('個人成本', res.personal_cost, '贈品＋交車＋補貼＋其他')),
      r.bonus_increments.length ? h('section', null, h('h3', null, '台數獎金增量'), r.bonus_increments.map((b) => h('div', { class: 'dr-row' },
        h('span', { class: 'grow' }, b.rule, b.is_test_data ? h('span', { class: 'badge warn', style: 'margin-left:6px' }, '測試資料') : null, h('div', { class: 'meta' }, `${b.units_before} → ${b.units_after} 台　${ntd(b.bonus_before)} → ${ntd(b.bonus_after)}`)),
        h('strong', { class: b.increment > 0 ? 'profit' : '' }, '+' + ntd(b.increment).replace('NT$ ', 'NT$ '))))) : h('p', { class: 'meta' }, '尚無啟用中的台數獎金規則，整月增量無法計算'),
      res.risks.length ? h('div', { class: 'notice' }, h('strong', null, '風險與尚未確認的條件'), h('ul', null, res.risks.map((x) => h('li', null, x)))) : null,
      h('p', { class: 'meta' }, '價格版本 v' + (r.price.version || '—') + '　結算規則 v' + (r.rule_versions.settlement_rule_version || '—') + '。試算不代表發票或稅務作法；未核准的返佣與優惠不列入保證底價。'),
      p.deal_price !== null ? h('button', { class: 'btn block', onclick: () => saveDialog(p) }, '保存方案') : null,
      ctx.can('customers', 'write') && p.deal_price !== null ? h('button', { class: 'btn primary block', onclick: () => openOrderForm({ variant_id: st.variant_id, variant: st.variant, color: st.color, deal_price: p.deal_price,
        promotion_ids: r.chosen_promotion_ids, extras: p, below_minimum: res.below_minimum }) }, '轉成新車訂單') : null);
  }

  function saveDialog(p) {
    const name = h('input', { id: 'sc-name', maxlength: '60', placeholder: '例如：方案 A／含隔熱紙' });
    let cust = null;
    const btn = h('button', { class: 'btn primary', onclick: () => busy(btn, async () => {
      try { await api('deal.saveScenario', Object.assign({}, p, { name: name.value.trim(), color: st.color || undefined, customer_id: cust || undefined, promotion_ids: st.last ? st.last.r.chosen_promotion_ids : undefined }), newKey('ssave')); toast('已保存方案', 'ok'); d.close(); scen.reload(); }
      catch (e) { toast(e.message, 'bad'); }
    }) }, h('span', { class: 'lbl' }, '保存'));
    const d = dialog({ title: '保存試算方案', body: h('div', { class: 'stack' }, h('div', { class: 'field' }, h('label', { for: 'sc-name', class: 'req' }, '方案名稱'), name),
      h('div', { class: 'field' }, h('label', null, '客戶（可留空）'), fkPicker('customers', null, null, (id) => { cust = id; })), h('p', { class: 'meta' }, '會連同當下的價格版本與規則版本一起保存。')),
      actions: [h('button', { class: 'btn ghost', onclick: () => d.close() }, '取消'), btn] });
  }
  const scen = scenarioPanel(ctx, (s) => {
    deal.el.value = s.params.deal_price ?? ''; deal.el.dispatchEvent(new Event('input'));
    const acc = (s.params.accessories || [])[0];
    accSale.el.value = acc ? acc.sale ?? '' : ''; accCost.el.value = acc ? acc.cost ?? '' : '';
    Object.entries(extras).forEach(([k, x]) => { x.el.value = s.params[k] ?? ''; });
    st.promotion_ids = s.params.promotion_ids || null;
    if (s.variant_id !== st.variant_id) { location.hash = '#/deal?variant=' + encodeURIComponent(s.variant_id) + '&scenario=' + encodeURIComponent(s.scenario_id); return; }
    run(); window.scrollTo({ top: 0, behavior: 'smooth' });
  });
  const picker = carPicker({ variant_id: st.variant_id }, (s) => { const changed = s.variant_id !== st.variant_id; Object.assign(st, { variant_id: s.variant_id, color: s.color, variant: s.variant }); if (changed) st.promotion_ids = null; if (s.variant_id) run(); });
  let rule = null;
  try { rule = await api('deal.rule'); } catch (e) { /* 權限不足時由後端擋 */ }
  const ruleLine = h('div', { class: 'notice' + (rule && rule.rule ? '' : ' warn') },
    rule && rule.rule ? ['結算差額規則：低於結算價負擔 ', Math.round(rule.rule.loss_ratio * 100) + '%', rule.rule.loss_cap !== null ? '（上限 ' + ntd(rule.rule.loss_cap) + '）' : '', '；高於分得 ', Math.round(rule.rule.gain_ratio * 100) + '%', '。依據：', rule.rule.basis]
      : '尚未設定結算差額分攤規則，成交試算會顯示「不可試算」。',
    rule && rule.can_edit ? h('button', { class: 'btn ghost sm', style: 'margin-left:8px', onclick: () => ruleDialog(rule, () => render(el, ctx)) }, rule.rule ? '修改' : '設定規則') : null);
  mount(el,
    h('div', { class: 'page-head' }, h('h2', null, '成交試算')),
    ruleLine,
    h('div', { class: 'deal-layout' },
      h('div', { class: 'stack' },
        h('section', null, h('h3', null, '車型'), picker),
        h('div', { class: 'field' }, h('label', { for: 'd-price' }, '成交價'), deal.wrap),
        h('section', null, h('h3', null, '優惠活動'), promoBox),
        h('details', { class: 'more-fields' }, h('summary', null, '獎金、配件、贈品與其他（可留空）'), h('div', { class: 'stack' },
          h('div', { class: 'field' }, h('label', { for: 'd-as' }, '配件實售／成本'), accSale.wrap, accCost.wrap),
          Object.entries({ bonus_special: '特殊獎金', gifts_cost: '免費贈品成本', personal_subsidy: '個人補貼', rebates: '合格返佣', other_cost: '其他支出', target_profit: '目標利潤' })
            .map(([k, l]) => h('div', { class: 'field' }, h('label', { for: extras[k].el.id }, l), extras[k].wrap))))),
      h('div', { class: 'deal-side' }, result)),
    scen);
  const sid = ctx.query.get('scenario');
  if (sid) { try { const s = await api('deal.scenario', { scenario_id: sid }); deal.el.value = s.params.deal_price ?? ''; const acc = (s.params.accessories || [])[0]; if (acc) { accSale.el.value = acc.sale ?? ''; accCost.el.value = acc.cost ?? ''; } Object.entries(extras).forEach(([k, x]) => { x.el.value = s.params[k] ?? ''; }); st.promotion_ids = s.params.promotion_ids || null; } catch (e) { /* 方案已刪除 */ } }
  if (st.variant_id) run();
}

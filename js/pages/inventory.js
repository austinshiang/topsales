/**
 * 庫存：可用／預留／在途、狀態；補貨建議一鍵轉採購單；盤點（送出→核准）。
 */
import { h, mount, loading, errorState, toast, dialog, newKey, busy, fmtDateTime, empty, isMobile } from '../ui.js';
import { api } from '../api.js';

export const title = '庫存';
export const perm = ['gifts', 'read'];
const ST = { OUT: ['缺貨', 'bad'], LOW: ['低庫存', 'warn'], OK: ['正常', 'ok'], NOT_STOCKED: ['不需庫存', ''] };
const MV = { RECEIPT: '採購入庫', ISSUE: '領用出庫', RETURN_IN: '退回入庫', RETURN_VENDOR: '退貨給廠商', SCRAP: '報廢', ADJUST_PLUS: '盤盈／調增', ADJUST_MINUS: '盤虧／調減', TRANSFER_IN: '調撥轉入', TRANSFER_OUT: '調撥轉出' };
const money = (v) => (v === null || v === undefined ? '—' : 'NT$ ' + Math.round(v).toLocaleString('zh-TW'));

function productDrawer(o, canApprove, reload) {
  const box = h('div', null, loading());
  const d = dialog({ title: o.name, drawer: true, body: h('div', { class: 'stack' },
    h('dl', { class: 'facts' }, h('dt', null, '現有'), h('dd', null, o.on_hand + ' ' + o.unit), h('dt', null, '已預留'), h('dd', null, String(o.reserved)),
      h('dt', null, '可用'), h('dd', null, String(o.available)), h('dt', null, '採購在途'), h('dd', null, String(o.on_order)),
      o.avg_cost !== undefined ? [h('dt', null, '平均成本'), h('dd', null, money(o.avg_cost)), h('dt', null, '庫存價值'), h('dd', null, money(o.value))] : null),
    canApprove && o.inventory_type === 'STOCKED' ? (() => {
      const q = h('input', { type: 'number', inputmode: 'numeric', placeholder: '例如 -1 或 3', id: 'adj-q' });
      const reason = h('input', { maxlength: '200', id: 'adj-r', placeholder: '例如：破損報廢' });
      const key = newKey('adj');
      const b = h('button', { class: 'btn', onclick: () => busy(b, async () => {
        const n = Number(q.value);
        if (!Number.isInteger(n) || n === 0) { toast('請輸入非零整數', 'bad'); return; }
        try { await api('stock.adjust', { product_id: o.product_id, qty_signed: n, reason: reason.value.trim() }, key); toast('已調整', 'ok'); d.close(); reload(); } catch (e) { toast(e.message, 'bad'); }
      }) }, h('span', { class: 'lbl' }, '調整庫存'));
      return h('details', null, h('summary', null, '庫存調整（需填原因，會記錄損耗）'), h('div', { class: 'stack' }, h('div', { class: 'field' }, h('label', { for: 'adj-q' }, '增減數量'), q), h('div', { class: 'field' }, h('label', { for: 'adj-r', class: 'req' }, '原因'), reason), b));
    })() : null,
    canApprove && o.inventory_type === 'STOCKED' ? (() => {
      const q = h('input', { type: 'number', inputmode: 'numeric', min: '1', placeholder: '報廢幾個', id: 'scr-q' });
      const reason = h('input', { maxlength: '200', id: 'scr-r', placeholder: '例如：運送破損、過期' });
      const key = newKey('scrap');
      const b = h('button', { class: 'btn', onclick: () => busy(b, async () => {
        const n = Number(q.value);
        if (!Number.isInteger(n) || n < 1) { toast('請輸入正整數', 'bad'); return; }
        if (reason.value.trim().length < 2) { toast('請填寫報廢原因', 'bad'); return; }
        try { await api('stock.scrap', { product_id: o.product_id, qty: n, reason: reason.value.trim() }, key); toast('已報廢並記錄損耗', 'ok'); d.close(); reload(); } catch (e) { toast(e.message, 'bad'); }
      }) }, h('span', { class: 'lbl' }, '報廢'));
      return h('details', null, h('summary', null, '報廢（以庫存成本記為損耗；已預留的不能報廢）'), h('div', { class: 'stack' }, h('div', { class: 'field' }, h('label', { for: 'scr-q' }, '報廢數量'), q), h('div', { class: 'field' }, h('label', { for: 'scr-r', class: 'req' }, '原因'), reason), b));
    })() : null,
    h('h3', null, '異動紀錄'), box) });
  api('stock.movements', { product_id: o.product_id }).then((list) => mount(box, list.length ? h('div', { class: 'list' }, list.map((m) => h('div', { class: 'list-item' },
    h('div', { class: 'grow' }, h('div', { class: 'title' }, MV[m.type] || m.type), h('div', { class: 'meta' }, fmtDateTime(m.occurred_at) + '　' + (m.by || '') + (m.reason ? '　' + m.reason : ''))),
    h('strong', { class: m.qty < 0 ? 'overdue' : '' }, (m.qty > 0 ? '+' : '') + m.qty)))) : empty('尚無異動'))).catch((e) => mount(box, errorState(e)));
}

async function stockTab(box, ctx) {
  mount(box, loading());
  let list;
  try { list = await api('stock.overview', {}); } catch (e) { mount(box, errorState(e)); return; }
  if (!list.length) { mount(box, h('div', { class: 'state' }, '尚無商品，請先到「商品資料」新增', h('div', null, h('a', { class: 'btn', href: '#/list?type=products', style: 'margin-top:12px' }, '新增商品')))); return; }
  const canApprove = ctx.can('gifts', 'approve');
  const reload = () => stockTab(box, ctx);
  const total = list.reduce((s, o) => s + (o.value || 0), 0);
  mount(box, list.some((o) => o.value !== undefined) ? h('p', { class: 'meta' }, '庫存價值合計 ' + money(total)) : null,
    isMobile() ? h('div', { class: 'list' }, list.map((o) => h('button', { class: 'list-item entity-row', style: 'width:100%;text-align:left;font:inherit;cursor:pointer;background:none', onclick: () => productDrawer(o, canApprove, reload) },
      h('div', { class: 'grow' }, h('div', { class: 'title' }, o.name), h('div', { class: 'meta' }, o.inventory_type === 'STOCKED' ? `可用 ${o.available}　現有 ${o.on_hand}　預留 ${o.reserved}${o.on_order ? '　在途 ' + o.on_order : ''}` : o.vendor || '')),
      h('span', { class: 'badge ' + ST[o.status][1] }, ST[o.status][0]))))
      : h('div', { class: 'table-wrap' }, h('table', null, h('thead', null, h('tr', null, ['商品', '料號', '可用', '現有', '預留', '在途', '狀態', '廠商'].map((t) => h('th', null, t)))),
        h('tbody', null, list.map((o) => h('tr', { class: 'clickable-row', tabindex: '0', onclick: () => productDrawer(o, canApprove, reload) },
          h('td', null, h('strong', null, o.name)), h('td', { class: 'meta' }, o.sku), h('td', { class: 'num' }, String(o.available)), h('td', { class: 'num' }, String(o.on_hand)),
          h('td', { class: 'num' }, String(o.reserved)), h('td', { class: 'num' }, String(o.on_order)), h('td', null, h('span', { class: 'badge ' + ST[o.status][1] }, ST[o.status][0])), h('td', null, o.vendor || '—')))))));
}

async function replenishTab(box) {
  mount(box, loading());
  let groups;
  try { groups = await api('stock.replenish', {}); } catch (e) { mount(box, errorState(e)); return; }
  if (!groups.length) { mount(box, h('div', { class: 'state' }, '目前沒有需要補貨的商品')); return; }
  mount(box, groups.map((g) => {
    const rows = g.items.map((it) => ({ it, qty: h('input', { type: 'number', inputmode: 'numeric', min: '1', value: it.suggest_qty, 'aria-label': it.name + ' 數量' }),
      price: h('input', { type: 'number', inputmode: 'numeric', min: '0', value: it.last_cost ?? '', placeholder: '單價', 'aria-label': it.name + ' 單價' }) }));
    const key = newKey('po-sug');
    const btn = h('button', { class: 'btn primary', disabled: g.vendor_id ? null : true, onclick: () => busy(btn, async () => {
      const items = rows.map((r) => ({ product_id: r.it.product_id, qty: Number(r.qty.value), unit_price: Number(r.price.value) }));
      if (items.some((i) => !Number.isInteger(i.qty) || i.qty < 1 || !Number.isInteger(i.unit_price) || r_bad(i))) { toast('請確認每一項的數量與單價（整數）', 'bad'); return; }
      try { const po = await api('po.create', { vendor_id: g.vendor_id, items, source_type: 'REPLENISH' }, key); toast('已建立採購單草稿', 'ok'); location.hash = '#/purchase?id=' + encodeURIComponent((po.replayed ? po.data : po).purchase_id); }
      catch (e) { toast(e.message, 'bad'); }
    }) }, h('span', { class: 'lbl' }, '建立採購單'));
    function r_bad(i) { return i.unit_price < 0; }
    return h('section', null, h('div', { class: 'row' }, h('h3', { class: 'spacer' }, g.vendor), btn),
      g.vendor_id ? null : h('p', { class: 'meta' }, '請先在商品資料指定主要廠商'),
      h('div', { class: 'list' }, rows.map((r) => h('div', { class: 'list-item' }, h('div', { class: 'grow' }, h('div', { class: 'title' }, r.it.name), h('div', { class: 'meta' }, r.it.reason)),
        h('div', { class: 'row' }, r.qty, h('span', { class: 'meta' }, r.it.unit), r.price)))));
  }));
}

async function countTab(box, ctx) {
  mount(box, loading());
  let c;
  try { c = await api('stock.countGet', {}); } catch (e) { mount(box, errorState(e)); return; }
  const reload = () => countTab(box, ctx);
  const startBtn = h('button', { class: 'btn primary', onclick: () => busy(startBtn, async () => { try { await api('stock.countCreate', {}, newKey('cnt')); reload(); } catch (e) { toast(e.message, 'bad'); } }) }, h('span', { class: 'lbl' }, '開始新的盤點'));
  if (!c || c.state === 'APPROVED' || c.state === 'CANCELLED') { mount(box, c ? h('p', { class: 'meta' }, '上次盤點 ' + fmtDateTime(c.counted_at) + ' 已核准') : null, startBtn); return; }
  const inputs = c.items.map((i) => ({ i, q: h('input', { type: 'number', inputmode: 'numeric', min: '0', value: i.physical_qty, disabled: c.state !== 'DRAFT' || null, 'aria-label': i.product + ' 實盤' }),
    r: h('input', { value: i.reason || '', placeholder: '差異原因', disabled: c.state !== 'DRAFT' || null, 'aria-label': i.product + ' 原因' }) }));
  const submit = h('button', { class: 'btn primary', onclick: () => busy(submit, async () => {
    try { await api('stock.countSubmit', { count_id: c.count_id, lines: inputs.map((x) => ({ count_item_id: x.i.count_item_id, physical_qty: Number(x.q.value), reason: x.r.value.trim() || undefined })) }, newKey('cnt-s')); toast('已送出，待 Owner 核准', 'ok'); reload(); }
    catch (e) { toast(e.message, 'bad'); }
  }) }, h('span', { class: 'lbl' }, '送出盤點'));
  const approve = h('button', { class: 'btn primary', onclick: () => busy(approve, async () => { try { await api('stock.countApprove', { count_id: c.count_id }, newKey('cnt-a')); toast('已核准並調整庫存', 'ok'); reload(); } catch (e) { toast(e.message, 'bad'); } }) }, h('span', { class: 'lbl' }, '核准並調整'));
  mount(box, h('p', { class: 'meta' }, '盤點單建立於 ' + fmtDateTime(c.counted_at) + '｜' + (c.state === 'DRAFT' ? '填寫中' : '待核准')),
    h('div', { class: 'list' }, inputs.map((x) => h('div', { class: 'list-item' }, h('div', { class: 'grow' }, h('div', { class: 'title' }, x.i.product), h('div', { class: 'meta' }, '帳上 ' + x.i.book_qty)), h('div', { class: 'row' }, x.q, x.r)))),
    h('div', { class: 'row', style: 'margin-top:16px' }, c.state === 'DRAFT' ? submit : null, c.state === 'SUBMITTED' && ctx.can('gifts', 'approve') ? approve : null));
}

function selectField(id, label, options, value) {
  const sel = h('select', { id }, options.map(([v, t]) => h('option', { value: v, selected: v === value ? '' : null }, t)));
  return { sel, field: h('div', { class: 'field' }, h('label', { for: id }, label), sel) };
}

async function locationsTab(box, ctx) {
  mount(box, loading());
  let locs, prods;
  try { [locs, prods] = await Promise.all([api('stock.locations', {}), api('stock.overview', {})]); } catch (e) { mount(box, errorState(e)); return; }
  const canApprove = ctx.can('gifts', 'approve');
  const reload = () => locationsTab(box, ctx);
  const stocked = prods.filter((x) => x.inventory_type === 'STOCKED');
  const addLoc = () => {
    const name = h('input', { id: 'loc-name', maxlength: '40', placeholder: '例如：展間櫃、車上備品' });
    const key = newKey('loc');
    const b = h('button', { class: 'btn primary', onclick: () => busy(b, async () => {
      if (!name.value.trim()) { toast('請輸入庫位名稱', 'bad'); return; }
      try { await api('stock.locationSave', { name: name.value.trim() }, key); toast('已新增庫位', 'ok'); d.close(); reload(); } catch (e) { toast(e.message, 'bad'); }
    }) }, h('span', { class: 'lbl' }, '新增'));
    const d = dialog({ title: '新增庫位', body: h('div', { class: 'stack' }, h('div', { class: 'field' }, h('label', { for: 'loc-name' }, '庫位名稱'), name), b) });
  };
  const rename = (l) => {
    const name = h('input', { id: 'loc-rn', maxlength: '40', value: l.name });
    const key = newKey('locu');
    const save = h('button', { class: 'btn primary', onclick: () => busy(save, async () => {
      try { await api('stock.locationSave', { location_id: l.location_id, name: name.value.trim(), expected_row_version: l.row_version }, key); toast('已更新', 'ok'); d.close(); reload(); } catch (e) { toast(e.message, 'bad'); }
    }) }, h('span', { class: 'lbl' }, '儲存'));
    const off = !l.is_default && l.enabled ? h('button', { class: 'btn danger', onclick: async () => {
      try { await api('stock.locationSave', { location_id: l.location_id, name: l.name, enabled: false }, newKey('locoff')); toast('已停用', 'ok'); d.close(); reload(); } catch (e) { toast(e.message, 'bad'); }
    } }, '停用這個庫位') : null;
    const on = !l.enabled ? h('button', { class: 'btn', onclick: async () => {
      try { await api('stock.locationSave', { location_id: l.location_id, name: l.name, enabled: true }, newKey('locon')); toast('已啟用', 'ok'); d.close(); reload(); } catch (e) { toast(e.message, 'bad'); }
    } }, '重新啟用') : null;
    const d = dialog({ title: '庫位：' + l.name, body: h('div', { class: 'stack' }, h('div', { class: 'field' }, h('label', { for: 'loc-rn' }, '名稱'), name), save, off, on) });
  };
  const transfer = () => {
    const active = locs.filter((l) => l.enabled);
    const pf = selectField('trf-p', '商品', stocked.map((x) => [x.product_id, x.name + '（現有 ' + x.on_hand + '）']));
    const ff = selectField('trf-f', '從', active.map((l) => [l.location_id, l.name]), (active.find((l) => l.is_default) || active[0]).location_id);
    const tf = selectField('trf-t', '到', active.map((l) => [l.location_id, l.name]), (active.find((l) => !l.is_default) || active[0]).location_id);
    const qty = h('input', { id: 'trf-q', type: 'number', inputmode: 'numeric', min: '1', placeholder: '調撥數量' });
    const reason = h('input', { id: 'trf-r', maxlength: '100', placeholder: '原因（選填）' });
    const key = newKey('trf');
    const b = h('button', { class: 'btn primary', onclick: () => busy(b, async () => {
      const n = Number(qty.value);
      if (!Number.isInteger(n) || n < 1) { toast('請輸入正整數', 'bad'); return; }
      try { await api('stock.transfer', { product_id: pf.sel.value, from_location_id: ff.sel.value, to_location_id: tf.sel.value, qty: n, reason: reason.value.trim() || undefined }, key); toast('已調撥', 'ok'); d.close(); reload(); } catch (e) { toast(e.message, 'bad'); }
    }) }, h('span', { class: 'lbl' }, '確認調撥'));
    const d = dialog({ title: '庫位調撥', body: h('div', { class: 'stack' }, pf.field, ff.field, tf.field,
      h('div', { class: 'field' }, h('label', { for: 'trf-q' }, '數量'), qty), h('div', { class: 'field' }, h('label', { for: 'trf-r' }, '原因'), reason),
      h('p', { class: 'meta' }, '調撥只是搬位置：總庫存與成本不變，不會產生帳本分錄；已預留的數量不能調撥。'), b) });
  };
  mount(box, h('div', { class: 'row' }, h('p', { class: 'meta spacer' }, '用庫位區分展間、車上備品或倉庫。每筆領用與採購入庫預設走預設庫位。'),
    canApprove ? [h('button', { class: 'btn', type: 'button', onclick: addLoc }, '新增庫位'), stocked.length && locs.filter((l) => l.enabled).length > 1 ? h('button', { class: 'btn primary', type: 'button', onclick: transfer }, '庫位調撥') : null] : null),
    h('div', { class: 'list' }, locs.map((l) => h('button', { class: 'list-item entity-row', type: 'button', style: 'width:100%;text-align:left;font:inherit;cursor:pointer;background:none', disabled: canApprove ? null : '', onclick: () => canApprove && rename(l) },
      h('div', { class: 'grow' }, h('div', { class: 'title' }, l.name + (l.is_default ? '（預設）' : '')), h('div', { class: 'meta' }, l.items + ' 項商品　共 ' + l.qty + ' 件')),
      h('span', { class: 'badge ' + (l.enabled ? 'ok' : '') }, l.enabled ? '使用中' : '已停用')))));
}

async function insightsTab(box) {
  let days = 90;
  const input = h('input', { id: 'ins-days', type: 'number', inputmode: 'numeric', min: '7', max: '730', value: String(days), 'aria-label': '觀察天數' });
  const out = h('div');
  async function run() {
    const n = Number(input.value);
    if (!Number.isInteger(n) || n < 7 || n > 730) { toast('觀察天數請輸入 7–730 的整數', 'bad'); return; }
    mount(out, loading());
    try {
      const r = await api('stock.insights', { days: n });
      mount(out,
        h('h3', null, '慢動品（近 ' + r.days + ' 天沒有領用）'),
        r.slow_movers.length ? h('div', { class: 'list' }, r.slow_movers.map((x) => h('div', { class: 'list-item' }, h('div', { class: 'grow' }, h('div', { class: 'title' }, x.name),
          h('div', { class: 'meta' }, '現有 ' + x.on_hand + '　最後領用 ' + (x.last_issue || '從未領用') + (x.value !== undefined ? '　庫存價值 ' + money(x.value) : '')))))) : empty('沒有慢動品'),
        h('h3', null, '預計缺貨日'),
        r.stockout.length ? h('div', { class: 'list' }, r.stockout.map((x) => h('div', { class: 'list-item' }, h('div', { class: 'grow' }, h('div', { class: 'title' }, x.name),
          h('div', { class: 'meta' }, '可用 ' + x.available + '　平均每日領用 ' + x.per_day)), h('span', { class: 'badge ' + (x.days_left <= 14 ? 'warn' : '') }, x.days_left + ' 天後（' + x.est_date + '）')))) : empty('沒有足夠的領用紀錄可推估'),
        h('h3', null, '盤點差異紀錄'),
        r.count_variances.length ? h('div', { class: 'list' }, r.count_variances.map((x) => h('div', { class: 'list-item' }, h('div', { class: 'grow' }, h('div', { class: 'title' }, x.product),
          h('div', { class: 'meta' }, fmtDateTime(x.counted_at) + '　帳面 ' + x.book_qty + '　實盤 ' + x.physical_qty + (x.reason ? '　' + x.reason : ''))), h('strong', { class: x.diff < 0 ? 'overdue' : '' }, (x.diff > 0 ? '+' : '') + x.diff)))) : empty('沒有盤點差異'),
        r.notes.map((t) => h('p', { class: 'meta' }, t)));
    } catch (e) { mount(out, errorState(e, run)); }
  }
  const go = h('button', { class: 'btn', type: 'button', onclick: run }, '重新計算');
  mount(box, h('div', { class: 'row' }, h('label', { for: 'ins-days' }, '觀察天數'), input, go), out);
  run();
}

export async function render(el, ctx) {
  const box = h('div');
  const tabs = [['stock', '庫存'], ['replenish', '補貨建議'], ['count', '盤點'], ['locations', '庫位'], ['insights', '洞察']].filter(([k]) => k !== 'replenish' || ctx.can('gifts', 'purchase'));
  let cur = ctx.query.get('tab') || 'stock';
  const chips = h('div', { class: 'chips', role: 'tablist' }, tabs.map(([k, t]) => {
    const b = h('button', { type: 'button', class: 'chip', role: 'tab', 'aria-pressed': String(k === cur), onclick: () => { cur = k; chips.querySelectorAll('.chip').forEach((c) => c.setAttribute('aria-pressed', String(c === b))); draw(); } }, t);
    return b;
  }));
  const draw = () => (cur === 'stock' ? stockTab(box, ctx) : cur === 'replenish' ? replenishTab(box) : cur === 'locations' ? locationsTab(box, ctx) : cur === 'insights' ? insightsTab(box) : countTab(box, ctx));
  mount(el, h('div', { class: 'page-head' }, h('h2', null, '庫存'), h('a', { class: 'btn', href: '#/gifts' }, '贈品領用')), chips, h('div', { style: 'margin-top:16px' }, box));
  draw();
}

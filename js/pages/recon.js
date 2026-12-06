/**
 * 對帳（§21.4、§22）：把「系統預期應收」與「公司實際撥款明細」逐台比對。
 * 流程：開啟對帳（系統預期固定）→ 匯入 CSV（先預覽、分類、再套用）→ 逐台差異與說明 → 確認實收（同時沖銷應收並記錄入帳）
 * → 有差異時由 Owner 選擇處理方式 → 結案。公司給的明細從不被覆寫，調整另記一筆。
 */
import { h, mount, loading, errorState, empty, dialog, toast, confirmDanger, newKey, busy, icon, fmtDateTime } from '../ui.js';
import { api } from '../api.js';
import { financeTabs, ntd, num, formDialog, todayStr, thisMonth, parseCsv, stateBadge, monthPicker } from '../finance-ui.js';

export const title = (q) => (q && q.get && q.get('id') ? '對帳明細' : '對帳');
export const perm = ['finance', 'reconcile'];

const STATE_KIND = { OPEN: 'info', MATCHED: 'ok', DISPUTED: 'bad', ADJUSTED: 'warn', CLOSED: '' };
const ROW_STATUS = { OK: ['ok', '相符'], DIFF: ['bad', '金額不同'], MISSING: ['warn', '尚未收到'], EXTRA: ['warn', '預期外'] };
const MATCH = { MATCHED: ['ok', '已對到訂單'], UNMATCHED: ['warn', '找不到訂單'], DUPLICATE: ['', '重複，略過'], ANOMALY: ['bad', '資料有誤，略過'] };

const GUESS = {
  identifier: /車牌|車號|vin|車身|訂單|單號|order|plate|編號|identifier/i,
  amount: /金額|實收|撥款|獎金|返佣|amount|應付|付款/i,
  ref: /參考|備註|明細|ref|說明|note|批次/i
};

export async function render(el, ctx) {
  const id = ctx.query.get('id');
  if (id) return renderDetail(el, ctx, id);
  const mp = monthPicker(thisMonth(), () => load());
  const box = h('div');
  async function load() {
    mount(box, loading());
    let r;
    try { r = await api('recon.list', { period: mp.value }); } catch (e) { mount(box, errorState(e, load)); return; }
    const open = async (type) => { try { const x = await api('recon.open', { type, period: mp.value }, newKey('ro')); location.hash = '#/recon?id=' + encodeURIComponent((x.recon || x).recon_id); } catch (e) { toast(e.message, 'bad'); } };
    mount(box,
      r.pending.length ? h('section', null, h('h3', null, mp.value + ' 可以開始對帳'), h('div', { class: 'grid cols-1 cols-2-md' }, r.pending.map((p) => h('div', { class: 'card' },
        h('h3', null, p.type_label), h('div', { class: 'big' }, ntd(p.expected)), h('div', { class: 'meta' }, '系統預期（' + p.orders + ' 台）'),
        h('button', { class: 'btn primary', style: 'margin-top:12px', onclick: () => open(p.type) }, '開始對帳'))))) : null,
      h('section', { style: 'margin-top:20px' }, h('h3', null, '對帳紀錄'),
        r.items.length ? h('div', { class: 'list' }, r.items.map((x) => h('a', { class: 'list-item', href: '#/recon?id=' + encodeURIComponent(x.recon_id), style: 'text-decoration:none;color:inherit' },
          h('div', { class: 'grow' }, h('div', { class: 'title' }, x.period + '　' + x.type_label), h('div', { class: 'meta' }, '預期 ' + ntd(x.expected) + (x.actual !== null ? '　實收 ' + ntd(x.actual) : '') + (x.line_count ? '　明細 ' + x.line_count + ' 筆' : ''))),
          x.discrepancy ? h('strong', { class: x.discrepancy < 0 ? 'neg' : null }, (x.discrepancy > 0 ? '+' : '') + ntd(x.discrepancy)) : null, stateBadge(x.state_label, STATE_KIND[x.state])))) : empty('還沒有對帳紀錄')),
      !r.pending.length && !r.items.length ? h('p', { class: 'meta' }, '這個月系統尚未入帳任何獎金或返佣，等訂單簽約／交車後就會出現。') : null);
  }
  mount(el, financeTabs('/recon', ctx.can), h('div', { class: 'page-head' }, h('h2', null, '與公司對帳'), mp.el), h('p', { class: 'meta' }, '系統預期來自成交試算快照與獎金規則；公司實際撥款以你匯入的明細為準，兩邊分開保存。'), box);
  load();
}

async function renderDetail(el, ctx, id) {
  const box = h('div');
  const canClose = ctx.can('finance', 'close');
  let data = null, orderCache = null;

  async function load() {
    mount(box, loading());
    try { data = await api('recon.get', { recon_id: id }); } catch (e) { mount(box, errorState(e, load)); return; }
    draw();
  }
  const act = async (fn) => { try { await fn(); } catch (e) { toast(e.message, 'bad'); } };

  function importFlow() {
    const file = h('input', { type: 'file', accept: '.csv,.txt,.tsv,text/csv', 'aria-label': '選擇 CSV 檔' });
    const area = h('div', { class: 'stack' });
    const dlg = dialog({ title: '匯入公司撥款明細', drawer: true, body: h('div', { class: 'stack' },
      h('p', { class: 'meta' }, '請先把 Excel 另存成 CSV（UTF-8）。檔案只在你的手機／電腦上解析，確認後才會送出。每列至少要有「車牌／車身號碼／訂單編號」其中之一與金額。'),
      h('div', { class: 'field' }, h('label', { for: 'csvf' }, 'CSV 檔'), file), area), actions: [h('button', { class: 'btn ghost', onclick: () => dlg.close() }, '關閉')] });
    file.id = 'csvf';
    file.addEventListener('change', async () => {
      const f = file.files[0]; if (!f) return;
      if (f.size > 1024 * 1024) { mount(area, h('div', { class: 'danger-box' }, '檔案超過 1 MB，請分批匯入')); return; }
      const text = await f.text(); const rows = parseCsv(text);
      if (rows.length < 2) { mount(area, h('div', { class: 'danger-box' }, '檔案沒有資料列')); return; }
      const header = rows[0]; const body = rows.slice(1, 501);
      const pick = (re, skip) => { const i = header.findIndex((c, k) => re.test(c) && k !== skip); return i; };
      const map = { identifier: pick(GUESS.identifier), amount: pick(GUESS.amount), ref: pick(GUESS.ref) };
      if (map.amount < 0) map.amount = header.findIndex((c, k) => k !== map.identifier && body.some((r) => /^[\d,.\s]+$/.test(String(r[k] || '')))) ;
      const sel = (key, label, none) => { const s = h('select', { id: 'map-' + key, 'aria-label': label }, none ? h('option', { value: '-1' }, '（不使用）') : null, header.map((c, i) => h('option', { value: String(i) }, c || '第 ' + (i + 1) + ' 欄')));
        s.value = String(map[key] >= 0 ? map[key] : (none ? -1 : 0)); s.addEventListener('change', () => { map[key] = Number(s.value); }); return h('div', { class: 'field' }, h('label', { for: 'map-' + key }, label), s); };
      const payloadRows = () => body.map((r) => ({ identifier: map.identifier >= 0 ? r[map.identifier] : '', amount: map.amount >= 0 ? r[map.amount] : '', ref: map.ref >= 0 ? r[map.ref] : '' }));
      const preview = h('div'), applyBtn = h('button', { class: 'btn primary', disabled: true }, h('span', { class: 'lbl' }, '套用匯入'));
      const run = h('button', { class: 'btn', onclick: () => act(async () => {
        const r = await api('recon.importPreview', { recon_id: id, rows: payloadRows() });
        mount(preview, h('div', { class: 'stack' }, h('div', { class: 'row wrap' }, Object.entries(r.counts).map(([k, v]) => h('span', { class: 'badge ' + MATCH[k][0] }, MATCH[k][1] + ' ' + v))),
          h('p', null, '可匯入 ', h('strong', null, r.importable_rows + ' 列'), '，合計 ', h('strong', null, ntd(r.importable_amount))),
          h('div', { class: 'table-wrap' }, h('table', null, h('thead', null, h('tr', null, ['列', '辨識', '金額', '結果', '說明'].map((t) => h('th', null, t)))),
            h('tbody', null, r.rows.slice(0, 200).map((x) => h('tr', null, h('td', null, x.index + 2), h('td', null, x.order_no ? x.order_no + '　' + (x.customer || '') : (x.identifier || x.ref || '—')), h('td', { class: 'num' }, x.amount === null ? String(x.raw_amount) : num(x.amount)),
              h('td', null, h('span', { class: 'badge ' + MATCH[x.match_state][0] }, MATCH[x.match_state][1])), h('td', null, x.anomaly || '')))))),
          r.rows.length > 200 ? h('p', { class: 'meta' }, '只顯示前 200 列，套用時會處理全部。') : null));
        applyBtn.disabled = r.importable_rows === 0;
      }) }, '預覽結果');
      applyBtn.addEventListener('click', () => busy(applyBtn, () => act(async () => {
        const r = await api('recon.importApply', { recon_id: id, rows: payloadRows(), filename: f.name.slice(0, 100) }, newKey('ri'));
        const out = r.replayed ? r.data : r; toast('已匯入 ' + out.imported + ' 列，略過 ' + out.skipped + ' 列', 'ok'); dlg.close(); load();
      })));
      mount(area, h('p', { class: 'meta' }, '共 ' + body.length + ' 列資料。請確認欄位對應：'), sel('identifier', '車牌／車號／訂單編號欄', true), sel('amount', '金額欄'), sel('ref', '參考／備註欄（選填）', true), h('div', { class: 'row' }, run, applyBtn), preview);
    });
  }

  function confirmFlow() {
    const d = data, hasLines = d.recon.line_count > 0;
    const diff = hasLines ? d.actual_from_lines - d.recon.expected : null;
    formDialog({ title: '確認公司實收', lead: hasLines ? '依已匯入明細，實收 ' + ntd(d.actual_from_lines) + '，系統預期 ' + ntd(d.recon.expected) + (diff ? '，差 ' + ntd(diff) : '，完全相符') + '。確認後會記錄入帳並沖銷應收。' : '尚未匯入明細，請直接輸入公司實際撥款總額。',
      fields: [
        !hasLines ? { name: 'actual', label: '公司實際撥款總額（元）', type: 'number', min: 0, required: true } : null,
        { name: 'paid_on', label: '公司實際付款日', type: 'date', required: true, value: todayStr() },
        { name: 'method', label: '收款方式', type: 'chips', options: [['TRANSFER', '轉帳'], ['CASH', '現金'], ['OTHER', '其他']], value: 'TRANSFER' },
        { name: 'reference', label: '對帳單／匯款編號（選填）', type: 'text' },
        { name: 'reason', label: '差異原因' + (diff ? '' : '（有差異時必填）'), type: 'textarea', required: !!diff, hint: '例如：公司扣除某車未達標、延後下期撥款、金額誤差等' }
      ].filter(Boolean),
      onSubmit: async (v, key) => {
        await api('recon.confirm', { recon_id: id, actual: hasLines ? undefined : v.actual, paid_on: v.paid_on, method: v.method || undefined, reference: v.reference || undefined, reason: v.reason || undefined }, key);
        toast('已確認', 'ok'); load();
      } });
  }

  function explainFlow(o) {
    formDialog({ title: '差異說明：' + (o.order_no || '—'), lead: '預期 ' + ntd(o.expected) + '，實收 ' + ntd(o.actual) + '。', fields: [{ name: 'reason', label: '原因', type: 'textarea', required: true, value: o.reason }],
      onSubmit: async (v, key) => { await api('recon.explain', { recon_id: id, order_id: o.order_id, reason: v.reason }, key); toast('已記錄', 'ok'); load(); } });
  }

  async function matchFlow(line) {
    const ins = data.recon.type === 'INSURANCE';
    let options;
    if (ins) {
      let r;
      try { r = await api('entity.list', { type: 'insurance', page_size: 50 }); } catch (e) { toast(e.message, 'bad'); return; }
      options = r.items.map((i) => [i.insurance_id, [i.policy_no, i.insurer, i._labels && i._labels.vehicle_id, i.end_date].filter(Boolean).join('　') || i.insurance_id]);
    } else {
      if (!orderCache) { try { orderCache = await api('orders.list', {}); } catch (e) { toast(e.message, 'bad'); return; } }
      options = orderCache.slice(0, 40).map((o) => [o.order_id, o.display_no + '　' + ((o._labels && o._labels.customer_id) || '')]);
    }
    formDialog({ title: ins ? '指定這筆是哪一份保單' : '指定這筆是哪一台', lead: line.identifier + '　' + ntd(line.amount), fields: [{ name: 'order_id', label: ins ? '保單' : '訂單', type: 'chips', required: true, options }],
      onSubmit: async (v, key) => { await api('recon.matchLine', { line_id: line.line_id, order_id: v.order_id }, key); toast('已指定', 'ok'); load(); } });
  }

  function adjustFlow() {
    const diff = data.recon.discrepancy;
    const modes = [diff < 0 ? ['WRITE_OFF', '認列短收（公司不會再補）'] : null, diff > 0 ? ['ACCEPT_EXTRA', '認列多收（視為額外收入）'] : null, ['KEEP_OPEN', '保留差額，等之後補收／更正']].filter(Boolean);
    formDialog({ title: '處理差異 ' + ntd(diff), lead: '只有 Owner 能處理。原本的預期與明細不會被改，系統另記一筆「對帳調整」。', fields: [{ name: 'mode', label: '處理方式', type: 'chips', options: modes, required: true }, { name: 'reason', label: '核准原因', type: 'textarea', required: true }],
      onSubmit: async (v, key) => { await api('recon.adjust', { recon_id: id, mode: v.mode, reason: v.reason }, key); toast('已處理', 'ok'); load(); } });
  }

  function draw() {
    const d = data, r = d.recon;
    const hdr = h('div', { class: 'page-head' }, h('a', { href: '#/recon', class: 'btn ghost' }, '‹ 返回'), h('h2', null, r.period + '　' + r.type_label), stateBadge(r.state_label, STATE_KIND[r.state]));
    mount(box,
      d.stale ? h('div', { class: 'notice warn' }, icon('alert'), '系統預期已變動（目前 ' + ntd(d.expected_now) + '，開啟時 ' + ntd(r.expected) + '）。', h('button', { class: 'btn', onclick: () => act(async () => { await api('recon.refresh', { recon_id: id }, newKey('rr')); toast('已更新系統預期', 'ok'); load(); }) }, '更新系統預期')) : null,
      h('div', { class: 'grid cols-2-sm cols-4' },
        h('div', { class: 'card' }, h('h3', null, '系統預期'), h('div', { class: 'big' }, ntd(r.expected))),
        h('div', { class: 'card' }, h('h3', null, r.actual !== null ? '公司實收' : '已匯入明細'), h('div', { class: 'big' }, ntd(r.actual !== null ? r.actual : d.actual_from_lines)), h('div', { class: 'meta' }, r.line_count + ' 筆明細')),
        h('div', { class: 'card' }, h('h3', null, '差異'), h('div', { class: 'big' }, r.discrepancy !== null ? ntd(r.discrepancy) : (d.actual_from_lines ? ntd(d.actual_from_lines - r.expected) : '—'))),
        h('div', { class: 'card' }, h('h3', null, '尚未沖銷應收'), h('div', { class: 'big' }, d.open_obligations + ' 筆'))),
      r.reason ? h('p', null, h('strong', null, '差異原因：'), r.reason) : null, r.adjustment_note ? h('p', null, h('strong', null, '調整：'), r.adjustment_note) : null,
      h('div', { class: 'row wrap', style: 'margin:12px 0' },
        r.state === 'OPEN' ? [h('button', { class: 'btn', onclick: importFlow }, icon('download'), '匯入明細 CSV'), h('button', { class: 'btn primary', onclick: confirmFlow }, '確認公司實收')] : null,
        d.can_adjust ? h('button', { class: 'btn primary', onclick: adjustFlow }, '處理差異') : r.state === 'DISPUTED' && !canClose ? h('span', { class: 'meta' }, '有差異，需由 Owner 處理') : null,
        d.can_close ? h('button', { class: 'btn', onclick: () => act(async () => { const c = await confirmDanger({ title: '結案', impact: '結案後不能再變更這份對帳。', confirmText: '結案', danger: false }); if (!c.ok) return; await api('recon.close', { recon_id: id }, newKey('rc')); toast('已結案', 'ok'); load(); }) }, '結案') : null),
      h('h3', null, '逐台比對'),
      d.orders.length ? h('div', { class: 'table-wrap' }, h('table', null, h('thead', null, h('tr', null, ['訂單', '客戶／車輛', '系統預期', '公司實收', '差異', '狀態', ''].map((t, i) => h('th', { class: i >= 2 && i <= 4 ? 'num' : null }, t)))),
        h('tbody', null, d.orders.map((o) => h('tr', null, h('td', null, o.order_id ? h('a', { href: (d.recon.type === 'INSURANCE' ? '#/view?type=insurance&id=' : '#/order?id=') + encodeURIComponent(o.order_id) }, o.order_no || '—') : '—'), h('td', null, [o.customer, o.vehicle].filter(Boolean).join('　') || '—'),
          h('td', { class: 'num' }, o.expected === null ? '—' : num(o.expected)), h('td', { class: 'num' }, o.actual === null ? '—' : num(o.actual)), h('td', { class: 'num' + (o.diff < 0 ? ' neg' : '') }, o.diff ? (o.diff > 0 ? '+' : '') + num(o.diff) : '0'),
          h('td', null, h('span', { class: 'badge ' + ROW_STATUS[o.status][0] }, ROW_STATUS[o.status][1]), o.reason ? h('div', { class: 'meta' }, o.reason) : null),
          h('td', null, o.status !== 'OK' && ['OPEN', 'DISPUTED'].includes(r.state) ? h('button', { class: 'btn ghost', onclick: () => explainFlow(o) }, o.reason ? '改說明' : '說明') : null)))))) : empty('尚無資料；匯入公司明細後會逐台比對'),
      d.unmatched.length ? h('section', { style: 'margin-top:20px' }, h('h3', null, '尚未對到訂單的明細'), d.unmatched.map((u) => h('div', { class: 'list-item' }, h('div', { class: 'grow' }, h('div', { class: 'title' }, u.identifier || u.ref || '—'), h('div', { class: 'meta' }, u.anomaly || '')), h('strong', null, ntd(u.amount)),
        r.state === 'OPEN' ? h('button', { class: 'btn', onclick: () => matchFlow(u) }, '指定訂單') : null))) : null);
    box.prepend(hdr);
  }
  mount(el, financeTabs('/recon', ctx.can), box);
  load();
}

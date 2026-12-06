/**
 * 快速建檔三步（§07）：① 誰（姓名、電話，自動檢查重複）② 想要什麼（車型圖卡、來源、預算）③ 下一步（日期捷徑）
 * 每一步都是真實寫入；中途離開，已完成的步驟會保留，之後可在客戶頁補齊。
 * 第一步填到一半離開，姓名與電話會暫存在這台裝置（只存在瀏覽器，不上傳），回來時可繼續。
 * 第三步可勾選「試乘／貸款／保險／舊車換新／贈品」：只會建立追蹤行程（試乘則建立試乘預約），不會建立任何金額或付款。
 */
import { h, mount, toast, newKey, busy } from '../ui.js';
import { api } from '../api.js';
import { dateAfter, wan } from '../forms.js';
import { carPicker } from '../car-visual.js';

export const title = '快速建檔';

export async function render(el) {
  const DRAFT_KEY = 'salesos.quick.draft';
  const loadDraft = () => { try { return JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null') || {}; } catch (e) { return {}; } };
  const saveDraft = (d) => { try { if (d) localStorage.setItem(DRAFT_KEY, JSON.stringify(d)); else localStorage.removeItem(DRAFT_KEY); } catch (e) { /* 無法暫存時略過 */ } };
  const state = { customer: null, step: 1, variant_id: null, variant_label: null, source: null };
  const body = h('div');
  const steps = h('ol', { class: 'steps' });
  const drawSteps = () => mount(steps, ['客戶', '需求', '下一步'].map((t, i) => h('li', { class: state.step === i + 1 ? 'on' : (state.step > i + 1 ? 'done' : '') }, t)));

  function step1() {
    const name = h('input', { id: 'q-name', maxlength: '60', autocomplete: 'off' });
    const phone = h('input', { id: 'q-phone', type: 'tel', inputmode: 'tel', autocomplete: 'off' });
    const draft = loadDraft();
    if (draft.name) name.value = draft.name;
    if (draft.phone) phone.value = draft.phone;
    const persist = () => saveDraft(name.value.trim() || phone.value.trim() ? { name: name.value, phone: phone.value } : null);
    name.addEventListener('input', persist); phone.addEventListener('input', persist);
    const err = h('div', { class: 'err', role: 'alert' });
    const dupBox = h('div');
    const key = newKey('quick-c');
    async function create(confirm) {
      err.textContent = '';
      if (!name.value.trim()) { err.textContent = '請輸入姓名'; name.focus(); return; }
      try {
        const r = await api('entity.create', { type: 'customers', data: { name: name.value.trim(), phone: phone.value.trim() || null }, confirm_duplicate: confirm || undefined }, confirm ? key + '-d' : key);
        state.customer = r.replayed ? r.data : r; saveDraft(null); state.step = 2; draw();
      } catch (e) {
        if (e.code === 'CONFLICT' && e.details && e.details.duplicate) {
          mount(dupBox, h('div', { class: 'danger-box stack' }, h('strong', null, '這個電話已經有客戶'),
            e.details.matches.map((m) => h('div', { class: 'row' }, h('span', { class: 'spacer' }, m.label), h('button', { class: 'btn', onclick: async () => {
              const c = await api('entity.get', { type: 'customers', id: m.id }); state.customer = c; state.step = 2; draw();
            } }, '用這位客戶繼續'))),
            h('button', { class: 'btn ghost', onclick: () => create(true) }, '不是同一人，建立新客戶')));
        } else err.textContent = e.message;
      }
    }
    const next = h('button', { class: 'btn primary block', onclick: () => busy(next, () => create(false)) }, h('span', { class: 'lbl' }, '下一步'));
    return h('div', { class: 'stack' }, h('div', { class: 'field' }, h('label', { for: 'q-name', class: 'req' }, '姓名'), name),
      h('div', { class: 'field' }, h('label', { for: 'q-phone' }, '手機'), phone, h('div', { class: 'hint' }, '有電話系統會自動檢查是否已建檔')), err, dupBox, next);
  }

  function step2() {
    const picked = h('div', { class: 'fk-current' }, '點車型圖片 → 顏色 → 版本');
    const picker = carPicker({}, (st) => { state.variant_id = st.variant_id; state.variant_label = st.variant; state.color = st.color;
      picked.textContent = [st.color, st.variant].filter(Boolean).join('　') || '請點選版本'; });
    const budget = h('input', { id: 'q-budget', type: 'number', inputmode: 'numeric', step: '10000', placeholder: '以「元」輸入，可留空' });
    const bHint = h('span', { class: 'meta' });
    budget.addEventListener('input', () => { bHint.textContent = wan(budget.value); });
    const sources = h('div', { class: 'chips' }, ['來店', '電話', '網路', '轉介紹', '老客戶', '活動'].map((s) => {
      const b = h('button', { type: 'button', class: 'chip', 'aria-pressed': 'false', onclick: () => { state.source = s; sources.querySelectorAll('.chip').forEach((c) => c.setAttribute('aria-pressed', String(c === b))); } }, s);
      return b;
    }));
    const key = newKey('quick-l');
    const next = h('button', { class: 'btn primary block', onclick: () => busy(next, async () => {
      try {
        const data = {};
        if (state.source) data.source = state.source;
        if (budget.value) data.budget = Number(budget.value);
        if (state.variant_id) data.preferred_variant_id = state.variant_id;
        if (state.color) data.preferred_color = state.color;
        if (Object.keys(data).length) {
          const r = await api('entity.update', { type: 'customers', id: state.customer.customer_id, data, expected_row_version: state.customer.row_version }, key + '-c');
          state.customer = r.replayed ? r.data : r;
        }
        if (state.variant_id) await api('entity.create', { type: 'leads', data: { customer_id: state.customer.customer_id, variant_id: state.variant_id, stage: 'NEW', estimated_amount: budget.value ? Number(budget.value) : null } }, key + '-l');
        state.step = 3; draw();
      } catch (e) { toast(e.message, 'bad'); }
    }) }, h('span', { class: 'lbl' }, '下一步'));
    return h('div', { class: 'stack' }, h('p', { class: 'meta' }, state.customer.name + ' 有興趣的車型（可略過）'), picked, picker,
      h('div', { class: 'field' }, h('label', null, '來源'), sources),
      h('div', { class: 'field' }, h('label', { for: 'q-budget' }, '預算'), h('div', { class: 'row' }, budget, bHint)), next,
      h('button', { class: 'btn ghost block', onclick: () => { state.step = 3; draw(); } }, '略過'));
  }

  function step3() {
    let date = dateAfter(1);
    const what = h('input', { id: 'q-next', maxlength: '120', placeholder: '例如：寄報價、約試乘' });
    const dateIn = h('input', { type: 'date', value: date, 'aria-label': '追蹤日期' });
    dateIn.addEventListener('change', () => { date = dateIn.value; });
    const quick = h('div', { class: 'chips' }, [['明天', 1], ['3 天後', 3], ['下週', 7], ['兩週後', 14], ['一個月', 30]].map(([t, d]) => h('button', { type: 'button', class: 'chip', onclick: () => { date = dateAfter(d); dateIn.value = date; } }, t)));
    const TODO = [['testdrive', '預約試乘'], ['loan', '需要貸款'], ['insurance', '需要保險'], ['tradein', '舊車換新'], ['gift', '需要贈品']];
    const picked = new Set();
    const todoBox = h('div', { class: 'chips', role: 'group', 'aria-label': '這位客戶還需要' }, TODO.map(([k, t]) => {
      const b = h('button', { type: 'button', class: 'chip', 'aria-pressed': 'false', onclick: () => { if (picked.has(k)) picked.delete(k); else picked.add(k); b.setAttribute('aria-pressed', String(picked.has(k))); } }, t);
      return b;
    }));
    const key = newKey('quick-n');
    const done = h('button', { class: 'btn primary block', onclick: () => busy(done, async () => {
      try {
        const c = await api('entity.get', { type: 'customers', id: state.customer.customer_id });
        await api('entity.update', { type: 'customers', id: c.customer_id, data: { next_action: what.value.trim() || null, next_action_date: date || null }, expected_row_version: c.row_version }, key);
        for (const [k, t] of TODO) {
          if (!picked.has(k) || !date) continue;
          if (k === 'testdrive') await api('entity.create', { type: 'testdrives', data: Object.assign({ customer_id: c.customer_id, date, state: 'SCHEDULED' }, state.variant_id ? { variant_id: state.variant_id } : {}) }, key + '-' + k);
          else await api('entity.create', { type: 'events', data: { title: t.replace('需要', '') + '追蹤：' + c.name, date, category: '其他', customer_id: c.customer_id, state: 'OPEN' } }, key + '-' + k);
        }
        toast('建檔完成', 'ok');
        location.hash = '#/view?type=customers&id=' + encodeURIComponent(c.customer_id);
      } catch (e) { toast(e.message, 'bad'); }
    }) }, h('span', { class: 'lbl' }, '完成'));
    return h('div', { class: 'stack' }, h('div', { class: 'field' }, h('label', { for: 'q-next' }, '下一步要做什麼'), what),
      h('div', { class: 'field' }, h('label', null, '什麼時候'), quick, dateIn),
      h('div', { class: 'field' }, h('label', null, '這位客戶還需要（選填，會在上面的日期建立追蹤行程）'), todoBox, h('p', { class: 'meta' }, '只建立提醒，不會建立任何金額、貸款核准或付款紀錄。')), done);
  }

  function draw() { drawSteps(); mount(body, state.step === 1 ? step1() : state.step === 2 ? step2() : step3()); }
  mount(el, h('div', { class: 'page-head' }, h('h2', null, '快速建檔')), steps, body);
  draw();
}

/**
 * 客戶 360：等級、標籤、指標、貢獻（內部）、轉介紹與關係、時間軸、合併。
 * 沒有 id 時顯示「客戶整理」：疑似重複、合併紀錄（可還原）、標籤總覽、轉介紹排行、重新分級。
 * 等級與標籤是你自己的個人分類，不代表公司的客戶制度。
 */
import { h, mount, loading, errorState, empty, toast, newKey, busy, icon, dialog, confirmDanger, fmtDateTime } from '../ui.js';
import { api } from '../api.js';
import { ntd, formDialog, stateBadge, todayStr } from '../finance-ui.js';
import { fkPicker } from '../forms.js';

export const title = (q) => (q && q.get && q.get('id') ? '客戶 360' : '客戶整理');
export const perm = ['customers', 'read'];

const TABLE_LABEL = { Leads: '商機', Quotes: '報價', QuoteVersions: '報價版本', SalesOrders: '訂單', Vehicles: '車輛', Interactions: '互動紀錄', Insurance: '保單', ServiceOrders: '售後工單',
  CustomerCare: '關懷', Commitments: '承諾事項', Calendar: '行程', GiftIssues: '贈品領用', Documents: '文件', Loans: '貸款', ReceivablesPayables: '應收應付', Payments: '收付款', TradeIns: '舊車估價' };
const KIND_LABEL = { INTERACTION: '互動', ORDER: '訂單', DELIVERY: '交車', SERVICE: '售後', INSURANCE: '保險', CARE: '關懷' };
const GRADE_TONE = (g) => (g === 'VIP' ? 'ok' : g === '沉睡' ? '' : 'info');

function gradeBadge(g) { return g.value ? h('span', { class: 'badge ' + GRADE_TONE(g.value) }, g.value + (g.manual ? '（手動）' : '')) : h('span', { class: 'badge' }, '未分級'); }

// ───────── 標籤 ─────────
function tagEditor(id, tags, canWrite, reload) {
  const wrap = h('div', { class: 'stack' });
  async function save(next) {
    try { await api('crm.tagSet', { customer_id: id, tags: next }, newKey('tags')); reload(); } catch (e) { toast(e.message, 'bad'); }
  }
  const chips = h('div', { class: 'chips' }, tags.map((t) => h('span', { class: 'badge tag' }, t, canWrite ? h('button', { class: 'tag-x', type: 'button', 'aria-label': '移除標籤 ' + t, onclick: () => save(tags.filter((x) => x !== t)) }, '×') : null)));
  mount(wrap, tags.length ? chips : h('p', { class: 'meta' }, '還沒有標籤。標籤是你自己的分類，例如「愛車族」「換車週期 3 年」。'));
  if (canWrite) {
    const input = h('input', { type: 'text', maxlength: '20', placeholder: '輸入新標籤，按 Enter', 'aria-label': '新增標籤' });
    const quick = h('div', { class: 'chips' });
    const add = (t) => { t = String(t || '').trim(); if (!t || tags.includes(t)) return; save(tags.concat(t)); };
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); add(input.value); } });
    api('crm.tagList', {}).then((r) => mount(quick, r.tags.filter((x) => !tags.includes(x.tag)).slice(0, 10).map((x) => h('button', { type: 'button', class: 'chip sm', onclick: () => add(x.tag) }, x.tag + ' ' + x.count)))).catch(() => {});
    wrap.appendChild(h('div', { class: 'row' }, input, h('button', { class: 'btn sm', type: 'button', onclick: () => add(input.value) }, '加入')));
    wrap.appendChild(quick);
  }
  return wrap;
}

// ───────── 等級 ─────────
async function gradeDialog(id, canWrite, reload) {
  let g;
  try { g = await api('crm.gradeExplain', { customer_id: id }); } catch (e) { toast(e.message, 'bad'); return; }
  const rows = Object.keys(g.metrics).map((k) => h('div', { class: 'list-item' }, h('div', { class: 'grow' }, g.metric_labels[k] || k), h('strong', null, g.metrics[k] === null ? '—' : String(g.metrics[k]))));
  const body = h('div', { class: 'stack' },
    h('div', { class: 'row' }, h('span', { class: 'meta' }, '目前'), gradeBadge({ value: g.current, manual: g.manual }), g.current_reason ? h('span', { class: 'meta' }, g.current_reason) : null),
    h('div', { class: 'row' }, h('span', { class: 'meta' }, '規則建議'), g.suggested ? h('span', { class: 'badge ' + GRADE_TONE(g.suggested) }, g.suggested) : h('span', { class: 'badge' }, '無符合規則'), h('span', { class: 'meta' }, g.suggested_reason || '')),
    h('div', { class: 'list' }, rows), h('p', { class: 'meta' }, g.basis));
  const actions = [h('button', { class: 'btn ghost', onclick: () => d.close() }, '關閉')];
  if (canWrite) {
    actions.unshift(h('button', { class: 'btn', onclick: () => { d.close(); manualGrade(id, g, reload); } }, '手動設定'));
    if (g.manual) actions.unshift(h('button', { class: 'btn', onclick: (e) => busy(e.currentTarget, async () => {
      try { await api('crm.gradeSet', { customer_id: id, grade: null }, newKey('grade')); toast('已改回依規則分級', 'ok'); d.close(); reload(); } catch (x) { toast(x.message, 'bad'); }
    }) }, '改回依規則'));
  }
  const d = dialog({ title: '客戶等級', body, actions });
}
function manualGrade(id, g, reload) {
  formDialog({ title: '手動設定等級', lead: '手動等級不會被重新分級覆蓋；需寫原因，方便日後回頭看。', submitText: '儲存',
    fields: [{ name: 'grade', label: '等級', type: 'text', required: true, value: g.current || g.suggested || '', hint: '最多 20 字，例如 VIP、車主、進行中。' },
      { name: 'reason', label: '原因', type: 'text', required: true }],
    onSubmit: async (v, key) => { await api('crm.gradeSet', { customer_id: id, grade: v.grade, reason: v.reason }, key); toast('已儲存', 'ok'); reload(); } });
}

// ───────── 轉介紹／關係 ─────────
function relationForm(id, name, reload) {
  formDialog({ title: '新增關係', lead: '以「' + name + '」為基準。轉介紹：對方是被這位客戶介紹來的；其他關係不分方向。', submitText: '建立',
    fields: [{ name: 'type', label: '關係', type: 'chips', value: 'REFERRAL', required: true, options: [['REFERRAL', '轉介紹'], ['FAMILY', '家人'], ['COMPANY', '同公司'], ['OTHER', '其他']] },
      { name: 'other', label: '對方客戶', type: 'fk', ref: 'customers', required: true }, { name: 'direction', label: '方向', type: 'chips', value: 'OUT', showIf: (v) => v.type === 'REFERRAL', options: [['OUT', name + ' 介紹了對方'], ['IN', '對方介紹了 ' + name]] },
      { name: 'note', label: '備註', type: 'text' }],
    onSubmit: async (v, key) => {
      const rev = v.type === 'REFERRAL' && v.direction === 'IN';
      await api('crm.referralAdd', { referrer_id: rev ? v.other : id, referred_id: rev ? id : v.other, type: v.type, note: v.note || undefined }, key); toast('已建立', 'ok'); reload();
    } });
}

// ───────── 合併 ─────────
export async function openMerge(keptId, mergedId, onDone) {
  let pv;
  const choices = {};
  const box = h('div', { class: 'stack' }, loading());
  const d = dialog({ title: '合併客戶', body: box, actions: [] });
  async function load() {
    try { pv = await api('crm.mergePreview', { kept_id: keptId, merged_id: mergedId, field_choices: Object.keys(choices).length ? choices : undefined }); } catch (e) { mount(box, errorState(e, load)); return; }
    const reason = h('input', { type: 'text', maxlength: '200', placeholder: '例如：同一人，電話換號後重複建立', 'aria-label': '合併原因' });
    const conflicts = pv.fields.filter((f) => f.conflict);
    const show = (v) => (v === null || v === undefined || v === '' ? '（空）' : String(v));
    const swap = h('button', { class: 'btn ghost sm', type: 'button', onclick: () => { const t = keptId; keptId = mergedId; mergedId = t; Object.keys(choices).forEach((k) => delete choices[k]); mount(box, loading()); load(); } }, '對調（保留另一位）');
    const go = h('button', { class: 'btn primary', onclick: (e) => busy(e.currentTarget, async () => {
      if (reason.value.trim().length < 4) { toast('請填寫合併原因（至少 4 字）', 'bad'); reason.focus(); return; }
      const key = newKey('merge');
      try { await api('crm.merge', { kept_id: keptId, merged_id: mergedId, field_choices: Object.keys(choices).length ? choices : undefined, reason: reason.value.trim(), idempotency_key: key }, key);
        toast('已合併；隨時可在「客戶整理」還原', 'ok'); d.close(); if (onDone) onDone(keptId); } catch (x) { toast(x.message, 'bad'); }
    }) }, '確認合併');
    mount(box,
      h('div', { class: 'row' }, h('div', { class: 'grow' }, h('div', { class: 'meta' }, '保留'), h('strong', null, pv.kept.name + '　' + (pv.kept.display_no || ''))), h('div', { class: 'grow' }, h('div', { class: 'meta' }, '被合併（隱藏）'), h('strong', null, pv.merged.name + '　' + (pv.merged.display_no || ''))), swap),
      conflicts.length ? h('section', null, h('h4', null, '欄位內容不同，請選擇要用哪一邊'), h('div', { class: 'list' }, conflicts.map((f) => h('div', { class: 'list-item', style: 'flex-wrap:wrap' },
        h('div', { class: 'grow' }, h('div', { class: 'title' }, f.label)),
        h('div', { class: 'chips', role: 'group', 'aria-label': f.label }, [['KEEP', '用保留者：' + show(f.kept)], ['MERGED', '用被合併者：' + show(f.merged)]].map(([k, l]) =>
          h('button', { type: 'button', class: 'chip', 'aria-pressed': String((choices[f.field] || f.choice) === k), onclick: (e) => { choices[f.field] = k; e.currentTarget.parentNode.querySelectorAll('.chip').forEach((c) => c.setAttribute('aria-pressed', 'false')); e.currentTarget.setAttribute('aria-pressed', 'true'); } }, l)))))))
        : h('p', { class: 'meta' }, '兩邊的資料沒有衝突；保留者空白的欄位會自動補上被合併者的內容。'),
      h('section', null, h('h4', null, '會改指向保留者的資料'), pv.impact.length ? h('div', { class: 'chips' }, pv.impact.map((i) => h('span', { class: 'badge' }, (TABLE_LABEL[i.table] || i.table) + ' ' + i.count))) : h('p', { class: 'meta' }, '沒有其他關聯資料')),
      pv.tags.merged.length ? h('p', { class: 'meta' }, '標籤會合併：' + pv.tags.merged.join('、')) : null,
      h('div', { class: 'field' }, h('label', { class: 'req' }, '合併原因'), reason), h('p', { class: 'meta' }, pv.note),
      h('div', { class: 'row end' }, h('button', { class: 'btn ghost', onclick: () => d.close() }, '取消'), go));
  }
  load();
}

// ───────── 客戶 360 ─────────
async function profile(el, ctx, id) {
  const reload = () => profile(el, ctx, id);
  mount(el, loading());
  let p;
  try { p = await api('crm.profile', { customer_id: id }); } catch (e) { mount(el, errorState(e, reload)); return; }
  const c = p.customer, canWrite = ctx.can('customers', 'write');
  const inactive = c.retention_state === 'MERGED' || c.retention_state === 'ANONYMIZED';
  const tile = (k, v) => h('div', { class: 'tile' }, h('div', { class: 'tile-v' }, v === null || v === undefined ? '—' : k === 'last_contact_on' ? String(v).slice(0, 10).replace(/-/g, '/') : String(v)), h('div', { class: 'tile-k' }, p.metric_labels[k] || (k === 'last_contact_on' ? '最近聯絡日' : k)));
  mount(el,
    h('a', { class: 'back', href: '#/list?type=customers' }, '← 客戶'),
    h('header', { class: 'entity-hero' },
      h('div', { class: 'row' }, h('h2', { class: 'spacer' }, c.name), h('button', { class: 'linkish', onclick: () => gradeDialog(id, canWrite && !inactive, reload), 'aria-label': '查看等級依據' }, gradeBadge(p.grade))),
      h('p', { class: 'meta' }, [c.display_no, c.phone, c.line_contact].filter(Boolean).join('　')),
      inactive ? h('div', { class: 'notice warn' }, c.retention_state === 'MERGED' ? '這位客戶已合併到另一位客戶。' : '這位客戶已匿名化，個資已清除。') : null,
      h('div', { class: 'row' }, h('a', { class: 'btn', href: '#/view?type=customers&id=' + encodeURIComponent(id) }, '基本資料與文件'),
        canWrite && !inactive ? h('button', { class: 'btn', onclick: () => pickMerge(id, c.name, reload) }, '合併重複客戶') : null,
        h('a', { class: 'btn ghost', href: '#/tradein?customer=' + encodeURIComponent(id) }, '舊車估價'))),
    h('section', { style: 'margin-top:16px' }, h('h3', null, '標籤'), tagEditor(id, p.tags, canWrite && !inactive, reload)),
    h('section', { style: 'margin-top:16px' }, h('h3', null, '關係與指標'), h('div', { class: 'tiles' }, Object.keys(p.metrics).map((k) => tile(k, p.metrics[k])))),
    p.value ? h('section', { style: 'margin-top:16px' }, h('h3', null, '客戶貢獻（內部）'),
      h('dl', { class: 'facts' }, h('dt', null, '收入'), h('dd', null, ntd(p.value.income)), h('dt', null, '成本費用'), h('dd', null, ntd(p.value.expense)), h('dt', null, '關懷花費'), h('dd', null, ntd(p.value.care_cost)),
        h('dt', null, '台數獎金分攤'), h('dd', null, ntd(p.value.bonus_alloc)), h('dt', null, '直接貢獻'), h('dd', { class: p.value.direct_contribution < 0 ? 'neg' : null }, ntd(p.value.direct_contribution)),
        h('dt', null, '轉介紹帶來'), h('dd', null, ntd(p.value.referred_contribution))), h('p', { class: 'meta' }, p.value.basis)) : null,
    h('section', { style: 'margin-top:16px' }, h('div', { class: 'row' }, h('h3', { class: 'spacer' }, '轉介紹與關係'), canWrite && !inactive ? h('button', { class: 'btn ghost sm', onclick: () => relationForm(id, c.name, reload) }, icon('plus'), '新增') : null),
      p.relations.length ? h('div', { class: 'list' }, p.relations.map((r) => h('div', { class: 'list-item' },
        h('div', { class: 'grow' }, h('a', { class: 'title', href: '#/customer360?id=' + encodeURIComponent(r.other_id) }, r.other_name || '客戶'),
          h('div', { class: 'meta' }, r.type_label + (r.type === 'REFERRAL' ? (r.role === 'REFERRER' ? '：我介紹的' : '：介紹我的') : '') + (r.order_no ? '　訂單 ' + r.order_no : '') + (r.referred_on ? '　' + r.referred_on : '') + (r.note ? '　' + r.note : ''))),
        canWrite ? h('button', { class: 'btn ghost sm', onclick: async () => { const x = await confirmDanger({ title: '移除關係', impact: '會移除與 ' + (r.other_name || '') + ' 的「' + r.type_label + '」。', confirmText: '移除', requireReason: true }); if (!x.ok) return;
          try { await api('crm.referralRemove', { relation_id: r.relation_id, reason: x.reason }, newKey('relrm')); toast('已移除', 'ok'); reload(); } catch (e) { toast(e.message, 'bad'); } } }, '移除') : null)))
        : empty('還沒有登錄關係。介紹新客戶的人，建議在這裡連起來，之後可以看轉介紹成果。')),
    p.merged_from.length ? h('section', { style: 'margin-top:16px' }, h('h3', null, '已合併進來的客戶'), h('div', { class: 'list' }, p.merged_from.map((g) => h('div', { class: 'list-item' }, h('div', { class: 'grow' }, g.name), h('span', { class: 'meta' }, fmtDateTime(g.at)))))) : null,
    h('section', { style: 'margin-top:16px' }, h('h3', null, '時間軸'),
      p.timeline.length ? h('ol', { class: 'timeline' }, p.timeline.map((t) => h('li', null, h('span', { class: 'meta' }, String(t.at).slice(0, 10).replace(/-/g, '/')), h('span', { class: 'badge' }, KIND_LABEL[t.kind] || t.kind), h('span', null, t.title)))) : empty('還沒有任何往來紀錄')));
}

function pickMerge(id, name, reload) {
  formDialog({ title: '合併重複客戶', lead: '選出另一筆重複的客戶。下一步會先預覽，不會立刻合併。', submitText: '預覽',
    fields: [{ name: 'other', label: '另一筆客戶', type: 'fk', ref: 'customers', required: true }],
    onSubmit: async (v) => { if (v.other === id) throw new Error('不能選同一位客戶'); openMerge(id, v.other, (kept) => { location.hash = '#/customer360?id=' + encodeURIComponent(kept); reload(); }); } });
}

// ───────── 客戶整理 ─────────
async function organize(el, ctx) {
  const canWrite = ctx.can('customers', 'write');
  const box = h('div', { class: 'stack' });
  async function load() {
    mount(box, loading());
    let dup, merges, tags, refs;
    try { [dup, merges, tags, refs] = await Promise.all([api('crm.duplicates', {}), api('crm.mergeList', {}), api('crm.tagList', {}), api('crm.referralBoard', {})]); } catch (e) { mount(box, errorState(e, load)); return; }
    mount(box,
      h('section', null, h('h3', null, '疑似重複（' + dup.groups.length + '）'), h('p', { class: 'meta' }, '電話或 LINE 相同的客戶。確認是同一人再合併；合併不會刪除資料，可以還原。'),
        dup.groups.length ? dup.groups.map((g) => h('div', { class: 'card' }, h('div', { class: 'meta' }, g.reason), h('div', { class: 'list' }, g.customers.map((c, i) => h('div', { class: 'list-item' },
          h('div', { class: 'grow' }, h('a', { class: 'title', href: '#/customer360?id=' + encodeURIComponent(c.customer_id) }, c.name), h('div', { class: 'meta' }, (c.display_no || '') + (c.last_contact_at ? '　最近聯絡 ' + String(c.last_contact_at).slice(0, 10) : ''))),
          canWrite && i > 0 ? h('button', { class: 'btn sm', onclick: () => openMerge(g.customers[0].customer_id, c.customer_id, load) }, '併入 ' + g.customers[0].name) : null))))) : empty('沒有發現重複的客戶')),
      h('section', null, h('h3', null, '標籤總覽'), tags.tags.length ? h('div', { class: 'chips' }, tags.tags.map((t) => h('button', { class: 'chip', type: 'button', onclick: () => tagMembers(t.tag) }, t.tag + ' ' + t.count))) : empty('還沒有標籤，到客戶 360 頁新增')),
      h('section', null, h('h3', null, '轉介紹成果'), refs.items.length ? h('div', { class: 'list' }, refs.items.map((r) => h('div', { class: 'list-item' },
        h('div', { class: 'grow' }, h('a', { class: 'title', href: '#/customer360?id=' + encodeURIComponent(r.customer_id) }, r.name), h('div', { class: 'meta' }, '介紹 ' + r.referred + ' 位，簽約 ' + r.signed + '，已交車 ' + r.delivered)),
        r.contribution !== undefined ? h('span', { class: 'meta' }, '貢獻 ' + ntd(r.contribution)) : null))) : empty('還沒有轉介紹紀錄')),
      h('section', null, h('h3', null, '合併紀錄'), merges.length ? h('div', { class: 'list' }, merges.map((g) => h('div', { class: 'list-item', style: 'flex-wrap:wrap' },
        h('div', { class: 'grow' }, h('div', { class: 'title' }, g.merged + ' → ' + g.kept), h('div', { class: 'meta' }, fmtDateTime(g.at) + '　' + (g.reason || '') + (g.undone_at ? '　已於 ' + fmtDateTime(g.undone_at) + ' 還原' : ''))),
        canWrite && !g.undone_at ? h('button', { class: 'btn ghost sm', onclick: () => undo(g, load) }, '還原') : stateBadge(g.undone_at ? '已還原' : '', '')))) : empty('還沒有合併過')),
      canWrite ? h('section', null, h('h3', null, '重新分級'), h('p', { class: 'meta' }, '依「客戶與商機規則」的分級規則重新計算全部客戶；手動設定的等級預設不覆蓋。'),
        h('button', { class: 'btn', onclick: (e) => busy(e.currentTarget, async () => { try { const r = await api('crm.regradeAll', {}, newKey('regrade')); toast(`已重新分級：變動 ${r.changed}、不變 ${r.unchanged}、手動保留 ${r.skipped_manual}`, 'ok'); load(); } catch (x) { toast(x.message, 'bad'); } }) }, '重新分級全部客戶'),
        h('a', { class: 'btn ghost', href: '#/settings-crm' }, '調整分級規則')) : null);
  }
  mount(el, h('div', { class: 'page-head' }, h('h2', null, '客戶整理')), box);
  load();
}

async function tagMembers(tag) {
  let r;
  try { r = await api('crm.byTag', { tag }); } catch (e) { toast(e.message, 'bad'); return; }
  const d = dialog({ title: '標籤：' + r.tag, body: r.items.length ? h('div', { class: 'list' }, r.items.map((c) => h('a', { class: 'list-item entity-row', href: '#/customer360?id=' + encodeURIComponent(c.customer_id), onclick: () => d.close(), style: 'text-decoration:none;color:inherit' },
    h('div', { class: 'grow' }, h('div', { class: 'title' }, c.name), h('div', { class: 'meta' }, c.display_no || '')), c.grade ? h('span', { class: 'badge' }, c.grade) : null))) : empty('沒有客戶'),
    actions: [h('button', { class: 'btn ghost', onclick: () => d.close() }, '關閉')] });
}

function undo(g, reload) {
  formDialog({ title: '還原合併', lead: g.merged + ' 會恢復為獨立客戶，原本改指向的資料還原；合併後又被修改過的資料維持現狀。', submitText: '還原',
    fields: [{ name: 'reason', label: '還原原因', type: 'text', required: true }],
    onSubmit: async (v, key) => { const r = await api('crm.unmerge', { merge_id: g.merge_id, reason: v.reason, idempotency_key: key }, key); toast('已還原' + (r.note ? '；' + r.note : ''), 'ok'); reload(); } });
}

export async function render(el, ctx) {
  const id = ctx.query.get('id');
  if (id) return profile(el, ctx, id);
  return organize(el, ctx);
}

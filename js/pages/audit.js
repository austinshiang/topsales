/**
 * 操作紀錄中心（規格 §32.2）：篩選、分頁、前後差異、匯出（需重新驗證）。
 * 手機：卡片＋可展開；電腦：表格＋右側 drawer。
 */
import { h, mount, icon, loading, errorState, toast, dialog, fmtDateTime, empty, badgeForState, downloadBlob, isMobile, busy } from '../ui.js';
import { api } from '../api.js';

export const title = '操作紀錄';
export const perm = ['audit', 'read'];

const SOURCES = ['', 'WEB_DESKTOP', 'WEB_MOBILE', 'LIFF', 'LINE_BOT', 'SYSTEM', 'IMPORT', 'RESTORE'];
const RESULTS = ['', 'SUCCESS', 'DENIED', 'FAILED'];
const fmtVal = (v) => (v === null || v === undefined ? '（空）' : typeof v === 'object' ? JSON.stringify(v) : String(v));

function detail(a) {
  const keys = [...new Set(Object.keys(a.before_diff || {}).concat(Object.keys(a.after_diff || {})))];
  dialog({ title: a.action, drawer: true, body: h('div', { class: 'stack' },
    h('p', { class: 'meta' }, `${fmtDateTime(a.occurred_at)}｜${a.alias_snapshot || a.actor_id}（${a.role_snapshot || '—'}）｜${a.source}`),
    h('p', null, '資料：', a.entity_type || '—', ' ', a.entity_id || ''), h('p', null, '結果：', badgeForState(a.result === 'SUCCESS' ? 'SUCCESS' : a.result), a.error_code ? ' ' + a.error_code : ''),
    a.reason ? h('p', null, '原因：' + a.reason) : null,
    keys.length ? h('div', { class: 'diff' }, h('div', { class: 'k' }, '欄位'), h('div', { class: 'k' }, '修改前'), h('div', { class: 'k' }, '修改後'),
      keys.map((k) => [h('div', { class: 'k' }, k), h('div', { class: 'old' }, fmtVal((a.before_diff || {})[k])), h('div', { class: 'new' }, fmtVal((a.after_diff || {})[k]))])) : h('p', { class: 'meta' }, '無欄位差異'),
    h('p', { class: 'meta' }, 'request_id：' + (a.request_id || '—')), h('p', { class: 'meta' }, 'operation_id：' + (a.operation_id || '—')),
    a.operation_id ? h('a', { href: '#/audit?operation_id=' + encodeURIComponent(a.operation_id) }, '查看同一操作的所有紀錄') : null) });
}

export async function render(el, ctx) {
  const q = ctx.query;
  const f = { actor_id: q.get('actor_id') || '', action: q.get('action') || '', entity_type: q.get('entity_type') || '', entity_id: q.get('entity_id') || '',
    result: q.get('result') || '', source: q.get('source') || '', from: q.get('from') || '', to: q.get('to') || '', operation_id: q.get('operation_id') || '' };
  let page = 1;
  const listBox = h('div');
  const input = (k, label, type) => { const i = h('input', { id: 'f-' + k, type: type || 'text', value: f[k] }); i.addEventListener('change', () => { f[k] = i.value.trim(); page = 1; load(); }); return h('div', { class: 'field' }, h('label', { for: 'f-' + k }, label), i); };
  const select = (k, label, opts) => { const s = h('select', { id: 'f-' + k }, opts.map((o) => h('option', { value: o, selected: o === f[k] || null }, o || '全部'))); s.addEventListener('change', () => { f[k] = s.value; page = 1; load(); }); return h('div', { class: 'field' }, h('label', { for: 'f-' + k }, label), s); };

  async function load() {
    mount(listBox, loading());
    const payload = { page, page_size: 50 };
    Object.keys(f).forEach((k) => { if (f[k]) payload[k] = (k === 'from' || k === 'to') ? new Date(f[k] + (k === 'to' ? 'T23:59:59+08:00' : 'T00:00:00+08:00')).toISOString() : f[k]; });
    let r;
    try { r = await api('audit.query', payload); } catch (e) { mount(listBox, errorState(e, load)); return; }
    if (!r.items.length) { mount(listBox, empty('沒有符合條件的紀錄')); return; }
    const pager = h('div', { class: 'row', style: 'margin-top:12px' }, h('span', { class: 'meta spacer' }, `共 ${r.total} 筆，第 ${r.page} 頁`),
      h('button', { class: 'btn', disabled: page <= 1 || null, onclick: () => { page--; load(); } }, '上一頁'),
      h('button', { class: 'btn', disabled: page * r.page_size >= r.total || null, onclick: () => { page++; load(); } }, '下一頁'));
    if (isMobile()) {
      mount(listBox, h('div', { class: 'list' }, r.items.map((a) => h('button', { class: 'list-item', style: 'text-align:left;font:inherit;cursor:pointer;width:100%', onclick: () => detail(a) },
        h('div', { class: 'grow' }, h('div', { class: 'title' }, a.action, ' ', a.result !== 'SUCCESS' ? badgeForState(a.result) : null),
          h('div', { class: 'meta' }, fmtDateTime(a.occurred_at), '｜', a.alias_snapshot || a.actor_id), h('div', { class: 'meta' }, (a.entity_type || '') + ' ' + (a.entity_id || '')))))), pager);
    } else {
      mount(listBox, h('div', { class: 'table-wrap' }, h('table', null,
        h('thead', null, h('tr', null, ['時間', '操作者', '角色', '來源', '動作', '資料', '結果', ''].map((t) => h('th', null, t)))),
        h('tbody', null, r.items.map((a) => h('tr', null, h('td', null, fmtDateTime(a.occurred_at)), h('td', null, a.alias_snapshot || a.actor_id), h('td', null, a.role_snapshot || '—'),
          h('td', null, a.source), h('td', null, a.action), h('td', null, (a.entity_type || '') + ' ' + (a.entity_id || '')),
          h('td', null, a.result === 'SUCCESS' ? '成功' : badgeForState(a.result)), h('td', null, h('button', { class: 'btn', onclick: () => detail(a) }, '詳情'))))))), pager);
    }
  }

  const exportBtn = h('button', { class: 'btn', onclick: () => busy(exportBtn, async () => {
    try {
      const payload = {}; ['actor_id', 'action', 'entity_type', 'entity_id', 'result', 'source'].forEach((k) => { if (f[k]) payload[k] = f[k]; });
      const r = await api('audit.export', payload);
      downloadBlob(r.filename, r.mime, r.content);
      toast('已匯出（此匯出已記錄）', 'ok');
    } catch (e) { if (e.code !== 'REAUTH_REQUIRED') toast(e.message, 'bad'); }
  }) }, icon('download'), h('span', { class: 'lbl' }, '匯出 CSV'));

  mount(el,
    h('div', { class: 'page-head' }, h('h2', null, '操作紀錄'), ctx.can('audit', 'export') ? exportBtn : null),
    h('details', { open: isMobile() ? null : true, class: 'card' }, h('summary', null, '篩選條件'),
      h('div', { class: 'grid cols-2 cols-4', style: 'margin-top:12px' },
        input('actor_id', '帳號 ID'), input('action', '動作'), input('entity_type', '資料類型'), input('entity_id', '資料 ID'),
        select('result', '結果', RESULTS), select('source', '來源', SOURCES), input('from', '起日', 'date'), input('to', '迄日', 'date'))),
    h('div', { style: 'margin-top:16px' }, listBox),
    h('p', { class: 'meta' }, '操作紀錄由後端附加、無修改或刪除 API；雜湊鏈可偵測直接編輯工作表的竄改（擁有者仍可直接編輯 Sheets，故為「可偵測」而非「不可竄改」）。'));
  load();
}

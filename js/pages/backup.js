/**
 * 備份與救援中心（規格 §33）。所有危險操作：顯示影響範圍 → 原因 → 重新驗證 → 後端再檢查。
 */
import { h, mount, icon, loading, errorState, toast, dialog, confirmDanger, fmtDateTime, fmtNum, empty, badgeForState, downloadBlob, newKey, busy } from '../ui.js';
import { api } from '../api.js';

export const title = '備份救援';
export const perm = ['backup', 'read'];

const KIND = { FULL: '完整', INCREMENTAL: '增量', PRE_OP: '操作前快照', MANUAL: '手動完整', ENTITY: '單筆' };
const ACTION_LABEL = { ADD: '新增', RESTORE_DELETED: '還原已刪除', CONFLICT: '衝突（需選擇）', SKIP: '相同略過', REVERSAL_REQUIRED: '需以沖銷處理', CREATED_AFTER_BACKUP_KEEP: '備份後新增（保留）', FIELD_RESTORE: '欄位回復', SKIP_SYSTEM: '系統表略過' };

function createDialog(reload) {
  let kind = 'FULL';
  const reason = h('input', { id: 'bk-reason', maxlength: '200', placeholder: '例如：批次匯入前' });
  const key = newKey('backup');
  const btn = h('button', { class: 'btn primary', onclick: () => busy(btn, async () => {
    try {
      const r = await api('backup.create', { kind, reason: reason.value.trim() || undefined, idempotency_key: key }, key);
      toast(r.state === 'RUNNING' ? '備份進行中，附件將由排程續跑' : '備份完成：' + (r.state === 'VERIFIED' ? '已驗證' : r.state), r.state === 'VERIFIED' ? 'ok' : '');
      d.close(); reload();
    } catch (e) { toast(e.message, 'bad'); }
  }) }, h('span', { class: 'lbl' }, '開始備份'));
  const kinds = h('div', { class: 'chips' }, [['FULL', '完整（含附件副本）'], ['INCREMENTAL', '增量（附件只複製變更）']].map(([v, l]) => {
    const b = h('button', { class: 'chip', type: 'button', 'aria-pressed': String(v === kind), onclick: () => { kind = v; kinds.querySelectorAll('.chip').forEach((c) => c.setAttribute('aria-pressed', String(c === b))); } }, l);
    return b;
  }));
  const d = dialog({ title: '建立備份', body: h('div', { class: 'stack' }, kinds,
    h('div', { class: 'field' }, h('label', { for: 'bk-reason' }, '原因（選填）'), reason),
    h('p', { class: 'meta' }, '資料一律完整快照；救援包不含有效登入、邀請 token 與 API 密鑰。附件量大時會分批完成。')),
  actions: [h('button', { class: 'btn ghost', onclick: () => d.close() }, '取消'), btn] });
}

function scopeDialog(b, reload) {
  let type = 'ENTITY';
  const entityType = h('select', { id: 'rs-et' }, [['Vehicles', '車輛'], ['Customers', '客戶'], ['SalesOrders', '訂單'], ['Quotes', '報價'], ['PurchaseOrders', '採購單'], ['GiftIssues', '贈品領用'], ['ServiceOrders', '工單']].map(([v, l]) => h('option', { value: v }, l)));
  const entityId = h('input', { id: 'rs-id', placeholder: '永久 ID，例如 VEH_…' });
  const table = h('input', { id: 'rs-t', placeholder: '工作表名稱，例如 Vehicles' });
  const ids = h('textarea', { id: 'rs-ids', placeholder: '每行一個 ID（最多 500）' });
  const opId = h('input', { id: 'rs-op', placeholder: 'operation_id，可在操作紀錄詳情找到' });
  const panes = {
    ENTITY: h('div', { class: 'grid cols-2' }, h('div', { class: 'field' }, h('label', { for: 'rs-et' }, '資料類型'), entityType), h('div', { class: 'field' }, h('label', { for: 'rs-id' }, 'ID'), entityId)),
    ROWS: h('div', { class: 'stack' }, h('div', { class: 'field' }, h('label', { for: 'rs-t' }, '工作表'), table), h('div', { class: 'field' }, h('label', { for: 'rs-ids' }, 'ID 清單'), ids)),
    OPERATION: h('div', { class: 'field' }, h('label', { for: 'rs-op' }, 'operation_id'), opId),
    FULL: h('div', { class: 'notice warn' }, '完整復原會建立新的 Spreadsheet 與新的私有 Drive 根目錄，不覆寫目前系統；驗證成功後需另外核准切換。')
  };
  const paneBox = h('div', null, panes[type]);
  const types = h('div', { class: 'chips' }, [['ENTITY', '單一車輛／客戶'], ['ROWS', '指定資料列'], ['OPERATION', '批次回復'], ['FULL', '完整資料庫']].map(([v, l]) => {
    const btn = h('button', { class: 'chip', type: 'button', 'aria-pressed': String(v === type), onclick: () => { type = v; types.querySelectorAll('.chip').forEach((c) => c.setAttribute('aria-pressed', String(c === btn))); mount(paneBox, panes[v]); } }, l);
    return btn;
  }));
  const key = newKey('preview');
  const go = h('button', { class: 'btn primary', onclick: () => busy(go, async () => {
    let scope;
    if (type === 'ENTITY') scope = { type, entity_type: entityType.value, entity_id: entityId.value.trim() };
    else if (type === 'ROWS') scope = { type, table: table.value.trim(), ids: ids.value.split(/\s+/).map((s) => s.trim()).filter(Boolean) };
    else if (type === 'OPERATION') scope = { type, operation_id: opId.value.trim() };
    else scope = { type: 'FULL' };
    try { const r = await api('restore.preview', { backup_id: b.backup_id, scope }, key); d.close(); previewDialog(r.replayed ? r.data : r, reload); }
    catch (e) { toast(e.message, 'bad'); }
  }) }, h('span', { class: 'lbl' }, '產生預覽（不改資料）'));
  const d = dialog({ title: '從備份復原：' + fmtDateTime(b.created_at), body: h('div', { class: 'stack' }, types, paneBox,
    h('p', { class: 'meta' }, '預覽（dry-run）只比較差異，不會改動任何資料。')), actions: [h('button', { class: 'btn ghost', onclick: () => d.close() }, '取消'), go] });
}

function previewDialog(r, reload) {
  const resolutions = {};
  const isFull = r.scope.type === 'FULL';
  const body = h('div', { class: 'stack' });
  if (isFull) {
    const rows = Object.entries(r.summary).filter(([, s]) => s.backup_rows || s.current_rows);
    body.append(h('div', { class: 'notice warn' }, r.note),
      h('div', { class: 'table-wrap' }, h('table', null, h('thead', null, h('tr', null, ['工作表', '備份列數', '目前列數', '僅在備份', '僅在目前', '內容不同'].map((t) => h('th', null, t)))),
        h('tbody', null, rows.map(([t, s]) => h('tr', null, h('td', null, t), h('td', { class: 'num' }, fmtNum(s.backup_rows)), h('td', { class: 'num' }, fmtNum(s.current_rows)),
          h('td', { class: 'num' }, fmtNum(s.only_in_backup)), h('td', { class: 'num' }, fmtNum(s.only_in_current)), h('td', { class: 'num' }, fmtNum(s.differ))))))));
  } else {
    body.append(h('div', { class: 'chips' }, Object.entries(r.summary).map(([k, v]) => h('span', { class: 'badge ' + (k === 'CONFLICT' || k === 'REVERSAL_REQUIRED' ? 'warn' : 'info') }, `${ACTION_LABEL[k] || k}：${v}`))));
    if (r.attachments && r.attachments.length) body.append(h('div', { class: 'notice' }, `將由備份副本重建 ${r.attachments.length} 個附件（產生新的 Drive 檔案 ID 並更新索引）`));
    body.append(h('div', { class: 'list' }, r.rows.filter((x) => x.action !== 'SKIP').map((x) => {
      const keys = [...new Set(Object.keys(x.current || {}).concat(Object.keys(x.backup || {})))];
      const item = h('div', { class: 'list-item', style: 'flex-direction:column' },
        h('div', { class: 'row' }, h('strong', null, x.table + '：' + x.id), h('span', { class: 'badge ' + (x.action === 'CONFLICT' ? 'warn' : 'info') }, ACTION_LABEL[x.action] || x.action)),
        keys.length ? h('div', { class: 'diff' }, keys.map((k) => [h('div', { class: 'k' }, k), h('div', { class: 'old' }, '目前：' + JSON.stringify((x.current || {})[k] ?? null)), h('div', { class: 'new' }, '備份：' + JSON.stringify((x.backup || {})[k] ?? null))])) : null);
      if (x.action === 'CONFLICT') {
        const sel = h('select', { 'aria-label': '衝突處理' }, h('option', { value: 'keep_current' }, '保留目前（預設）'), h('option', { value: 'use_backup' }, '改用備份值'));
        sel.addEventListener('change', () => { resolutions[x.key] = sel.value; });
        item.append(h('div', { class: 'field' }, h('label', null, '處理方式'), sel));
      }
      return item;
    })));
  }
  const exec = h('button', { class: 'btn danger', onclick: async () => {
    const c = await confirmDanger({ title: '執行復原', impact: isFull ? '將建立新的資料庫與私有資料夾並驗證；目前系統不受影響，切換需另外核准。' : '將依預覽套用變更；執行前會自動建立目前狀態的救援快照。財務與庫存資料不會被覆寫。', confirmText: '執行', requireReason: true });
    if (!c.ok) return;
    try {
      const res = await api('restore.execute', { restore_id: r.restore_id, reason: c.reason, resolutions: Object.keys(resolutions).length ? resolutions : undefined });
      d.close();
      toast(isFull ? `完整復原狀態：${res.state}` : '復原已套用', res.state === 'FAILED' ? 'bad' : 'ok');
      reload();
    } catch (e) { if (e.code !== 'REAUTH_REQUIRED') toast(e.message, 'bad'); }
  } }, '執行復原');
  const d = dialog({ title: '復原預覽', drawer: true, body, actions: [h('button', { class: 'btn ghost', onclick: () => d.close() }, '關閉'), exec] });
}

async function download(b) {
  try {
    if (!b.rescue_parts) { const r = await api('backup.rescuePackage', { backup_id: b.backup_id }); toast(`已建立救援包（${r.parts} 卷）`, 'ok'); b.rescue_parts = r.parts; }
    for (let p = 1; p <= b.rescue_parts; p++) {
      const r = await api('backup.download', { backup_id: b.backup_id, part: p });
      downloadBlob(r.filename, r.mime, r.base64, true);
    }
  } catch (e) { if (e.code !== 'REAUTH_REQUIRED') toast(e.message, 'bad'); }
}

async function openLink(b) {
  try { const r = await api('backup.privateLink', { backup_id: b.backup_id }); window.open(r.url, '_blank', 'noopener,noreferrer'); toast(r.note); }
  catch (e) { toast(e.message, 'bad'); }
}

function backupItem(b, reload, canRestore) {
  const vr = b.verify_report || {};
  return h('div', { class: 'list-item', style: 'flex-direction:column' },
    h('div', { class: 'row', style: 'width:100%' }, h('strong', null, KIND[b.kind] || b.kind), badgeForState(b.state), h('span', { class: 'meta spacer' }, fmtDateTime(b.created_at)), h('span', { class: 'meta' }, b.trigger === 'SCHEDULE' ? '排程' : '手動')),
    h('div', { class: 'meta' }, `附件 ${b.attachment_done || 0}/${b.attachment_total || 0}`, b.attachment_missing ? `（缺 ${b.attachment_missing}）` : '', b.reason ? '｜' + b.reason : '', b.parent_backup_id ? '｜增量自 ' + b.parent_backup_id : ''),
    vr.errors && vr.errors.length ? h('div', { class: 'danger-box' }, vr.errors.slice(0, 3).join('；')) : null,
    vr.warnings && vr.warnings.length ? h('div', { class: 'notice warn' }, vr.warnings.join('；')) : null,
    b.state === 'PRUNED' ? null : h('div', { class: 'row' },
      h('button', { class: 'btn', onclick: async (e) => { await busy(e.currentTarget, async () => { try { const r = await api('backup.validate', { backup_id: b.backup_id }); toast(r.ok ? '驗證通過' : '驗證失敗：' + r.errors[0], r.ok ? 'ok' : 'bad'); reload(); } catch (x) { toast(x.message, 'bad'); } }); } }, '驗證'),
      h('button', { class: 'btn', onclick: () => openLink(b) }, '私有資料夾'),
      h('button', { class: 'btn', onclick: () => download(b) }, icon('download'), '救援包'),
      canRestore && ['VERIFIED', 'SUCCESS', 'PARTIAL'].includes(b.state) ? h('button', { class: 'btn primary', onclick: () => scopeDialog(b, reload) }, '復原…') : null));
}

function restoreItem(j, reload) {
  const v = j.verification;
  return h('div', { class: 'list-item', style: 'flex-direction:column' },
    h('div', { class: 'row', style: 'width:100%' }, h('strong', null, j.scope.type), badgeForState(j.state), h('span', { class: 'meta spacer' }, fmtDateTime(j.created_at))),
    h('div', { class: 'meta' }, '備份 ', j.backup_id, j.reason ? '｜' + j.reason : '', j.progress ? `｜附件 ${j.progress.done}/${j.progress.total}` : ''),
    v && !v.ok ? h('div', { class: 'danger-box' }, '驗證失敗：' + v.errors.slice(0, 3).join('；')) : null,
    j.state === 'VERIFIED' && j.scope.type === 'FULL' ? h('button', { class: 'btn danger', onclick: async () => {
      const c = await confirmDanger({ title: '切換到復原後的資料庫', impact: '系統進入維護模式並切換到新資料庫；所有人需重新登入；備份後的稽核紀錄會匯入新庫。可再切回。', confirmText: '切換', requireReason: true });
      if (!c.ok) return;
      try { await api('restore.switchover', { restore_id: j.restore_id, reason: c.reason }); toast('已切換，請重新登入', 'ok'); setTimeout(() => location.reload(), 1200); } catch (e) { if (e.code !== 'REAUTH_REQUIRED') toast(e.message, 'bad'); }
    } }, '核准切換') : null,
    j.state === 'SWITCHED' ? h('button', { class: 'btn', onclick: async () => {
      const c = await confirmDanger({ title: '切回先前資料庫', impact: '系統設定將指回切換前的 Spreadsheet 與資料夾。', confirmText: '切回', requireReason: true });
      if (!c.ok) return;
      try { await api('restore.rollbackSwitch', { restore_id: j.restore_id, reason: c.reason }); toast('已切回', 'ok'); setTimeout(() => location.reload(), 1200); } catch (e) { if (e.code !== 'REAUTH_REQUIRED') toast(e.message, 'bad'); }
    } }, '切回先前資料庫') : null);
}

function systemTools(reload) {
  const integrity = h('button', { class: 'btn', onclick: () => busy(integrity, async () => {
    try {
      const r = await api('system.integrity');
      dialog({ title: '完整性檢查', drawer: true, body: h('div', { class: 'stack' },
        h('p', null, `異常數：${r.problem_count}`, r.problem_count ? '' : '（全部通過）'),
        ...[['孤兒 ID', r.orphans], ['重複唯一鍵', r.duplicates], ['未提交／需人工操作', r.pending_operations], ['庫存', r.inventory], ['付款分配', r.payments], ['獎金分攤', r.bonus]]
          .map(([t, list]) => h('div', null, h('strong', null, `${t}：${list.length}`), list.length ? h('pre', { class: 'code' }, JSON.stringify(list.slice(0, 20), null, 1)) : null)),
        h('div', null, h('strong', null, '稽核雜湊鏈：'), r.audit_chain.ok ? '正常' : `發現 ${r.audit_chain.breaks.length} 處斷點`)) });
    } catch (e) { toast(e.message, 'bad'); }
  }) }, h('span', { class: 'lbl' }, '完整性檢查'));
  const triggers = h('button', { class: 'btn', onclick: () => busy(triggers, async () => {
    try { const r = await api('system.installTriggers'); toast(r.created.length ? '已建立排程：' + r.created.join('、') : '排程已存在', 'ok'); } catch (e) { toast(e.message, 'bad'); }
  }) }, h('span', { class: 'lbl' }, '安裝／檢查排程'));
  const maint = h('button', { class: 'btn', onclick: async () => {
    const health = await api('system.health');
    const c = await confirmDanger({ title: health.maintenance ? '結束維護模式' : '進入維護模式', impact: health.maintenance ? '恢復寫入、通知與排程。' : '暫停所有寫入、通知與排程（讀取仍可用）。', confirmText: '確認', requireReason: true, danger: !health.maintenance });
    if (!c.ok) return;
    try { await api('system.maintenance', { on: !health.maintenance, reason: c.reason }); toast('已更新', 'ok'); reload(); } catch (e) { if (e.code !== 'REAUTH_REQUIRED') toast(e.message, 'bad'); }
  } }, '維護模式');
  return h('div', { class: 'row' }, integrity, triggers, maint);
}

export async function render(el, ctx) {
  const reload = () => render(el, ctx);
  mount(el, loading());
  const canRestore = ctx.can('backup', 'restore');
  let backups, jobs = [];
  try { backups = await api('backup.list'); if (canRestore) jobs = await api('restore.list'); } catch (e) { mount(el, errorState(e, reload)); return; }
  const lastOk = backups.find((b) => b.state === 'VERIFIED');
  mount(el,
    h('div', { class: 'page-head' }, h('h2', null, '備份與救援中心'), ctx.can('backup', 'create') ? h('button', { class: 'btn primary', onclick: () => createDialog(reload) }, icon('plus'), '立即備份') : null),
    h('div', { class: 'grid cols-2-sm cols-3' },
      h('div', { class: 'card' }, h('h3', null, '最近可驗證復原點'), h('div', { class: 'big', style: 'font-size:18px' }, lastOk ? fmtDateTime(lastOk.snapshot_at || lastOk.created_at) : '無'), lastOk ? null : h('div', { class: 'meta', style: 'color:var(--c-loss)' }, '尚無已驗證備份')),
      h('div', { class: 'card' }, h('h3', null, '備份份數'), h('div', { class: 'big' }, String(backups.filter((b) => b.state !== 'PRUNED').length))),
      h('div', { class: 'card' }, h('h3', null, '系統工具'), systemTools(reload))),
    h('div', { class: 'notice', style: 'margin-top:12px' }, '目標：RPO 24 小時、RTO 4 小時為設計與演練目標，不代表已保證。異地獨立副本需另以獨立 Google 帳號定期下載救援包保存（見 docs/RESCUE.md）。'),
    h('div', { class: 'split', style: 'margin-top:16px' },
      h('section', null, h('h3', null, '備份'), h('div', { class: 'list' }, backups.length ? backups.map((b) => backupItem(b, reload, canRestore)) : empty('尚無備份'))),
      canRestore ? h('section', null, h('h3', null, '復原作業'), h('div', { class: 'list' }, jobs.length ? jobs.map((j) => restoreItem(j, reload)) : empty('尚無復原作業'))) : null));
}

/**
 * 月結／關帳（§21.8）：關帳前先預覽數字與提醒；關帳會先做救援快照、保存當時數字、凍結該月預算；
 * 之後的更正以新分錄轉列到第一個未關帳月份，不改寫已關帳月份。重開需 Owner 與原因，重新關帳會產生新版本。
 */
import { h, mount, loading, errorState, empty, dialog, toast, confirmDanger, newKey, busy, icon, fmtDateTime } from '../ui.js';
import { api } from '../api.js';
import { financeTabs, ntd, num, stateBadge, warnList, formDialog } from '../finance-ui.js';

export const title = '月結';
export const perm = ['finance', 'read'];

export async function render(el, ctx) {
  const box = h('div');
  let status = null;

  async function load() {
    mount(box, loading());
    try { status = await api('closing.status', {}); } catch (e) { mount(box, errorState(e, load)); return; }
    mount(box,
      status.periods.some((p) => p.overdue_close) ? h('div', { class: 'notice warn' }, icon('alert'), '有已結束的月份還沒關帳：' + status.periods.filter((p) => p.overdue_close).map((p) => p.period).join('、')) : null,
      h('div', { class: 'list' }, status.periods.map((p) => h('button', { class: 'list-item', type: 'button', onclick: () => openPeriod(p.period) },
        h('div', { class: 'grow' }, h('div', { class: 'title' }, p.period + (p.current ? '（本月）' : '')), h('div', { class: 'meta' }, p.ledger_rows + ' 筆帳務' + (p.closed_at ? '　關帳於 ' + fmtDateTime(p.closed_at) + (p.closed_by ? '　' + p.closed_by : '') : ''))),
        p.version > 1 ? h('span', { class: 'meta' }, '第 ' + p.version + ' 版') : null,
        stateBadge(p.state === 'CLOSED' ? '已關帳' : p.state === 'REOPENED' ? '已重開' : p.overdue_close ? '待關帳' : '進行中', p.state === 'CLOSED' ? 'ok' : p.overdue_close ? 'warn' : '')))));
  }

  async function openPeriod(period) {
    let d;
    try { d = await api('closing.preview', { period }); } catch (e) { toast(e.message, 'bad'); return; }
    const f = d.snapshot.figures, closed = d.state === 'CLOSED';
    const doClose = async (confirmWarnings) => {
      const r = await api('closing.close', { period, confirm_warnings: confirmWarnings || undefined, idempotency_key: newKey('cl') });
      const out = r.replayed ? r.data : r;
      toast(period + ' 已關帳' + (out.budget && out.budget.frozen ? '，凍結 ' + out.budget.frozen + ' 筆預算' : ''), 'ok'); dlg.close(); load();
    };
    const closeBtn = h('button', { class: 'btn primary' }, h('span', { class: 'lbl' }, '關帳 ' + period));
    closeBtn.addEventListener('click', () => busy(closeBtn, async () => {
      try {
        if (d.warnings.length) {
          const c = await confirmDanger({ title: '仍有 ' + d.warnings.length + ' 項提醒', impact: d.warnings.map((w) => '• ' + w.text).join('\n') + '\n\n確定要在這些提醒未處理的情況下關帳嗎？', confirmText: '仍要關帳', danger: false });
          if (!c.ok) return; await doClose(true);
        } else {
          const c = await confirmDanger({ title: '關帳 ' + period, impact: '會先自動建立一份救援快照，保存這個月的數字，並凍結該月預算。之後若要更正，需由 Owner 重開，或以新分錄轉列到下個未關帳月份。', confirmText: '關帳', danger: false });
          if (!c.ok) return; await doClose(false);
        }
      } catch (e) { toast(e.message, 'bad'); }
    }));
    const dlg = dialog({ title: period + (closed ? '　已關帳（第 ' + d.version + ' 版）' : '　關帳前預覽'), drawer: true, body: h('div', { class: 'stack' },
      closed ? h('p', { class: 'meta' }, '以下為關帳當時保存的數字，不會再隨資料變動。') : h('p', { class: 'meta' }, '以下為目前即時數字，關帳後會固定下來。'),
      h('dl', { class: 'facts' },
        h('dt', null, '收入'), h('dd', null, ntd(f.income) + '（已確認 ' + ntd(f.income_confirmed) + '，預估 ' + ntd(f.income_estimated) + '）'), h('dt', null, '費用'), h('dd', null, ntd(f.expense)),
        h('dt', null, '淨利'), h('dd', null, h('strong', null, ntd(f.net))), h('dt', null, '代收代付（不入損益）'), h('dd', null, ntd(f.pass_through)),
        h('dt', null, '交車台數'), h('dd', null, num(d.snapshot.delivered_units) + ' 台'), h('dt', null, '帳務筆數'), h('dd', null, num(f.ledger_rows)),
        h('dt', null, '當時未結應收'), h('dd', null, ntd(d.snapshot.open_items.receivable)), h('dt', null, '當時未結應付'), h('dd', null, ntd(d.snapshot.open_items.payable))),
      Object.keys(f.expense_by_category).length ? h('div', null, h('h3', null, '費用分類'), Object.entries(f.expense_by_category).map(([k, v]) => h('div', { class: 'list-item' }, h('span', { class: 'grow' }, k.replace(/^MANUAL:/, '')), ntd(v)))) : null,
      !closed && d.warnings.length ? h('div', null, h('h3', null, '關帳前提醒'), warnList(d.warnings)) : null,
      d.history.length ? h('div', null, h('h3', null, '版本紀錄'), d.history.map((x) => h('div', { class: 'list-item' }, h('div', { class: 'grow' }, h('div', { class: 'title' }, '第 ' + x.version + ' 版　' + (x.state === 'CLOSED' ? '已關帳' : '已重開')), h('div', { class: 'meta' }, (x.closed_at ? '關帳 ' + fmtDateTime(x.closed_at) : '') + (x.reopened_at ? '　重開 ' + fmtDateTime(x.reopened_at) + '：' + (x.reopen_reason || '') : ''))), x.backup_id ? h('span', { class: 'meta' }, '快照 ' + x.backup_id.slice(-6)) : null))) : null,
      d.snapshot.note ? h('p', { class: 'meta' }, d.snapshot.note) : null,
      h('div', { class: 'row wrap' },
        d.can_close && !closed ? closeBtn : null,
        d.can_close && closed ? h('button', { class: 'btn', onclick: () => { dlg.close(); formDialog({ title: '重開 ' + period, lead: '重開會先建立救援快照；重新關帳會成為新版本，舊版本保留。', fields: [{ name: 'reason', label: '重開原因（至少 6 字）', type: 'textarea', required: true }],
          onSubmit: async (v) => { await api('closing.reopen', { period, reason: v.reason, idempotency_key: newKey('ro') }); toast(period + ' 已重開', 'ok'); load(); } }); } }, '重開') : null,
        !d.can_close ? h('span', { class: 'meta' }, '關帳與重開需由 Owner 執行') : null)),
    actions: [h('button', { class: 'btn ghost', onclick: () => dlg.close() }, '關閉')] });
  }

  mount(el, financeTabs('/closing', ctx.can), h('div', { class: 'page-head' }, h('h2', null, '月結')), h('p', { class: 'meta' }, '關帳後，該月的數字、預算與對帳結果就固定下來；之後發現的更正會以新分錄記到下一個未關帳月份，並註明原屬月份。'), box);
  load();
}

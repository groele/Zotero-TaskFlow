/**
 * Zotero TaskFlow - ItemPane DOM View Module
 * Handles CSS style injection, DOM element factories, headers, progress bars, quick creation, and action grids.
 */

import { LiteratureWorkflow } from '../literatureWorkflow';
import { serializeLiteratureItem } from '../utils';
import { addAbortableListener } from '../lifecycle';
import type { ItemPaneState, TaskFlowHostLike, ZoteroItemLike } from '../types/models';

declare let Zotero: any;

export const HTML_NS = 'http://www.w3.org/1999/xhtml';

export function createEl(doc: Document, tag: string, className = '', text: string | null = null): any {
  const el = doc.createElementNS ? doc.createElementNS(HTML_NS, tag) : doc.createElement(tag);
  if (className) el.className = className;
  if (text !== null && text !== undefined) el.textContent = text;
  return el;
}

export function ensureItemPaneStyles(doc: Document): void {
  if (!doc) return;
  if (doc.getElementById('todolist-itempane-styles')) return;
  try {
    const style = doc.createElementNS ? doc.createElementNS(HTML_NS, 'style') : doc.createElement('style');
    style.id = 'todolist-itempane-styles';
    style.textContent = `
      item-pane-custom-section[data-pane*="todolist-item-pane"],
      item-pane-custom-section[data-pane*="todolist-item-pane"] > collapsible-section,
      item-pane-custom-section[data-pane*="todolist-item-pane"] [data-type="body"] { min-width:0; max-width:100%; box-sizing:border-box; }
      item-pane-sidenav .btn[data-pane*="todolist-item-pane"] { width:28px !important; height:28px !important; min-width:28px !important; padding:4px !important; overflow:hidden !important; font-size:0 !important; line-height:0 !important; color:transparent !important; white-space:nowrap !important; }
      .td-pane-wrap { --td-line:color-mix(in srgb,currentColor 13%,transparent); --td-surface:color-mix(in srgb,currentColor 2.5%,transparent); --td-hover:color-mix(in srgb,currentColor 5.5%,transparent); display:flex; flex-direction:column; gap:10px; contain:inline-size; width:100%; min-width:0; max-width:100%; box-sizing:border-box; padding:6px 2px 12px; font:inherit; color:var(--fill-primary,CanvasText); color-scheme:inherit; line-height:1.5; }
      .td-pane-wrap * { box-sizing:border-box; }
      .td-pane-wrap :is(button,input,select,summary) { font:inherit; color:inherit; min-width:0; max-width:100%; }
      .td-pane-wrap button { cursor:pointer; transition:background-color 140ms ease, border-color 140ms ease, color 140ms ease; }
      .td-pane-wrap button:disabled { opacity:.5; cursor:default; }
      .td-pane-wrap :is(button,input,select,summary):focus-visible { outline:2px solid var(--color-accent,Highlight); outline-offset:2px; }
      .td-pane-wrap :is(.td-header-card,.td-header-top) { display:flex; gap:8px; }
      .td-pane-wrap .td-header-card { flex-direction:column; gap:6px; padding:8px 10px; border:1px solid var(--td-line); border-radius:7px; background:var(--td-surface); }
      .td-pane-wrap .td-header-top { align-items:center; justify-content:space-between; }
      .td-pane-wrap .td-status-badge { display:inline-flex; align-items:center; gap:6px; font-weight:600; font-size:.95em; }
      .td-pane-wrap .td-status-badge::before { content:""; width:7px; height:7px; border-radius:50%; flex:0 0 auto; background:var(--fill-secondary,GrayText); }
      .td-pane-wrap .td-status-active::before { background:var(--td-blue); }
      .td-pane-wrap .td-status-done::before { background:var(--td-green); }
      .td-pane-wrap :is(.td-progress-pct,.td-add-hint,.td-empty-desc) { color:var(--fill-secondary,GrayText); font-size:.9em; }
      .td-pane-wrap .td-progress-track { height:4px; border-radius:999px; overflow:hidden; background:var(--td-line); }
      .td-pane-wrap .td-progress-fill { height:100%; border-radius:999px; background:var(--td-blue); transition:width 220ms ease; }
      .td-pane-wrap :is(.td-add-reading,.td-btn-milestone-primary,.td-action-btn) { border:1px solid var(--td-line); border-radius:6px; background:var(--td-surface); padding:6px 10px; white-space:normal; overflow-wrap:anywhere; }
      .td-pane-wrap .td-add-reading { width:100%; font-weight:500; }
      .td-pane-wrap button:hover:not(:disabled) { background:var(--td-hover); }
      .td-pane-wrap .td-quick-box { display:flex; align-items:center; gap:6px; padding:4px 5px; border:1px solid var(--td-line); border-radius:6px; background:var(--material-background,Field); transition:border-color 140ms ease, box-shadow 140ms ease; }
      .td-pane-wrap .td-quick-box:focus-within { border-color:var(--td-blue); box-shadow:0 0 0 2px color-mix(in srgb,var(--td-blue) 22%,transparent); }
      .td-pane-wrap .td-prio-select { flex:0 0 auto; padding:3px 4px; border:0; border-inline-end:1px solid var(--td-line); background:transparent; }
      .td-pane-wrap .td-quick-input { flex:1 1 0; width:0; padding:4px; border:0; background:transparent; color:var(--fill-primary,CanvasText); }
      .td-pane-wrap .td-quick-input::placeholder { color:var(--fill-secondary,GrayText); }
      .td-pane-wrap .td-quick-submit { flex:0 0 auto; width:auto; min-width:44px; height:26px; padding:0 9px; border:1px solid color-mix(in srgb, currentColor 18%, transparent); border-radius:5px; font-size:12.5px; white-space:nowrap; }
      .td-pane-wrap .td-reading-profile { display:flex; align-items:center; gap:8px; color:var(--fill-secondary,GrayText); font-size:.9em; }
      .td-pane-wrap .td-reading-profile select { flex:1; padding:4px 7px; border:1px solid var(--td-line); border-radius:5px; background:var(--material-background,Field); color:var(--fill-primary,CanvasText); }
      .td-pane-wrap .td-empty-card { display:flex; flex-direction:column; align-items:flex-start; gap:6px; padding:12px; border:1px dashed var(--td-line); border-radius:7px; background:var(--td-surface); }
      .td-pane-wrap .td-empty-title { font-weight:600; }
      .td-pane-wrap .td-btn-milestone-primary { align-self:stretch; width:100%; height:auto; min-height:34px; margin:4px 0 0; padding:7px 10px; font-weight:500; }
      .td-pane-wrap .td-task-list { display:flex; flex-direction:column; gap:6px; min-width:0; }
      .td-pane-wrap .td-task-card { display:flex; flex-direction:column; gap:6px; min-width:0; padding:9px 10px; border:1px solid var(--td-line); border-radius:7px; background:var(--td-surface); transition:border-color 140ms ease, background-color 140ms ease; }
      .td-pane-wrap .td-task-card:hover { border-color:color-mix(in srgb,currentColor 22%,transparent); }
      .td-pane-wrap .td-task-row { display:flex; align-items:flex-start; gap:7px; min-width:0; }
      .td-pane-wrap .td-prio-dot { width:5px; height:5px; margin-top:7px; border-radius:50%; flex-shrink:0; background:var(--fill-secondary,GrayText); }
      .td-pane-wrap .td-prio-high { background:var(--color-red,#c43b3b); }
      .td-pane-wrap .td-prio-low { opacity:.45; }
      .td-pane-wrap .td-checkbox { flex:0 0 auto; width:15px; height:15px; margin:3px 0 0; accent-color:var(--td-blue); }
      .td-pane-wrap .td-task-title { flex:1 1 0; min-width:0; height:auto; min-height:0; max-height:none; margin:0; text-align:start; padding:0; border:0; background:transparent; white-space:normal; overflow-wrap:anywhere; line-height:1.5; font-weight:500; }
      .td-pane-wrap .td-task-delete { flex:0 0 auto; display:inline-flex; align-items:center; justify-content:center; height:24px; margin:-2px 0 0 2px; padding:0 7px; border:1px solid transparent; border-radius:5px; color:var(--fill-secondary,GrayText); background:transparent; font-size:.84em; }
      .td-pane-wrap .td-task-delete:hover:not(:disabled) { color:var(--color-red,#c43b3b); border-color:color-mix(in srgb,var(--color-red,#c43b3b) 32%,transparent); background:color-mix(in srgb,var(--color-red,#c43b3b) 10%,transparent); }
      .td-pane-wrap .is-done { text-decoration:line-through; color:var(--fill-secondary,GrayText); font-weight:400; }
      .td-pane-wrap .td-task-locate { flex:0 0 auto; padding:2px 6px; font-size:.84em; color:var(--fill-secondary,GrayText); background:transparent; border:1px solid transparent; border-radius:4px; }
      .td-pane-wrap .td-task-controls { display:flex; flex-wrap:wrap; align-items:center; gap:4px 6px; padding-inline-start:26px; color:var(--fill-secondary,GrayText); font-size:.84em; }
      .td-pane-wrap :is(.td-task-controls button,.td-reschedule summary,.td-subtask-toggle) { border:1px solid transparent; border-radius:4px; background:transparent; padding:2px 6px; font:inherit; cursor:pointer; }
      .td-pane-wrap .td-badge-date { line-height:1.5; padding-inline:2px; }
      .td-pane-wrap .td-badge-date.is-overdue { color:var(--color-red,#c43b3b); font-weight:500; }
      .td-pane-wrap .td-reschedule[open] { flex-basis:100%; }
      .td-pane-wrap .td-subtask-list { display:flex; flex-direction:column; gap:5px; margin:2px 0 0 26px; padding-inline-start:10px; border-inline-start:2px solid var(--td-line); }
      .td-pane-wrap .td-subtask-item { display:flex; align-items:flex-start; gap:7px; font-size:.9em; }
      .td-pane-wrap .td-subtask-title { flex:1; min-width:0; overflow-wrap:anywhere; }
      .td-pane-wrap .td-fallback-task-list { display:flex; flex-direction:column; gap:4px; }
      .td-pane-wrap { --td-blue:light-dark(#245ac7,#9bbcff); --td-green:light-dark(#1e7e55,#7ed6a7); --td-amber:light-dark(#9a6700,#e8c26b); }
      .td-pane-wrap :is(.td-add-reading,.td-btn-milestone-primary) {
        color:var(--td-blue);
        background:color-mix(in srgb,var(--td-blue) 8%,transparent);
        border:1px solid color-mix(in srgb,var(--td-blue) 26%,transparent);
      }
      .td-pane-wrap :is(.td-add-reading,.td-btn-milestone-primary):hover:not(:disabled) {
        background:color-mix(in srgb,var(--td-blue) 14%,transparent);
        border-color:color-mix(in srgb,var(--td-blue) 40%,transparent);
      }
      .td-pane-wrap :is(.td-task-edit,.td-task-pdf,.td-task-locate,.td-task-timer):hover:not(:disabled),
      .td-pane-wrap .td-reschedule summary:hover {
        color:var(--fill-primary,CanvasText);
        background:var(--td-hover);
        border-color:var(--td-line);
      }
      .td-pane-wrap .td-task-timer.is-running { color:var(--td-green); background:color-mix(in srgb,var(--td-green) 11%,transparent); border-color:color-mix(in srgb,var(--td-green) 32%,transparent); font-weight:600; }
      .td-pane-wrap .td-study-time-chip { font-size:.82em; padding:1px 6px; border-radius:999px; color:var(--td-blue); background:color-mix(in srgb,var(--td-blue) 10%,transparent); font-weight:500; }
      .td-pane-wrap .td-subtask-quick-input { width:100%; margin-top:2px; padding:3px 6px; border:1px dashed var(--td-line); border-radius:4px; background:transparent; font-size:.86em; color:var(--fill-primary,CanvasText); }
      .td-pane-wrap .td-subtask-quick-input:focus { border-style:solid; border-color:var(--td-blue); background:var(--material-background,Field); outline:none; }
      .td-pane-wrap .td-quick-label { display:block; margin:2px 0 -4px; font-weight:600; font-size:.92em; color:var(--fill-secondary,GrayText); }
      .td-pane-wrap .td-quick-box button.td-quick-submit,
      .td-pane-wrap button.td-quick-submit {
        flex:0 0 auto !important; width:auto !important; min-width:44px !important; height:26px !important;
        line-height:24px !important; padding:0 9px !important; font-size:12.5px !important; font-weight:500 !important;
        white-space:nowrap !important; overflow:visible !important; text-overflow:clip !important;
        display:inline-flex !important; align-items:center !important; justify-content:center !important;
        color:var(--td-blue) !important;
        background:color-mix(in srgb, var(--td-blue) 9%, transparent) !important;
        border:1px solid color-mix(in srgb, var(--td-blue) 26%, transparent) !important;
        border-radius:5px !important;
      }
      .td-pane-wrap .td-quick-box button.td-quick-submit:hover:not(:disabled),
      .td-pane-wrap button.td-quick-submit:hover:not(:disabled) {
        background:color-mix(in srgb, var(--td-blue) 16%, transparent) !important;
        border-color:color-mix(in srgb, var(--td-blue) 40%, transparent) !important;
      }
      .td-pane-wrap button.td-quick-submit:disabled { opacity:.5 !important; }
      .td-pane-wrap .td-action-grid { display:grid !important; grid-template-columns:repeat(2,minmax(0,1fr)) !important; gap:6px !important; padding-top:10px !important; border-top:1px solid var(--td-line) !important; }
      .td-pane-wrap .td-action-btn { padding:6px 8px !important; text-align:center !important; font-size:12.5px !important; font-weight:500 !important; color:var(--fill-primary,CanvasText) !important; background:var(--td-surface) !important; border:1px solid var(--td-line) !important; grid-column:auto !important; }
      .td-pane-wrap .td-action-btn:hover:not(:disabled) { background:var(--td-hover) !important; border-color:color-mix(in srgb,currentColor 24%,transparent) !important; }
      .td-pane-wrap .td-action-btn-pdf { grid-column:auto !important; }
      .td-pane-wrap .td-action-btn-milestones-row { grid-column:1 / -1 !important; width:100% !important; text-align:center !important; }
    `;
    (doc.head || doc.documentElement || doc.body).appendChild(style);
  } catch (e) {
    Zotero.logError?.('[TaskFlow] Failed to inject itemPane styles: ' + e);
  }
}

export function formatStudyDuration(ms: number): string {
  if (!ms || ms < 60000) return ms >= 1000 ? `${Math.floor(ms / 1000)}s` : '';
  const mins = Math.round(ms / 60000);
  if (mins < 60) return `${mins}m`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m ? `${h}h ${m}m` : `${h}h`;
}

export function renderHeaderCard(
  doc: Document,
  total: number,
  done: number,
  pct: number,
  showProgressBar: boolean,
  totalStudyMs: number = 0
): any {
  const headerCard = createEl(doc, 'div', 'td-header-card');
  const headerTop = createEl(doc, 'div', 'td-header-top');

  let statusText = '暂无待办';
  let badgeClass = 'td-status-badge td-status-empty';
  if (total > 0) {
    if (done === total) {
      statusText = `研读已完成 (${done}/${total})`;
      badgeClass = 'td-status-badge td-status-done';
    } else {
      statusText = `研读进行中 (${done}/${total})`;
      badgeClass = 'td-status-badge td-status-active';
    }
  }
  const statusBadge = createEl(doc, 'span', badgeClass, statusText);
  headerTop.appendChild(statusBadge);

  const studyLabel = formatStudyDuration(totalStudyMs);
  if (studyLabel) {
    const studyChip = createEl(doc, 'span', 'td-study-time-chip', `⏱ ${studyLabel}`);
    studyChip.title = `本文献累计专注研读时长：${studyLabel}`;
    headerTop.appendChild(studyChip);
  }

  if (total > 0) {
    const pctSpan = createEl(doc, 'span', 'td-progress-pct', `${pct}%`);
    headerTop.appendChild(pctSpan);
  }
  headerCard.appendChild(headerTop);

  if (total > 0 && showProgressBar) {
    const track = createEl(doc, 'div', 'td-progress-track');
    track.setAttribute('role', 'progressbar');
    track.setAttribute('data-l10n-id', 'taskflow-item-pane-progress');
    track.setAttribute('aria-valuemin', '0');
    track.setAttribute('aria-valuemax', String(total));
    track.setAttribute('aria-valuenow', String(done));
    const fill = createEl(doc, 'div', 'td-progress-fill');
    fill.style.width = `${pct}%`;
    track.appendChild(fill);
    headerCard.appendChild(track);
  }
  return headerCard;
}

export function renderActionGrid(
  doc: Document,
  target: ZoteroItemLike,
  total: number,
  host: TaskFlowHostLike,
  state: ItemPaneState | undefined,
  profileSelect: HTMLSelectElement,
  signal?: AbortSignal
): HTMLElement {
  const actionGrid = createEl(doc, 'div', 'td-action-grid');

  const btnOpenBoard = createEl(doc, 'button', 'td-action-btn td-action-workspace', '待办看板') as HTMLButtonElement;
  btnOpenBoard.type = 'button';
  btnOpenBoard.title = '在主标签页中打开 TaskFlow 任务看板';
  btnOpenBoard.setAttribute('data-l10n-id', 'taskflow-item-pane-btn-board');
  addAbortableListener(
    btnOpenBoard,
    'click',
    () => {
      host.openTaskFlow({ mode: 'filter_item', itemKey: target.key }, Zotero.getMainWindow?.() || null);
    },
    undefined,
    signal
  );
  actionGrid.appendChild(btnOpenBoard);

  const btnSubwin = createEl(doc, 'button', 'td-action-btn td-action-workspace', '伴读窗口') as HTMLButtonElement;
  btnSubwin.type = 'button';
  btnSubwin.title = '打开轻量伴读窗口，适合与 PDF 左右分屏对照';
  btnSubwin.setAttribute('data-l10n-id', 'taskflow-item-pane-btn-subwindow');
  addAbortableListener(
    btnSubwin,
    'click',
    () => {
      host.openStandaloneWindow({ mode: 'filter_item', itemKey: target.key }, Zotero.getMainWindow?.() || null, 'subwindow');
    },
    undefined,
    signal
  );
  actionGrid.appendChild(btnSubwin);

  const btnSyncNote = createEl(doc, 'button', 'td-action-btn td-action-notes', '同步子笔记') as HTMLButtonElement;
  btnSyncNote.type = 'button';
  btnSyncNote.title = '将本文献的所有研读待办同步导出为文献子笔记 (云端)';
  btnSyncNote.setAttribute('data-l10n-id', 'taskflow-item-pane-btn-sync-note');
  const isReadOnly = typeof target.isEditable === 'function' && !target.isEditable();
  if (isReadOnly) {
    btnSyncNote.disabled = true;
    btnSyncNote.title = '只读文献无法同步子笔记';
  }
  addAbortableListener(
    btnSyncNote,
    'click',
    async () => {
      if (btnSyncNote.disabled) return;
      btnSyncNote.disabled = true;
      const prevText = btnSyncNote.textContent;
      btnSyncNote.textContent = '同步中...';
      try {
        const note = await host.syncTasksToChildNote(target.id || target);
        if (note) {
          btnSyncNote.textContent = '已同步 ✓';
          host.showNotice('同步成功', '已更新文献子笔记研读清单');
        } else {
          btnSyncNote.textContent = prevText;
          host.showNotice('跳过同步', '只读条目或未找到任务清单，跳过同步');
        }
      } finally {
        btnSyncNote.disabled = false;
      }
    },
    undefined,
    signal
  );
  actionGrid.appendChild(btnSyncNote);

  const meta = serializeLiteratureItem(target);
  if (meta?.pdfUri) {
    const btnPdf = createEl(doc, 'button', 'td-action-btn td-action-btn-pdf', '打开 PDF') as HTMLButtonElement;
    btnPdf.type = 'button';
    btnPdf.title = '在 Zotero 内置阅读器中打开该文献的 PDF 全文';
    btnPdf.setAttribute('data-l10n-id', 'taskflow-item-pane-btn-open-pdf');
    addAbortableListener(
      btnPdf,
      'click',
      () => {
        void host.openPdfAttachment(target);
      },
      undefined,
      signal
    );
    actionGrid.appendChild(btnPdf);
  }

  if (total > 0) {
    const btnMilestones = createEl(
      doc,
      'button',
      'td-action-btn td-action-reading td-action-btn-milestones-row',
      '追加精读清单'
    ) as HTMLButtonElement;
    btnMilestones.type = 'button';
    btnMilestones.title = '按当前研读模板为本文献追加生成 5 项精读里程碑待办';
    btnMilestones.setAttribute('data-l10n-id', 'taskflow-item-pane-btn-milestones');
    addAbortableListener(
      btnMilestones,
      'click',
      async () => {
        if (btnMilestones.disabled) return;
        btnMilestones.disabled = true;
        try {
          await host.createReadingMilestones(target, Zotero.getMainWindow?.() || null, profileSelect.value);
          state?.refresh?.();
        } finally {
          btnMilestones.disabled = false;
        }
      },
      undefined,
      signal
    );
    actionGrid.appendChild(btnMilestones);
  }

  return actionGrid;
}

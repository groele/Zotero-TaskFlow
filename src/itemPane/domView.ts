/**
 * Zotero TaskFlow - ItemPane DOM View Module
 * Handles CSS style injection, DOM element factories, headers, progress bars, quick creation, and action grids.
 */

import { LiteratureWorkflow } from '../literatureWorkflow';
import { serializeLiteratureItem } from '../utils';
import { addAbortableListener } from '../lifecycle';
import { ITEM_PANE_CSS } from './styles';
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
    style.textContent = ITEM_PANE_CSS;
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
  if (studyLabel || total > 0) {
    const metrics = createEl(doc, 'span', 'td-header-metrics');
    if (studyLabel) {
      const studyChip = createEl(doc, 'span', 'td-study-time-chip', `⏱ ${studyLabel}`);
      studyChip.title = `本文献累计专注研读时长：${studyLabel}`;
      metrics.appendChild(studyChip);
    }
    if (total > 0) {
      const pctSpan = createEl(doc, 'span', 'td-progress-pct', `${pct}%`);
      metrics.appendChild(pctSpan);
    }
    headerTop.appendChild(metrics);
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

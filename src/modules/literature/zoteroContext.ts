/**
 * Zotero TaskFlow - Deep Zotero Context, Reader & Citation Service
 */

import { getLiteratureItem, resolveItemReference, serializeLiteratureItem } from '../../utils';
import { addAbortableListener, setAbortableTimeout } from '../../lifecycle';
import type { ActiveZoteroContext, TaskFlowHostLike, TaskRecord, ZoteroItemLike } from '../../types/models';

interface ReaderLike {
  itemID?: number | string;
  getSelectedText?: () => Promise<string>;
  _iframeWindow?: Window & { PDFViewerApplication?: { page?: number } };
  _internalReader?: { _state?: { primaryViewState?: { pageIndex?: number } } };
  state?: { pageIndex?: number };
}

export async function getRichActiveContext(
  host: TaskFlowHostLike,
  win: Window | null = null
): Promise<ActiveZoteroContext> {
  const mainWin = win || Zotero.getMainWindow?.() || null;
  const tabs = mainWin?.Zotero_Tabs || (typeof Zotero_Tabs !== 'undefined' ? Zotero_Tabs : null);
  const isReader = Boolean(tabs?.selectedTab?.type === 'reader');

  let reader: ReaderLike | null = null;
  let attachmentItem: ZoteroItemLike | null = null;
  let pageNum: number | null = null;
  let selectedText = '';
  let pdfUri: string | null = null;
  let attachmentKey: string | null = null;

  if (isReader && tabs?.selectedTab) {
    try {
      reader = (Zotero.Reader?.getByTabID?.(tabs.selectedTab.id) as ReaderLike | null) || null;
      const itemID = reader?.itemID || tabs.selectedTab.data?.itemID;
      if (itemID) {
        attachmentItem = Zotero.Items?.get?.(itemID) || null;
      }
      if (typeof reader?._internalReader?._state?.primaryViewState?.pageIndex === 'number') {
        pageNum = Math.max(1, reader._internalReader._state.primaryViewState.pageIndex + 1);
      } else if (typeof reader?.state?.pageIndex === 'number') {
        pageNum = Math.max(1, reader.state.pageIndex + 1);
      } else if (typeof reader?._iframeWindow?.PDFViewerApplication?.page === 'number') {
        pageNum = Math.max(1, reader._iframeWindow.PDFViewerApplication.page);
      }
      if (reader && typeof reader.getSelectedText === 'function') {
        selectedText = String((await reader.getSelectedText()) || '').trim().slice(0, 300);
      } else if (reader?._iframeWindow?.getSelection) {
        selectedText = String(reader._iframeWindow.getSelection()?.toString() || '').trim().slice(0, 300);
      }
    } catch (_) {}
  }

  const rawActive = attachmentItem ? getLiteratureItem(attachmentItem) : host.getCurrentActiveItem(mainWin);
  const serialized = rawActive && !rawActive.deleted ? serializeLiteratureItem(rawActive) : null;

  if (serialized && attachmentItem && attachmentItem.key) {
    attachmentKey = attachmentItem.key;
    const groupID = Zotero.Libraries?.get?.(attachmentItem.libraryID)?.groupID;
    const basePdf = groupID
      ? `zotero://open-pdf/groups/${groupID}/items/${attachmentItem.key}`
      : `zotero://open-pdf/library/items/${attachmentItem.key}`;
    pdfUri = pageNum ? `${basePdf}?page=${pageNum}` : basePdf;
    serialized.pdfUri = pdfUri;
  } else if (serialized) {
    pdfUri = serialized.pdfUri;
  }

  if (serialized && rawActive) {
    try {
      const doi = typeof rawActive.getField === 'function' ? rawActive.getField('DOI') : '';
      if (doi) serialized.doi = doi;
      const colIds = (rawActive as ZoteroItemLike & { getCollections?: () => Array<number | string> }).getCollections?.() || [];
      serialized.collections = colIds
        .map((cid) => Zotero.Collections?.get?.(cid))
        .filter((col): col is { id: number | string; key: string; name: string } => Boolean(col && col.name))
        .map((col) => ({ id: col.id, key: col.key, name: col.name }));
    } catch (_) {}
  }

  const taskSummary = { total: 0, completed: 0, pending: 0 };
  if (serialized) {
    try {
      const data = host._cachedData || (await host.loadData());
      const userLib = Zotero.Libraries?.userLibraryID || 1;
      const linked = (data.tasks || []).filter(
        (t: TaskRecord) => t.zoteroItemKey === serialized.key && (t.zoteroLibraryID || userLib) === serialized.libraryID
      );
      taskSummary.total = linked.length;
      taskSummary.completed = linked.filter((t: TaskRecord) => t.completed).length;
      taskSummary.pending = taskSummary.total - taskSummary.completed;
    } catch (_) {}
  }

  return {
    item: serialized,
    isReader,
    pageNum,
    selectedText,
    pdfUri,
    attachmentKey,
    taskSummary
  };
}

export async function formatItemCitation(
  reference: unknown,
  libraryID?: unknown,
  style: 'text' | 'bibtex' | 'markdown' = 'text'
): Promise<string> {
  const raw = resolveItemReference(reference, libraryID);
  const item = getLiteratureItem(raw) || raw;
  if (!item || item.deleted) return '';

  const meta = serializeLiteratureItem(item);
  if (!meta) return '';

  if (style === 'markdown') {
    const authorYear = [meta.authors, meta.year].filter(Boolean).join(', ');
    const suffix = authorYear ? ` (${authorYear})` : '';
    return `[${meta.title}${suffix}](${meta.zoteroUri})`;
  }

  if (style === 'bibtex') {
    const firstAuthor = (meta.authors.split(',')[0] || 'ref').replace(/[^A-Za-z0-9]/g, '').toLowerCase() || 'ref';
    const citeKey = `${firstAuthor}${meta.year || 'nd'}`;
    const doi = typeof item.getField === 'function' ? item.getField('DOI') : '';
    const lines = [
      `@article{${citeKey},`,
      `  title = {${meta.title}},`,
      meta.authors ? `  author = {${meta.authors}},` : '',
      meta.publication ? `  journal = {${meta.publication}},` : '',
      meta.year ? `  year = {${meta.year}},` : '',
      doi ? `  doi = {${doi}},` : '',
      `}`
    ].filter(Boolean);
    return lines.join('\n');
  }

  // Try Zotero native QuickCopy if available
  try {
    if (Zotero.QuickCopy && typeof Zotero.QuickCopy.getContentFromItems === 'function') {
      const quickStyle = Zotero.Prefs?.get?.('export.quickCopy.setting', true) as string | undefined;
      const content = Zotero.QuickCopy.getContentFromItems([item], quickStyle || undefined, undefined, false);
      const formatted = typeof content === 'string' ? content : content?.text || '';
      if (formatted && formatted.trim()) return formatted.trim();
    }
  } catch (_) {}

  const parts = [
    meta.authors ? `${meta.authors}` : '',
    meta.year ? `(${meta.year}).` : '',
    `${meta.title}.`,
    meta.publication ? `${meta.publication}.` : ''
  ].filter(Boolean);
  return parts.join(' ');
}

export function getCollectionsWithHierarchy(libraryID: number | string | null = null): Array<{
  id: number | string;
  key: string;
  name: string;
  path: string;
  parentID: number | string | null | undefined;
  itemCount: number;
}> {
  const libID = Number.isInteger(Number(libraryID)) && Number(libraryID) > 0
    ? Number(libraryID)
    : (Zotero.Libraries?.userLibraryID || 1);
  const collections = Zotero.Collections?.getByLibrary?.(libID) || [];
  const byId = new Map<number | string, { id: number | string; name: string; parentID?: number | string | null }>();
  for (const col of collections) {
    if (col && col.id != null) byId.set(col.id, col);
  }
  const buildPath = (col: { id: number | string; name: string; parentID?: number | string | null }): string => {
    const names: string[] = [col.name];
    let cur = col.parentID;
    const guard = new Set<number | string>([col.id]);
    while (cur != null && !guard.has(cur)) {
      guard.add(cur);
      const parent = byId.get(cur);
      if (!parent) break;
      names.unshift(parent.name);
      cur = parent.parentID;
    }
    return names.join(' / ');
  };
  return collections.map((col) => ({
    id: col.id,
    key: col.key,
    name: col.name,
    path: buildPath(col),
    parentID: col.parentID,
    itemCount: typeof col.getChildItemsCount === 'function' ? col.getChildItemsCount() : 0
  }));
}

export async function syncBatchChildNotes(
  host: TaskFlowHostLike,
  refs: Array<{ key: string; libraryID?: unknown }>
): Promise<{ synced: number; skipped: number }> {
  let synced = 0;
  let skipped = 0;
  const seen = new Set<string>();
  for (const ref of refs || []) {
    if (!ref?.key) continue;
    const dedupKey = `${ref.libraryID || ''}:${ref.key}`;
    if (seen.has(dedupKey)) continue;
    seen.add(dedupKey);
    const item = resolveItemReference(ref.key, ref.libraryID);
    if (!item) {
      skipped++;
      continue;
    }
    const note = await host.syncTasksToChildNote(item, null, { silent: true });
    if (note) synced++;
    else skipped++;
  }
  if (synced > 0) {
    host.showNotice('批量同步笔记完成', `已成功更新 ${synced} 篇文献的 Zotero 研读子笔记${skipped ? `（跳过 ${skipped} 篇只读或无效条目）` : ''}`);
  }
  return { synced, skipped };
}

export async function broadcastActiveContext(host: TaskFlowHostLike, win: Window | null = null): Promise<void> {
  if (host._shuttingDown || !host._uiClients?.size) return;
  try {
    const context = await getRichActiveContext(host, win);
    for (const client of host._uiClients) {
      try {
        if (client.closed) {
          host._uiClients.delete(client);
          continue;
        }
        client.postMessage({ type: 'TASKFLOW_ACTIVE_CONTEXT', context }, '*');
      } catch (_) {
        host._uiClients.delete(client);
      }
    }
  } catch (_) {}
}

export function attachContextListeners(
  host: TaskFlowHostLike,
  win: Window,
  signal?: AbortSignal
): void {
  if (!win?.document || !host.isMainWindow(win)) return;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const scheduleBroadcast = (): void => {
    if (host._shuttingDown || signal?.aborted || !host._uiClients?.size) return;
    if (timer) clearTimeout(timer);
    timer = setAbortableTimeout(
      () => {
        timer = null;
        void broadcastActiveContext(host, win);
      },
      160,
      signal,
      win
    );
  };
  const doc = win.document;
  const itemsTree = doc.getElementById('zotero-items-tree') || doc.querySelector('#zotero-items-pane, .virtualized-table');
  if (itemsTree) {
    addAbortableListener(itemsTree, 'select', scheduleBroadcast, undefined, signal);
  }
  const tabbox = doc.getElementById('zotero-tabbox') || doc.getElementById('zotero-title-bar') || doc;
  addAbortableListener(tabbox, 'TabSelect', scheduleBroadcast, undefined, signal);
  addAbortableListener(tabbox, 'select', scheduleBroadcast, undefined, signal);
}

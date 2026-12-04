// Zotero Bridge - Facilitates communication between TaskFlow UI and Zotero host

const ZoteroBridge = {
  isZotero: false,
  _activeItem: null,
  _pendingRequestId: 0,
  _requestCallbacks: new Map(),
  _activeTimers: new Set(),
  _controller: null,

  _getSignal() {
    return this._controller?.signal || null;
  },

  _addAbortable(target, type, fn, opts) {
    const signal = this._getSignal();
    if (!target?.addEventListener || signal?.aborted) return;
    const baseOpts = typeof opts === 'boolean' ? { capture: opts } : { ...(opts || {}) };
    if (!signal) {
      target.addEventListener(type, fn, baseOpts);
      return;
    }
    const SignalCtor = window.AbortSignal || globalThis.AbortSignal;
    if (SignalCtor && signal instanceof SignalCtor) {
      target.addEventListener(type, fn, { ...baseOpts, signal });
      return;
    }
    target.addEventListener(type, fn, baseOpts);
    signal.addEventListener('abort', () => target.removeEventListener?.(type, fn, Boolean(baseOpts.capture)), { once: true });
  },

  _scheduleTimeout(fn, ms) {
    if (this._getSignal()?.aborted) return null;
    const id = setTimeout(() => {
      this._activeTimers.delete(id);
      if (!this._getSignal()?.aborted) fn();
    }, ms);
    this._activeTimers.add(id);
    return id;
  },

  _clearScheduledTimeout(id) {
    if (id == null) return;
    clearTimeout(id);
    this._activeTimers.delete(id);
  },

  destroy() {
    this._controller?.abort();
    this._controller = null;
    this._clearScheduledTimeout(this._readyTimer);
    this._readyTimer = null;
    for (const timer of this._activeTimers) clearTimeout(timer);
    this._activeTimers.clear();
    const pending = [...this._requestCallbacks.values()];
    this._requestCallbacks.clear();
    for (const cb of pending) {
      try { cb({ success: false, error: '窗口已关闭' }); } catch (_) {}
    }
    this._rejectReady?.(new Error('窗口已关闭'));
    this._rejectReady = null;
    this._resolveReady = null;
  },

  init() {
    this._controller?.abort();
    const Ctor = (typeof window !== 'undefined' && window.AbortController) || AbortController;
    this._controller = new Ctor();
    this._addAbortable(window, 'unload', () => this.destroy(), { once: true });

    this.detectEnvironment();
    this.applyWindowLayout();
    this.setupMessageListener();

    if (this.isZotero) {
      this._readyPromise = new Promise((resolve, reject) => {
        this._resolveReady = resolve;
        this._rejectReady = reject;
        this._readyTimer = this._scheduleTimeout(
          () => reject(new Error('无法连接 Zotero 数据，请重新打开待办窗口')),
          5000
        );
      });
      this._readyPromise.catch(() => {});
      const host = Storage.getZoteroInstance()?.TaskFlow || Storage.getZoteroInstance()?.Todolist;
      if (host?.registerThemeListener) {
        const unsubscribe = host.registerThemeListener(theme => this.setHostTheme(theme));
        this._getSignal()?.addEventListener('abort', () => unsubscribe?.(), { once: true });
      }
      if (host?.registerDataListener) {
        this._hasDirectDataListener = true;
        this._dataListener = data => Storage.acceptData(data);
        host.registerDataListener(this._dataListener);
        this._getSignal()?.addEventListener('abort', () => host.unregisterDataListener(this._dataListener), { once: true });
      }
      document.documentElement.classList.add('zotero-env');
      this.sendToHost({ type: 'TASKFLOW_READY' });
      console.log('[TaskFlow] Running in Zotero environment');
    }

    const initialOptions = window.arguments?.[0]?.options || window._taskflowPending || window._todolistPending;
    if (initialOptions?.mode && initialOptions.mode !== 'open') {
      this.handleHostNavigation(initialOptions);
    }
  },

  detectEnvironment() {
    try {
      if (typeof window !== 'undefined') {
        const params = new URLSearchParams(window.location.search || '');
        const mode = params.get('mode');
        this._isSubwindow = mode === 'subwindow' || window.arguments?.[0]?.options?.currentWindowType === 'subwindow';

        if (window.arguments?.[0]?.Zotero) { window.Zotero = window.arguments[0].Zotero; this.isZotero = true; return; }
        if (window.Zotero) { this.isZotero = true; return; }
        if (window.parent && window.parent !== window && window.parent.Zotero) { window.Zotero = window.parent.Zotero; this.isZotero = true; return; }
        if (window.location?.protocol === 'chrome:' && ['taskflow', 'todolist'].includes(window.location.hostname) &&
            /^\/content\/(?:index|sidepanel)\.html$/.test(window.location.pathname) && window.opener?.Zotero) {
          window.Zotero = window.opener.Zotero; this.isZotero = true; return;
        }
        if (window.location && (window.location.protocol === 'chrome:' || window.parent !== window)) {
          this.isZotero = true; return;
        }
      }
    } catch (_) {}
    this.isZotero = false;
  },

  setupMessageListener() {
    this._addAbortable(window, 'message', (event) => {
      if (event.source && event.source !== window && event.source !== window.parent && event.source !== window.opener) return;
      const data = event.data;
      if (!data || typeof data !== 'object') return;

      if (data.requestId && this._requestCallbacks.has(data.requestId)) {
        const cb = this._requestCallbacks.get(data.requestId);
        this._requestCallbacks.delete(data.requestId);
        cb(data);
        return;
      }
      if (data.type === 'TASKFLOW_INIT_ERROR' || data.type === 'TODOLIST_INIT_ERROR') {
        this._clearScheduledTimeout(this._readyTimer);
        this._rejectReady?.(new Error(data.error || 'Zotero 数据初始化失败'));
      }
      if (data.type === 'TASKFLOW_INIT_DATA' || data.type === 'TODOLIST_INIT_DATA') {
        if (data.hostTheme) this.setHostTheme(data.hostTheme);
        if (data.data && typeof Storage !== 'undefined') {
          Storage.acceptData(data.data);
          this._clearScheduledTimeout(this._readyTimer);
          this._resolveReady?.();
        }
        if (data.pending) this.handleHostNavigation(data.pending);
      }
      if ((data.type === 'TASKFLOW_DATA_CHANGED' || data.type === 'TODOLIST_DATA_CHANGED') && data.data) {
        if (!this._hasDirectDataListener) Storage.acceptData(data.data);
      }
      if (data.type === 'TASKFLOW_HOST_THEME' || data.type === 'TODOLIST_HOST_THEME') this.setHostTheme(data.theme);
      if (data.type === 'TASKFLOW_NAVIGATE' || data.type === 'TODOLIST_NAVIGATE') this.handleHostNavigation(data.options);
      if (data.type === 'TASKFLOW_ACTIVE_CONTEXT') {
        this._activeContext = data.context || null;
        if (typeof UI !== 'undefined' && typeof UI.updateZoteroContextBar === 'function') {
          UI.updateZoteroContextBar(this._activeContext);
        }
      }
    });
  },

  sendToHost(msg) {
    if (!this.isZotero) return;
    try {
      if (window.parent && window.parent !== window) { window.parent.postMessage(msg, '*'); return; }
      if (window.Zotero && (window.Zotero.TaskFlow || window.Zotero.Todolist)) {
        const todolist = window.Zotero.TaskFlow || window.Zotero.Todolist;
        const mainWin = window.Zotero.getMainWindow ? window.Zotero.getMainWindow() : null;
        const type = String(msg.type).replace('TASKFLOW_', '').replace('TODOLIST_', '');
        switch (type) {
          case 'READY':
            this.runHostAction(msg, async () => {
              const storedData = await todolist.loadData();
              window.postMessage({ type: 'TODOLIST_INIT_DATA', data: storedData, hostTheme: todolist.getHostTheme?.(),
                pending: window.arguments?.[0]?.options || window._taskflowPending || window._todolistPending || null }, '*');
            });
            break;
          case 'SWITCH_WINDOW_MODE': this.runHostAction(msg, () => todolist.switchWindowMode?.(msg.mode, window)); break;
          case 'OPEN_PREFERENCES': this.runHostAction(msg, () => todolist.openPreferencesPane?.(mainWin || window)); break;
          case 'LOCATE_ITEM':
            if (todolist.locateLiteratureItem) { this.runHostAction(msg, () => todolist.locateLiteratureItem(msg.key, msg.libraryID, mainWin)); break; }
            const item = todolist.resolveItemReference?.(msg.key, msg.libraryID);
            if (item) { const pane = mainWin?.ZoteroPane || window.Zotero.getActiveZoteroPane?.(); this.runHostAction(msg, () => pane?.selectItem?.(item.id)); }
            break;
          case 'OPEN_PDF':
            this.runHostAction(msg, () => todolist.openTaskPdf({ zoteroPdfUri: msg.key, zoteroLibraryID: msg.libraryID, zoteroPage: msg.page, zoteroAnnotationKey: msg.annotationKey }));
            break;
          case 'EXPORT_DATA': this.runHostAction(msg, () => todolist.exportData?.(msg.format || 'json')); break;
          case 'IMPORT_DATA': this.runHostAction(msg, () => todolist.importDataFile?.(msg.mode || 'merge', mainWin || window)); break;
          case 'CLEAR_DATA': this.runHostAction(msg, () => todolist.clearAllData?.(mainWin || window)); break;
          case 'COPY_SUMMARY': this.runHostAction(msg, () => todolist.copyTasksSummary?.(mainWin || window)); break;
          case 'PRINT': this.runHostAction(msg, () => todolist.printTasks?.(mainWin || window)); break;
          case 'NOTIFY':
            this.runHostAction(msg, async () => {
              const success = Boolean(todolist.showNotice) && (await todolist.showNotice(msg.title, msg.body)) !== false;
              const callback = this._requestCallbacks.get(msg.requestId);
              if (callback) { this._requestCallbacks.delete(msg.requestId); callback({ success }); }
            });
            break;
          case 'SYNC_NOTE': {
            const itemRef = todolist.resolveItemReference?.(msg.key, msg.libraryID);
            if (itemRef) {
              this.runHostAction(msg, async () => {
                const note = await todolist.syncTasksToChildNote(itemRef);
                const cb = this._requestCallbacks.get(msg.requestId);
                if (cb) { this._requestCallbacks.delete(msg.requestId); cb({ success: Boolean(note), noteKey: note?.key }); }
              });
            }
            break;
          }
          case 'GET_COLLECTIONS': {
            const collections = todolist.getZoteroCollections?.(msg.libraryID) || [];
            const cb = this._requestCallbacks.get(msg.requestId);
            if (cb) { this._requestCallbacks.delete(msg.requestId); cb({ collections }); }
            break;
          }
          case 'ADD_DROPPED_ITEMS':
            this.runHostAction(msg, async () => {
              const result = await todolist.addDroppedLiteratureTasks(msg.itemIDs);
              const callback = this._requestCallbacks.get(msg.requestId);
              if (callback) { this._requestCallbacks.delete(msg.requestId); callback({ success: true, result }); }
            });
            break;
          case 'GET_ACTIVE_ITEM': {
            const activeItem = todolist.getCurrentActiveItem?.(mainWin || window);
            const cb = this._requestCallbacks.get(msg.requestId);
            if (cb) { this._requestCallbacks.delete(msg.requestId); cb({ item: activeItem ? todolist.serializeLiteratureItem(activeItem) : null }); }
            break;
          }
          case 'GET_CONTEXT':
            this.runHostAction(msg, async () => {
              const context = await todolist.getRichActiveContext?.(mainWin || window);
              const cb = this._requestCallbacks.get(msg.requestId);
              if (cb) { this._requestCallbacks.delete(msg.requestId); cb({ context: context || null }); }
            });
            break;
          case 'FORMAT_CITATION':
            this.runHostAction(msg, async () => {
              const citation = await todolist.formatItemCitation?.(msg.key, msg.libraryID, msg.style || 'text');
              const cb = this._requestCallbacks.get(msg.requestId);
              if (cb) { this._requestCallbacks.delete(msg.requestId); cb({ citation: citation || '' }); }
            });
            break;
          case 'CREATE_FROM_READER':
            this.runHostAction(msg, async () => {
              await todolist.createTaskFromReader?.(mainWin || window);
              const cb = this._requestCallbacks.get(msg.requestId);
              if (cb) { this._requestCallbacks.delete(msg.requestId); cb({ success: true }); }
            });
            break;
          case 'SYNC_BATCH_NOTES':
            this.runHostAction(msg, async () => {
              const result = await todolist.syncBatchChildNotes?.(msg.refs || []);
              const cb = this._requestCallbacks.get(msg.requestId);
              if (cb) { this._requestCallbacks.delete(msg.requestId); cb(result || { synced: 0, skipped: 0 }); }
            });
            break;
        }
        return;
      }
      if (window.opener) window.opener.postMessage(msg, '*');
    } catch (e) {
      this.failHostAction(msg, e);
    }
  },

  runHostAction(msg, callback) {
    return Promise.resolve().then(callback).catch(error => this.failHostAction(msg, error));
  },

  failHostAction(msg, error) {
    if (msg.type === 'TASKFLOW_READY' || msg.type === 'TODOLIST_READY') {
      this._clearScheduledTimeout(this._readyTimer);
      this._rejectReady?.(error);
    }
    const callback = this._requestCallbacks.get(msg.requestId);
    if (callback) {
      this._requestCallbacks.delete(msg.requestId);
      callback({ success: false, error: String(error?.message || error) });
    }
    if (typeof Diagnostics !== 'undefined') Diagnostics.report('Zotero 桥接 ' + msg.type, error);
    else console.error('[TaskFlow] Zotero bridge ' + msg.type, error);
  },

  whenReady() { return this._readyPromise || Promise.resolve(); },

  notify(title, body) {
    if (!this.isZotero) return Promise.resolve(false);
    return new Promise((resolve, reject) => {
      const requestId = 'notify_' + (++this._pendingRequestId) + '_' + Date.now();
      const timer = this._scheduleTimeout(() => { this._requestCallbacks.delete(requestId); reject(new Error('提醒未能发送')); }, 5000);
      this._requestCallbacks.set(requestId, data => { this._clearScheduledTimeout(timer); if (data.success) resolve(true); else reject(new Error(data.error || '提醒未能发送')); });
      this.sendToHost({ type: 'TASKFLOW_NOTIFY', title, body, requestId });
    });
  },

  saveStorage(payload) {
    return new Promise((resolve, reject) => {
      const requestId = 'save_' + (++this._pendingRequestId) + '_' + Date.now();
      const timer = this._scheduleTimeout(() => { this._requestCallbacks.delete(requestId); reject(new Error('Zotero 保存确认超时，请重新打开窗口检查数据')); }, 5000);
      this._requestCallbacks.set(requestId, data => {
        this._clearScheduledTimeout(timer);
        if (data.success && data.data) resolve(data.data);
        else reject(new Error(data.error || 'Zotero 保存失败'));
      });
      this.sendToHost({ type: 'TASKFLOW_STORAGE_SET', requestId, payload });
    });
  },

  executeWhenReady(fn) {
    const tryRun = (attempt = 0) => {
      if (this._getSignal()?.aborted) return;
      const hasModal = typeof Modal !== 'undefined';
      const hasDialog = hasModal && (Modal.dialog || document.getElementById('task-modal'));
      if (document.readyState !== 'loading' && hasModal && hasDialog) {
        try { if (!Modal.dialog) Modal.ensureInitialized?.(); fn(); } catch (err) { console.error('[ZoteroBridge] Navigation action execution error:', err); }
      } else if (attempt < 40) {
        this._scheduleTimeout(() => tryRun(attempt + 1), 80);
      }
    };
    if (document.readyState === 'loading') this._addAbortable(document, 'DOMContentLoaded', () => tryRun(0), { once: true });
    else tryRun(0);
  },

  handleHostNavigation(options) {
    if (!options) return;
    if (options.mode === 'create_from_item' && options.item) {
      const item = options.item;
      this.executeWhenReady(() => {
        Modal.openAdd({
          title: `研读：${item.title}`, category: '论文研读',
          dueDate: LiteratureWorkflow.dateAfter(LiteratureWorkflow.days(Storage._zoteroCache?.settings?.defaultDueDays)),
          tags: item.tags || [], zoteroItemKey: item.key, zoteroLibraryID: item.libraryID, zoteroItemID: item.id,
          zoteroAutoTitle: true, zoteroLinkStatus: 'active', zoteroItemTitle: item.title, zoteroAuthors: item.authors,
          zoteroYear: item.year, zoteroPublication: item.publication || '', zoteroUri: item.zoteroUri,
          zoteroPdfUri: item.pdfUri, academicType: 'literature_reading'
        });
      });
    } else if (options.mode === 'create_from_collection' && options.collectionName) {
      this.executeWhenReady(() => { Modal.openAdd({ title: `专题研读：${options.collectionName}`, category: '论文研读', tags: [options.collectionName] }); });
    } else if (options.mode === 'filter_item' && options.itemKey) {
      this.executeWhenReady(() => { if (typeof TaskManager !== 'undefined') { TaskManager.setLiteratureFilter(options.itemKey); UI?.render?.(); } });
    } else if (options.mode === 'open_modal_prefill' && options.prefill) {
      this.executeWhenReady(() => { Modal.openAdd(options.prefill); });
    } else if (options.mode === 'edit_task' && options.taskId) {
      this.executeWhenReady(() => { Promise.resolve(Modal.openEdit(options.taskId)).catch(error => console.error('[TaskFlow] 编辑任务失败', error)); });
    } else if (options.mode === 'view_task' && options.taskId) {
      this.executeWhenReady(() => {
        const card = [...document.querySelectorAll('.task-card')].find(el => el.dataset.taskId === options.taskId);
        if (card) {
          card.scrollIntoView({ behavior: 'smooth', block: 'center' });
          card.style.outline = '2px solid var(--primary, #059669)';
          this._scheduleTimeout(() => { card.style.outline = ''; }, 2500);
        }
      });
    }
  },

  locateItem(key, libraryID) { this.sendToHost({ type: 'TASKFLOW_LOCATE_ITEM', key, libraryID }); },
  applyWindowLayout() {
    const compact = Boolean(this._isSubwindow && Storage.getPreference('subwindowCompactMode', true));
    document.documentElement.classList.toggle('subwindow-mode', compact);
    document.body?.classList?.toggle('subwindow-mode', compact);
  },
  addDroppedItems(itemIDs) {
    if (!this.isZotero) return Promise.reject(new Error('请在 Zotero 中拖入文献'));
    return new Promise((resolve, reject) => {
      const requestId = 'drop_' + (++this._pendingRequestId) + '_' + Date.now();
      const timer = this._scheduleTimeout(() => { this._requestCallbacks.delete(requestId); reject(new Error('创建研读待办确认超时，请检查任务列表后重试')); }, 10000);
      this._requestCallbacks.set(requestId, data => { this._clearScheduledTimeout(timer); if (data.success) resolve(data.result); else reject(new Error(data.error || '创建研读待办失败')); });
      this.sendToHost({ type: 'TASKFLOW_ADD_DROPPED_ITEMS', itemIDs, requestId });
    });
  },
  setHostTheme(theme) {
    if (!['light', 'dark'].includes(theme)) return;
    this._hostTheme = theme;
    Promise.resolve().then(() => { if (typeof UI !== 'undefined' && UI.currentTheme === 'zotero') UI.applyTheme('zotero'); });
  },
  openPdf(key, libraryID, page = null, annotationKey = null) { this.sendToHost({ type: 'TASKFLOW_OPEN_PDF', key, libraryID, page, annotationKey }); },
  openPreferences() { this.sendToHost({ type: 'TASKFLOW_OPEN_PREFERENCES' }); },
  switchWindowMode(mode) { this.sendToHost({ type: 'TASKFLOW_SWITCH_WINDOW_MODE', mode }); },
  exportData(format = 'json') { this.sendToHost({ type: 'TASKFLOW_EXPORT_DATA', format }); },
  async syncChildNote(key, libraryID) {
    if (!this.isZotero) return { success: false };
    return new Promise((resolve) => {
      const requestId = 'sync_' + (++this._pendingRequestId) + '_' + Date.now();
      const timer = this._scheduleTimeout(() => { this._requestCallbacks.delete(requestId); resolve({ success: false }); }, 3000);
      this._requestCallbacks.set(requestId, data => { this._clearScheduledTimeout(timer); resolve(data); });
      this.sendToHost({ type: 'TASKFLOW_SYNC_NOTE', key, libraryID, requestId });
    });
  },
  async getCollections(libraryID) {
    if (!this.isZotero) return [];
    return new Promise((resolve) => {
      const requestId = 'col_' + (++this._pendingRequestId) + '_' + Date.now();
      const timer = this._scheduleTimeout(() => { this._requestCallbacks.delete(requestId); resolve([]); }, 3000);
      this._requestCallbacks.set(requestId, data => { this._clearScheduledTimeout(timer); resolve(data.collections || []); });
      this.sendToHost({ type: 'TASKFLOW_GET_COLLECTIONS', libraryID, requestId });
    });
  },
  createCollectionPlan(collectionID) { this.sendToHost({ type: 'TASKFLOW_CREATE_COLLECTION_PLAN', collectionID }); },
  async getActiveItem() {
    if (!this.isZotero) return null;
    return new Promise((resolve) => {
      const requestId = 'req_' + (++this._pendingRequestId) + '_' + Date.now();
      const timer = this._scheduleTimeout(() => { this._requestCallbacks.delete(requestId); resolve(null); }, 2000);
      this._requestCallbacks.set(requestId, data => { this._clearScheduledTimeout(timer); resolve(data.item || null); });
      this.sendToHost({ type: 'TASKFLOW_GET_ACTIVE_ITEM', requestId });
    });
  },
  async getActiveContext() {
    if (!this.isZotero) return null;
    return new Promise((resolve) => {
      const requestId = 'ctx_' + (++this._pendingRequestId) + '_' + Date.now();
      const timer = this._scheduleTimeout(() => { this._requestCallbacks.delete(requestId); resolve(null); }, 2500);
      this._requestCallbacks.set(requestId, data => {
        this._clearScheduledTimeout(timer);
        this._activeContext = data.context || null;
        resolve(this._activeContext);
      });
      this.sendToHost({ type: 'TASKFLOW_GET_CONTEXT', requestId });
    });
  },
  async formatCitation(key, libraryID, style = 'text') {
    if (!this.isZotero || !key) return '';
    return new Promise((resolve) => {
      const requestId = 'cite_' + (++this._pendingRequestId) + '_' + Date.now();
      const timer = this._scheduleTimeout(() => { this._requestCallbacks.delete(requestId); resolve(''); }, 2500);
      this._requestCallbacks.set(requestId, data => { this._clearScheduledTimeout(timer); resolve(data.citation || ''); });
      this.sendToHost({ type: 'TASKFLOW_FORMAT_CITATION', key, libraryID, style, requestId });
    });
  },
  async createFromReaderContext() {
    if (!this.isZotero) return false;
    return new Promise((resolve) => {
      const requestId = 'rdr_' + (++this._pendingRequestId) + '_' + Date.now();
      const timer = this._scheduleTimeout(() => { this._requestCallbacks.delete(requestId); resolve(false); }, 3000);
      this._requestCallbacks.set(requestId, data => { this._clearScheduledTimeout(timer); resolve(Boolean(data.success)); });
      this.sendToHost({ type: 'TASKFLOW_CREATE_FROM_READER', requestId });
    });
  },
  async syncBatchNotes(refs) {
    if (!this.isZotero || !Array.isArray(refs) || !refs.length) return { synced: 0, skipped: 0 };
    return new Promise((resolve) => {
      const requestId = 'bnote_' + (++this._pendingRequestId) + '_' + Date.now();
      const timer = this._scheduleTimeout(() => { this._requestCallbacks.delete(requestId); resolve({ synced: 0, skipped: 0 }); }, 6000);
      this._requestCallbacks.set(requestId, data => { this._clearScheduledTimeout(timer); resolve({ synced: data.synced || 0, skipped: data.skipped || 0 }); });
      this.sendToHost({ type: 'TASKFLOW_SYNC_BATCH_NOTES', refs, requestId });
    });
  }
};

window.ZoteroBridge = ZoteroBridge;
ZoteroBridge.init();

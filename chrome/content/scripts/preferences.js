"use strict";
(() => {
  // src/lifecycle.ts
  function createFallbackController() {
    const listeners = /* @__PURE__ */ new Set();
    let aborted = false;
    const signal = {
      get aborted() {
        return aborted;
      },
      reason: void 0,
      onabort: null,
      throwIfAborted() {
      },
      addEventListener(_type, listener) {
        listeners.add(listener);
      },
      removeEventListener(_type, listener) {
        listeners.delete(listener);
      },
      dispatchEvent() {
        return true;
      }
    };
    return {
      signal,
      abort(reason) {
        if (aborted) return;
        aborted = true;
        signal.reason = reason;
        const evt = { type: "abort", target: signal };
        for (const listener of [...listeners]) {
          listeners.delete(listener);
          if (typeof listener === "function") listener(evt);
          else listener.handleEvent(evt);
        }
      }
    };
  }
  function createScopedController(win) {
    const Ctor = win?.AbortController || (typeof AbortController !== "undefined" ? AbortController : null);
    return Ctor ? new Ctor() : createFallbackController();
  }
  function linkParentSignal(child, parent) {
    if (!parent) return;
    if (parent.aborted) {
      child.abort();
      return;
    }
    parent.addEventListener("abort", () => child.abort(), { once: true });
  }
  function addAbortableListener(target, type, listener, options, signal) {
    if (!target?.addEventListener) return;
    if (signal?.aborted) return;
    const opts = typeof options === "boolean" ? { capture: options } : { ...options || {} };
    if (!signal) {
      target.addEventListener(type, listener, opts);
      return;
    }
    const ownerDoc = target.ownerDocument || target.document;
    const targetWin = ownerDoc?.defaultView || target;
    const TargetAbortSignal = targetWin?.AbortSignal;
    if (TargetAbortSignal && signal instanceof TargetAbortSignal) {
      target.addEventListener(type, listener, { ...opts, signal });
      return;
    }
    if (!TargetAbortSignal) {
      try {
        target.addEventListener(type, listener, { ...opts, signal });
        return;
      } catch (_) {
      }
    }
    target.addEventListener(type, listener, opts);
    signal.addEventListener(
      "abort",
      () => {
        try {
          target.removeEventListener?.(type, listener, Boolean(opts.capture));
        } catch (_) {
        }
      },
      { once: true }
    );
  }
  function setAbortableTimeout(callback, delayMs, signal, timerHost, tracker) {
    if (signal?.aborted) return null;
    const schedule = timerHost?.setTimeout ? timerHost.setTimeout.bind(timerHost) : setTimeout;
    const cancel = timerHost?.clearTimeout ? timerHost.clearTimeout.bind(timerHost) : clearTimeout;
    let cleared = false;
    let timerId;
    const onAbort = () => {
      if (cleared) return;
      cleared = true;
      tracker?.delete(timerId);
      try {
        cancel(timerId);
      } catch (_) {
      }
    };
    timerId = schedule(() => {
      if (cleared || signal?.aborted) return;
      cleared = true;
      tracker?.delete(timerId);
      signal?.removeEventListener("abort", onAbort);
      callback();
    }, delayMs);
    tracker?.add(timerId);
    signal?.addEventListener("abort", onAbort, { once: true });
    return timerId;
  }

  // src/preferences/model.ts
  var PREFIX = "extensions.taskflow.";
  var DEFAULTS = {
    // Window Modes
    windowMode: "tab",
    subwindowAlwaysOnTop: false,
    subwindowCompactMode: true,
    // Display & Views
    defaultView: "list",
    theme: "zotero",
    showCompleted: true,
    sortOrder: "dueDate",
    showWelcomeOnStartup: true,
    toolbarShowBadge: true,
    // ItemPane Sidebar & Context Menus
    enableItemPane: true,
    itemPaneShowProgressBar: true,
    itemPaneShowSubtasks: true,
    locateOnTaskClick: true,
    dragDropFromLibrary: true,
    itemContextMenuCreate: false,
    itemContextMenuBatch: false,
    // Child Note Sync
    autoSyncChildNote: true,
    childNoteTitle: "📝 [TaskFlow] 研读清单与进度",
    childNoteIncludeSubtasks: true,
    childNoteIncludeQuotes: true,
    childNoteAutoUpdateOnSubtask: true,
    // Automated Tags
    autoTagOnCreate: true,
    tagForPending: "待研读",
    autoTagOnComplete: true,
    tagForCompleted: "精读已完成",
    autoTagFromItem: true,
    // Academic & Reader
    academicPresets: true,
    defaultTaskType: "literature_reading",
    defaultPriority: "medium",
    defaultDueDays: 7,
    readingProfile: "general",
    readerShortcutAction: "create_instant",
    readerSelectionQuickAdd: false,
    pdfReaderJumpPage: true,
    // Focus & Sound Alerts
    enableSound: true,
    pomodoroFocus: 25,
    pomodoroShortBreak: 5,
    pomodoroLongBreak: 15,
    dailySummary: false,
    summaryTime: "09:00",
    // Maintenance
    autoArchiveDays: 0
  };
  var FIELDS = {
    window: [
      ['windowMode', '工作区默认打开模式', 'select', [
        ["tab", "📑 Zotero 内部选项卡 (无缝融入主界面标签栏)"],
        ["subwindow", "🗗 伴读紧凑子窗口 (460×760，轻量浮动，边看文献边做任务)"],
        ["window", "⬚ 独立桌面大窗口 (1120×760，大屏全景规划)"]
      ]],
      ["subwindowAlwaysOnTop", "伴读子窗口始终置顶 (Always on Top，悬浮于 PDF 阅读器之上)", "check"],
      ["subwindowCompactMode", "伴读子窗口启用专属紧凑伴读布局 (自动折叠侧边栏与紧凑流式列表)", "check"]
    ],
    view: [
      ["defaultView", "默认主视图", "select", [
        ["list", "📋 任务清单列表"],
        ["kanban", "🔄 状态看板分栏"],
        ["calendar", "📅 学术日历视图"],
        ["stats", "📊 进度统计分析"]
      ]],
      ["theme", "默认视觉主题", "select", [
        ["zotero", "跟随 Zotero 原生外观"],
        ["light", "☀️ 清爽明亮"],
        ["dark", "🌙 专注暗黑"],
        ["auto", "🔄 跟随操作系统"]
      ]],
      ["sortOrder", "任务列表默认排序", "select", [
        ["dueDate", "按截止日期先后"],
        ["priority", "按重要紧急优先级"],
        ["created", "按创建时间倒序"],
        ["alpha", "按标题名称字母"]
      ]],
      ["showCompleted", "默认在列表中显示已完成项", "check"],
      ["showWelcomeOnStartup", "首次启动时显示使用技巧提示", "check"],
      ["toolbarShowBadge", "在主工具栏图标上显示未完成待办数量角标", "check"]
    ],
    academic: [
      ["defaultDueDays", "研读任务默认截止天数", "select", [["3", "3 天"], ["7", "一周"], ["14", "两周"], ["30", "30 天"]]],
      ["readingProfile", "默认精读清单体系", "select", [
        ["general", "通用研读 (背景/方法/结果/讨论)"],
        ["theory", "理论论文 (公理/引理/定理证明/推论)"],
        ["experiment", "实验论文 (基准数据集/指标/消融实验)"],
        ["review", "综述论文 (分类体系/演进脉络/未来方向)"],
        ["algorithm", "算法与复现 (复杂度/伪代码/开源验证)"]
      ]],
      ["defaultTaskType", "默认待办学术分类", "select", [
        ["literature_reading", "📖 论文研读与精读"],
        ["writing", "✍️ 论文写作与修改"],
        ["experiment", "🔬 实验设计与代码复现"],
        ["submission", "⏰ 会议期刊截稿 DDL"],
        ["peer_review", "📑 审稿与评阅"]
      ]],
      ["defaultPriority", "新建任务默认优先级", "select", [
        ["high", "高优先级 (P1)"],
        ["medium", "中优先级 (P2)"],
        ["low", "低优先级 (P3)"]
      ]]
    ],
    literature: [
      ["enableItemPane", "在文献右侧详情栏中展示“Zotero TaskFlow 待办事项”区域（重启 Zotero 后生效）", "check"],
      ["itemPaneShowProgressBar", "在侧边详情栏中展示研读完成度彩色进度条", "check"],
      ["itemPaneShowSubtasks", "在侧边详情栏中直接展开子任务里程碑与互动勾选框", "check"],
      ["locateOnTaskClick", "点击待办卡片或文献徽标时，在 Zotero 文献库中高亮定位对应条目", "check"],
      ["dragDropFromLibrary", "支持将文献条目直接从文献列表拖拽至待办看板创建研读任务", "check"],
      ["itemContextMenuCreate", "在文献列表右键菜单中显示“添加为待办”选项（默认关闭）", "check"],
      ["itemContextMenuBatch", "在文献列表右键菜单中显示“批量加入研读待办”选项（默认关闭）", "check"]
    ],
    reader: [
      ["readerSelectionQuickAdd", "在 PDF 选区工具条和批注菜单中显示“加入研读待办”快捷操作（默认关闭）", "check"],
      ["readerShortcutAction", "PDF 阅读器快捷键 (Ctrl+Shift+T) 行为", "select", [
        ["create_instant", "提取选中文字与页码后立即创建待办"],
        ["open_modal", "打开待办编辑框以便调整"]
      ]],
      ["pdfReaderJumpPage", "点击待办的 PDF 伴读按钮时自动跳转到对应页码", "check"]
    ],
    sync: [
      ["autoSyncChildNote", "自动将研读任务与进度同步为文献子笔记 (原生支持 Zotero 云端全平台多端同步)", "check"],
      ["childNoteTitle", "同步子笔记标题格式", "text"],
      ["childNoteIncludeSubtasks", "同步子笔记中包含完整的子任务里程碑清单", "check"],
      ["childNoteIncludeQuotes", "同步子笔记中包含 PDF 摘录内容与定位链接", "check"],
      ["childNoteAutoUpdateOnSubtask", "在侧边栏或看板中勾选子任务时，即时触发子笔记云端同步", "check"]
    ],
    tags: [
      ["autoTagOnCreate", "为文献添加待办时，自动在 Zotero 中为文献打上“待研读”标签", "check"],
      ["tagForPending", "待研读状态标签名", "text"],
      ["autoTagOnComplete", "文献所有研读待办均勾选完成时，自动打上“精读已完成”标签", "check"],
      ["tagForCompleted", "已完成状态标签名", "text"],
      ["autoTagFromItem", "从文献新建待办时自动继承文献在 Zotero 的标签", "check"]
    ],
    reminders: [
      ["enableSound", "启用任务到期与专注完成提示音", "check"],
      ["dailySummary", "启用每日学术待办晨报提醒", "check"],
      ["summaryTime", "每日晨报提醒时间", "time"]
    ]
  };
  function getPref(key) {
    if (typeof Zotero === "undefined" || !Zotero.Prefs) return DEFAULTS[key];
    try {
      const fullKey = PREFIX + key;
      const type = typeof DEFAULTS[key];
      const val = Zotero.Prefs.get(fullKey, true);
      if (type === "boolean") {
        return typeof val === "boolean" ? val : DEFAULTS[key];
      }
      if (type === "number") {
        return Number.isFinite(Number(val)) ? Number(val) : DEFAULTS[key];
      }
      return val ?? DEFAULTS[key];
    } catch (_) {
      return DEFAULTS[key];
    }
  }
  var preferenceQueue = Promise.resolve();
  function setPrefs(values) {
    const run = async () => {
      if (typeof Zotero === "undefined" || !Zotero.Prefs) throw new Error("Zotero 设置服务尚未就绪");
      const previous = Object.fromEntries(Object.keys(values).map((key) => [key, getPref(key)]));
      const changed = [];
      try {
        for (const [key, val] of Object.entries(values)) {
          Zotero.Prefs.set(PREFIX + key, val, true);
          changed.push(key);
        }
        const host = Zotero.TaskFlow || Zotero.Todolist;
        const saveSettings = host?.saveData;
        if (typeof saveSettings !== "function") throw new Error("待办数据服务尚未就绪");
        await saveSettings.call(host, { settings: values });
        if (Object.hasOwn(values, "itemContextMenuCreate") || Object.hasOwn(values, "itemContextMenuBatch")) {
          try {
            host?.refreshContextMenuVisibility?.();
          } catch (_) {
          }
        }
        if (Object.hasOwn(values, "toolbarShowBadge")) {
          try {
            host?.updateAllToolbarBadges?.();
          } catch (_) {
          }
        }
      } catch (error) {
        for (const key of changed) {
          try {
            if (Zotero.Prefs?.get(PREFIX + key, true) === values[key]) Zotero.Prefs.set(PREFIX + key, previous[key], true);
          } catch (rollbackError) {
            Zotero.logError?.("[TaskFlow] Failed to restore preference: " + rollbackError);
          }
        }
        throw error;
      }
    };
    const result = preferenceQueue.then(run);
    preferenceQueue = result.catch(() => {
    });
    return result;
  }
  function setPref(key, val) {
    return setPrefs({ [key]: val });
  }

  // src/preferences/dependencies.ts
  var DEPENDENCY_RULES = {
    enableItemPane: ["itemPaneShowProgressBar", "itemPaneShowSubtasks"],
    autoSyncChildNote: [
      "childNoteTitle",
      "childNoteIncludeSubtasks",
      "childNoteIncludeQuotes",
      "childNoteAutoUpdateOnSubtask"
    ],
    autoTagOnCreate: ["tagForPending"],
    autoTagOnComplete: ["tagForCompleted"],
    dailySummary: ["summaryTime"]
  };
  function setStatusL10n(statusEl, l10nId, fallbackText, l10nArgs) {
    if (!statusEl) return;
    if (l10nId) {
      statusEl.setAttribute("data-l10n-id", l10nId);
      if (l10nArgs) {
        statusEl.setAttribute("data-l10n-args", JSON.stringify(l10nArgs));
      } else {
        statusEl.removeAttribute("data-l10n-args");
      }
    } else {
      statusEl.removeAttribute("data-l10n-id");
      statusEl.removeAttribute("data-l10n-args");
    }
    statusEl.textContent = fallbackText;
  }
  function updateDependencies(doc) {
    if (!doc) return;
    for (const [parentKey, children] of Object.entries(DEPENDENCY_RULES)) {
      const parentCtrl = doc.getElementById(`pref-${parentKey}`);
      const enabled = parentCtrl ? Boolean(parentCtrl.checked) : Boolean(getPref(parentKey));
      for (const childKey of children) {
        const childCtrl = doc.getElementById(`pref-${childKey}`);
        if (!childCtrl) continue;
        childCtrl.disabled = !enabled;
        const row = childCtrl.closest(".todolist-check-row, .todolist-control-row");
        if (row) {
          row.classList.toggle("is-disabled", !enabled);
          row.setAttribute("aria-disabled", String(!enabled));
        }
      }
    }
  }
  function syncControlsFromPrefs(doc) {
    if (!doc) return;
    for (const fields of Object.values(FIELDS)) {
      for (const [key, , type] of fields) {
        const ctrl = doc.getElementById(`pref-${key}`);
        if (!ctrl) continue;
        const val = getPref(key);
        if (type === "check" && "checked" in ctrl) ctrl.checked = Boolean(val);
        else ctrl.value = String(val ?? "");
      }
    }
    updateDependencies(doc);
  }
  function registerPreferenceObserver(doc, win, signal) {
    const hostWin = win || doc.defaultView;
    const zot = hostWin?.Zotero || (typeof Zotero !== "undefined" ? Zotero : null);
    if (typeof zot?.Prefs?.registerObserver !== "function") return;
    if (hostWin?.__taskflowPrefObserverToken != null || signal?.aborted) return;
    try {
      const token = zot.Prefs.registerObserver(
        PREFIX,
        () => {
          syncControlsFromPrefs(doc);
        },
        true
      );
      if (hostWin && token !== void 0) {
        hostWin.__taskflowPrefObserverToken = token;
        const cleanup = () => {
          try {
            zot.Prefs?.unregisterObserver?.(token);
          } catch (_) {
          }
          if (hostWin.__taskflowPrefObserverToken === token) {
            hostWin.__taskflowPrefObserverToken = void 0;
          }
        };
        if (signal) {
          signal.addEventListener("abort", cleanup, { once: true });
        }
        addAbortableListener(hostWin, "unload", cleanup, { once: true }, signal);
      }
    } catch (_) {
    }
  }

  // src/preferences/tagsBinding.ts
  var tagListControllers = /* @__PURE__ */ new WeakMap();
  function resetTagListSignal(container, doc, parentSignal) {
    tagListControllers.get(container)?.abort();
    const next = createScopedController(doc.defaultView);
    linkParentSignal(next, parentSignal);
    tagListControllers.set(container, next);
    return next.signal;
  }
  async function renderCustomTagsManager(doc, win, parentSignal) {
    const listEl = getEl(doc, "taskflow-pref-tags-list");
    if (!listEl) return;
    const signal = resetTagListSignal(listEl, doc, parentSignal);
    listEl.replaceChildren();
    const zot = getZoteroInstance(win, doc);
    const host = zot?.TaskFlow || zot?.Todolist;
    if (!host?.loadData) {
      const emptySpan = doc.createElementNS(HTML, "span");
      emptySpan.textContent = "暂无自定义标签 (Zotero 就绪后即可管理)";
      emptySpan.style.color = "var(--flow-pref-muted)";
      emptySpan.style.fontSize = "13px";
      listEl.appendChild(emptySpan);
      return;
    }
    try {
      const data = await host.loadData();
      if (signal.aborted) return;
      const tags = data.customTags || [];
      if (tags.length === 0) {
        const emptySpan = doc.createElementNS(HTML, "span");
        emptySpan.textContent = "暂无自定义标签，可在下方输入名称并选择颜色创建。";
        emptySpan.style.color = "var(--flow-pref-muted)";
        emptySpan.style.fontSize = "13px";
        listEl.appendChild(emptySpan);
        return;
      }
      for (const tag of tags) {
        const badge = doc.createElementNS(HTML, "span");
        badge.className = "todolist-pref-tag-badge";
        badge.style.backgroundColor = (tag.color || "#3b82f6") + "20";
        badge.style.color = "var(--flow-pref-text)";
        badge.style.borderColor = (tag.color || "#3b82f6") + "40";
        const label = doc.createElementNS(HTML, "span");
        label.textContent = `${tag.icon || "🏷️"} ${tag.name}`;
        badge.appendChild(label);
        const delBtn = doc.createElementNS(HTML, "button");
        delBtn.type = "button";
        delBtn.className = "todolist-pref-tag-delete";
        delBtn.textContent = "×";
        delBtn.title = `删除标签 "${tag.name}"`;
        addAbortableListener(
          delBtn,
          "click",
          async (e) => {
            e.stopPropagation();
            if (delBtn.disabled) return;
            delBtn.disabled = true;
            try {
              await host.saveData({ customTagChanges: { deleted: [tag.id] } });
              await renderCustomTagsManager(doc, win, parentSignal);
            } catch (error) {
              reportOperationError(zot, doc, "删除自定义标签", error);
            } finally {
              delBtn.disabled = false;
            }
          },
          void 0,
          signal
        );
        badge.appendChild(delBtn);
        listEl.appendChild(badge);
      }
    } catch (err) {
      reportOperationError(zot, doc, "刷新自定义标签", err);
    }
  }
  function bindTagPaletteAndCreator(doc, win, signal) {
    let activeTagColor = "#ef4444";
    const palette = getEl(doc, "taskflow-tag-color-palette");
    if (palette) {
      const dots = palette.querySelectorAll(".todolist-pref-color-dot");
      dots.forEach((dot) => {
        addAbortableListener(
          dot,
          "click",
          () => {
            dots.forEach((d) => {
              d.classList.remove("active");
              d.setAttribute("aria-pressed", "false");
            });
            dot.classList.add("active");
            dot.setAttribute("aria-pressed", "true");
            activeTagColor = dot.getAttribute("data-color") || "#ef4444";
          },
          void 0,
          signal
        );
      });
    }
    const addTagBtn = getEl(doc, "taskflow-btn-add-tag");
    const tagInput = getEl(doc, "taskflow-new-tag-name");
    let addingTag = false;
    const handleAddTag = async () => {
      if (addingTag) return;
      const name = tagInput?.value?.trim();
      if (!name) return;
      const zot = getZoteroInstance(win, doc);
      const host = zot?.TaskFlow || zot?.Todolist;
      if (!host?.saveData) return;
      addingTag = true;
      if (addTagBtn) addTagBtn.disabled = true;
      if (tagInput) tagInput.disabled = true;
      try {
        const tag = {
          id: "tag_" + Date.now() + "_" + Math.random().toString(36).slice(2, 8),
          name,
          color: activeTagColor || "#3b82f6",
          icon: "🏷️"
        };
        await host.saveData({ customTagChanges: { added: [tag] } });
        if (tagInput) tagInput.value = "";
        await renderCustomTagsManager(doc, win, signal);
      } catch (error) {
        reportOperationError(zot, doc, "添加自定义标签", error);
      } finally {
        addingTag = false;
        if (addTagBtn) addTagBtn.disabled = false;
        if (tagInput) tagInput.disabled = false;
      }
    };
    addAbortableListener(addTagBtn, "click", () => void handleAddTag(), void 0, signal);
    addAbortableListener(
      tagInput,
      "keydown",
      (e) => {
        const ke = e;
        if (ke.key === "Enter") {
          ke.preventDefault();
          void handleAddTag();
        }
      },
      void 0,
      signal
    );
  }

  // src/preferences/uiBinding.ts
  var HTML = "http://www.w3.org/1999/xhtml";
  var SUBORDINATE_KEYS = new Set(Object.values(DEPENDENCY_RULES).flat());
  var containerControllers = /* @__PURE__ */ new WeakMap();
  function resetContainerSignal(container, doc, parentSignal) {
    containerControllers.get(container)?.abort();
    const next = createScopedController(doc.defaultView);
    linkParentSignal(next, parentSignal);
    containerControllers.set(container, next);
    return next.signal;
  }
  function getZoteroInstance(win, doc) {
    return win?.Zotero || doc.defaultView?.Zotero || (typeof Zotero !== "undefined" ? Zotero : null);
  }
  function getEl(doc, id) {
    return doc.getElementById(id) || doc.getElementById(id.replace("taskflow-", "todolist-")) || doc.getElementById(id.replace("todolist-", "taskflow-"));
  }
  function reportOperationError(zot, doc, action, error) {
    zot?.logError?.("[TaskFlow] " + action + ": " + error);
    const host = zot?.TaskFlow || zot?.Todolist;
    const message = error instanceof Error ? error.message : String(error);
    const stack = error instanceof Error ? error.stack : void 0;
    Promise.resolve(host?.recordDiagnostic?.({ action, message, stack })).catch(() => {
    });
    const status = getEl(doc, "taskflow-pref-status");
    setStatusL10n(status, "taskflow-pref-status-op-error", `${action}失败：${message}`, { action, message });
  }
  async function saveControl(doc, key, control, value) {
    control.disabled = true;
    updateDependencies(doc);
    try {
      await setPref(key, value);
      const status = getEl(doc, "taskflow-pref-status");
      setStatusL10n(status, "taskflow-pref-status-saved", "设置已保存。");
    } catch (error) {
      reportOperationError(doc.defaultView?.Zotero, doc, "保存设置", error);
    } finally {
      control.disabled = false;
      if ("type" in control && control.type === "checkbox") {
        control.checked = Boolean(getPref(key));
      } else {
        control.value = String(getPref(key));
      }
      updateDependencies(doc);
    }
  }
  function renderGroup(doc, containerId, items, parentSignal) {
    const container = doc.getElementById(containerId);
    if (!container) return;
    const signal = resetContainerSignal(container, doc, parentSignal);
    container.replaceChildren();
    for (const [key, labelText, type, options] of items) {
      const currentVal = getPref(key);
      const isSubordinate = SUBORDINATE_KEYS.has(key);
      if (type === "check") {
        const row = doc.createElementNS(HTML, "label");
        row.className = isSubordinate ? "todolist-check-row is-subordinate" : "todolist-check-row";
        const input = doc.createElementNS(HTML, "input");
        input.type = "checkbox";
        input.id = `pref-${key}`;
        input.className = "todolist-control";
        input.checked = Boolean(currentVal);
        addAbortableListener(
          input,
          "change",
          () => {
            void saveControl(doc, key, input, input.checked);
          },
          void 0,
          signal
        );
        const span = doc.createElementNS(HTML, "span");
        span.className = "todolist-control-label";
        span.textContent = labelText;
        span.setAttribute("data-l10n-id", `taskflow-pref-field-${key}`);
        row.appendChild(input);
        row.appendChild(span);
        container.appendChild(row);
      } else if (type === "select") {
        const row = doc.createElementNS(HTML, "div");
        row.className = isSubordinate ? "todolist-control-row is-subordinate" : "todolist-control-row";
        const label = doc.createElementNS(HTML, "label");
        label.className = "todolist-control-label";
        label.textContent = labelText;
        label.htmlFor = `pref-${key}`;
        label.setAttribute("data-l10n-id", `taskflow-pref-field-${key}`);
        const select = doc.createElementNS(HTML, "select");
        select.className = "todolist-control";
        select.id = `pref-${key}`;
        for (const [optVal, optLabel] of options || []) {
          const option = doc.createElementNS(HTML, "option");
          option.value = optVal;
          option.textContent = optLabel;
          option.setAttribute("data-l10n-id", `taskflow-pref-opt-${key}-${optVal}`);
          if (String(currentVal) === String(optVal)) option.selected = true;
          select.appendChild(option);
        }
        addAbortableListener(
          select,
          "change",
          () => {
            const typedVal = typeof DEFAULTS[key] === "number" ? Number(select.value) : select.value;
            void saveControl(doc, key, select, typedVal);
          },
          void 0,
          signal
        );
        row.appendChild(label);
        row.appendChild(select);
        container.appendChild(row);
      } else if (type === "text" || type === "time") {
        const row = doc.createElementNS(HTML, "div");
        row.className = isSubordinate ? "todolist-control-row is-subordinate" : "todolist-control-row";
        const label = doc.createElementNS(HTML, "label");
        label.className = "todolist-control-label";
        label.textContent = labelText;
        label.htmlFor = `pref-${key}`;
        label.setAttribute("data-l10n-id", `taskflow-pref-field-${key}`);
        const input = doc.createElementNS(HTML, "input");
        input.type = type;
        input.id = `pref-${key}`;
        input.className = "todolist-control";
        input.value = String(currentVal ?? "");
        addAbortableListener(
          input,
          "change",
          () => {
            void saveControl(doc, key, input, input.value.trim());
          },
          void 0,
          signal
        );
        row.appendChild(label);
        row.appendChild(input);
        container.appendChild(row);
      }
    }
    updateDependencies(doc);
  }
  function bindMaintenanceActions(doc, win, runOperation, signal) {
    const statusEl = getEl(doc, "taskflow-pref-status");
    const zot = getZoteroInstance(win, doc);
    const host = zot?.TaskFlow || zot?.Todolist;
    const confirmHost = win || doc.defaultView;
    const bindClick = (id, handler) => {
      addAbortableListener(getEl(doc, id), "click", handler, void 0, signal);
    };
    bindClick("taskflow-btn-export-json", () => void runOperation("导出 JSON", () => host?.exportData?.("json")));
    bindClick("taskflow-btn-export-csv", () => void runOperation("导出 CSV", () => host?.exportData?.("csv")));
    bindClick("taskflow-btn-export-markdown", () => void runOperation("导出 Markdown", () => host?.exportData?.("markdown")));
    bindClick("taskflow-btn-export-txt", () => void runOperation("导出 TXT", () => host?.exportData?.("txt")));
    bindClick("taskflow-btn-import-file", () => {
      void runOperation("导入数据", async () => {
        const modeSelect = getEl(doc, "taskflow-import-mode");
        const rawMode = modeSelect?.value || "merge";
        const mode = rawMode === "overwrite" ? "replace" : rawMode;
        const status = getEl(doc, "taskflow-import-status");
        if (status) {
          status.textContent = "正在准备导入…";
          status.style.color = "var(--flow-pref-muted)";
        }
        const res = await host?.importDataFile?.(mode, win);
        if (res?.success) {
          if (status) status.textContent = `✅ 成功导入 ${res.count} 个任务与标签数据！`;
          await renderCustomTagsManager(doc, win, signal);
        } else if (res?.error) {
          if (status) {
            status.textContent = `❌ 导入失败：${res.error}`;
            status.style.color = "var(--flow-pref-danger)";
          }
        } else if (status) {
          status.textContent = "";
        }
      });
    });
    bindClick("taskflow-btn-print", () => void runOperation("打印任务", () => host?.printTasks?.(win)));
    bindClick("taskflow-btn-copy-summary", () => void runOperation("复制任务摘要", () => host?.copyTasksSummary?.(win)));
    bindClick("taskflow-btn-clear-all", () => {
      void runOperation("清空数据", async () => {
        if (!confirmHost?.confirm?.("⚠️ 警告：确定要清空所有待办任务、历史记录与自定义标签吗？此操作无法撤销！")) {
          setStatusL10n(statusEl, "taskflow-pref-status-unchanged", "数据未清空。");
          return;
        }
        const cleared = await host?.clearAllData?.(win);
        if (cleared) {
          await renderCustomTagsManager(doc, win, signal);
          setStatusL10n(statusEl, "taskflow-pref-status-cleared", "所有数据已清空。");
        } else {
          setStatusL10n(statusEl, "taskflow-pref-status-unchanged", "数据未清空。");
        }
      });
    });
    const resetBtn = getEl(doc, "taskflow-btn-reset-defaults");
    if (resetBtn) {
      addAbortableListener(
        resetBtn,
        "click",
        () => {
          void runOperation("恢复默认设置", async () => {
            if (resetBtn.disabled || !confirmHost?.confirm?.("确定要恢复 TaskFlow 默认设置吗？")) return;
            resetBtn.disabled = true;
            try {
              await setPrefs(DEFAULTS);
              for (const [group, fields] of Object.entries(FIELDS)) {
                renderGroup(doc, `todolist-pref-${group}`, fields, signal);
              }
              updateDependencies(doc);
              setStatusL10n(statusEl, "taskflow-pref-status-reset", "默认设置已恢复。");
            } finally {
              resetBtn.disabled = false;
            }
          });
        },
        void 0,
        signal
      );
    }
  }

  // src/preferences.ts
  var fallbackController = null;
  function getPane(doc) {
    if (!doc) return null;
    return doc.getElementById("todolist-preferences-pane") || doc.getElementById("taskflow-preferences-pane");
  }
  var TaskFlow_Preferences = {
    init(win) {
      const targetWin = win || (typeof window !== "undefined" ? window : null);
      const doc = targetWin?.document || (typeof document !== "undefined" ? document : null);
      if (!doc) return;
      const pane = getPane(doc);
      if (pane) {
        if (pane._todolistInited || pane._taskflowInited) return;
        pane._todolistInited = true;
        pane._taskflowInited = true;
      }
      try {
        targetWin?.MozXULElement?.insertFTLIfNeeded?.("taskflow.ftl");
      } catch (_) {
      }
      fallbackController?.abort();
      fallbackController = null;
      if (targetWin) {
        targetWin.__taskflowPrefController?.abort();
        const prefController = createScopedController(targetWin);
        targetWin.__taskflowPrefController = prefController;
        addAbortableListener(
          targetWin,
          "unload",
          () => {
            prefController.abort();
            if (targetWin.__taskflowPrefController === prefController) {
              targetWin.__taskflowPrefController = void 0;
            }
          },
          { once: true }
        );
      }
      const signal = targetWin?.__taskflowPrefController?.signal;
      const statusEl = getEl(doc, "taskflow-pref-status");
      const runOperation = async (action, callback) => {
        try {
          return await callback();
        } catch (error) {
          reportOperationError(targetWin?.Zotero || (typeof Zotero !== "undefined" ? Zotero : null), doc, action, error);
          return void 0;
        }
      };
      try {
        renderGroup(doc, "todolist-pref-window", FIELDS.window, signal);
        renderGroup(doc, "todolist-pref-view", FIELDS.view, signal);
        renderGroup(doc, "todolist-pref-academic", FIELDS.academic, signal);
        renderGroup(doc, "todolist-pref-literature", FIELDS.literature, signal);
        renderGroup(doc, "todolist-pref-reader", FIELDS.reader, signal);
        renderGroup(doc, "todolist-pref-sync", FIELDS.sync, signal);
        renderGroup(doc, "todolist-pref-tags", FIELDS.tags, signal);
        renderGroup(doc, "todolist-pref-reminders", FIELDS.reminders, signal);
        void renderCustomTagsManager(doc, targetWin, signal);
        bindTagPaletteAndCreator(doc, targetWin, signal);
        bindMaintenanceActions(doc, targetWin, runOperation, signal);
        updateDependencies(doc);
        registerPreferenceObserver(doc, targetWin, signal);
        setStatusL10n(statusEl, "taskflow-pref-status-loaded", "设置已加载；修改会自动保存。");
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (statusEl) {
          setStatusL10n(statusEl, "taskflow-pref-status-load-error", `加载设置时发生异常: ${msg}`, {
            message: msg
          });
          statusEl.className = "todolist-pref-status todolist-pref-error";
        }
      }
    }
  };
  if (typeof window !== "undefined") {
    window.TaskFlow_Preferences = TaskFlow_Preferences;
    window.Todolist_Preferences = TaskFlow_Preferences;
    if (window.document) {
      if (window.document.readyState === "complete" || window.document.readyState === "interactive") {
        const localWin = window;
        fallbackController = createScopedController(localWin);
        addAbortableListener(
          localWin,
          "unload",
          () => {
            fallbackController?.abort();
            fallbackController = null;
          },
          { once: true },
          fallbackController.signal
        );
        setAbortableTimeout(
          () => {
            const pane = getPane(localWin.document);
            if (pane && !pane._todolistInited && !pane._taskflowInited) {
              localWin.TaskFlow_Preferences?.init?.(localWin);
            }
          },
          50,
          fallbackController.signal,
          localWin
        );
      }
    }
  }
})();

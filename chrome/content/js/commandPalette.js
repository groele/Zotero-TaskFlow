// Global Command Palette (Ctrl/Cmd + K) & Weekly Academic Report Generator

const CommandPalette = {
  dialog: null,
  selectedIndex: 0,
  items: [],

  ensureDialog() {
    if (this.dialog && this.dialog.isConnected) return this.dialog;
    const existing = document.getElementById('command-palette-dialog');
    if (existing) {
      this.dialog = existing;
      return existing;
    }

    const dlg = document.createElement('dialog');
    dlg.id = 'command-palette-dialog';
    dlg.className = 'command-palette-dialog';
    dlg.innerHTML = `
      <div class="command-palette-shell">
        <div class="command-palette-input-row">
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
            <path fill="currentColor" d="M15.5 14h-.79l-.28-.27A6.47 6.47 0 0016 9.5 6.5 6.5 0 109.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z"/>
          </svg>
          <input type="text" id="command-palette-input" placeholder="输入命令、筛选视图或搜索任务 / 关联文献..." autocomplete="off">
          <kbd class="command-kbd">Esc</kbd>
        </div>
        <div id="command-palette-list" class="command-palette-list" role="listbox"></div>
        <div class="command-palette-footer">
          <span><kbd>↑</kbd><kbd>↓</kbd> 选择</span>
          <span><kbd>Enter</kbd> 执行</span>
          <span><kbd>Ctrl+K</kbd> 唤起面板</span>
        </div>
      </div>
    `;
    document.body.appendChild(dlg);

    const input = dlg.querySelector('#command-palette-input');
    const list = dlg.querySelector('#command-palette-list');

    input.addEventListener('input', () => {
      this.selectedIndex = 0;
      this.renderResults(input.value);
    });

    input.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (this.items.length) {
          this.selectedIndex = (this.selectedIndex + 1) % this.items.length;
          this.highlightSelection();
        }
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (this.items.length) {
          this.selectedIndex = (this.selectedIndex - 1 + this.items.length) % this.items.length;
          this.highlightSelection();
        }
      } else if (e.key === 'Enter') {
        e.preventDefault();
        const item = this.items[this.selectedIndex];
        if (item) this.executeItem(item);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        this.close();
      }
    });

    list.addEventListener('click', (e) => {
      const row = e.target.closest('.command-palette-item');
      if (!row) return;
      const idx = Number(row.dataset.index);
      if (Number.isInteger(idx) && this.items[idx]) {
        this.executeItem(this.items[idx]);
      }
    });

    dlg.addEventListener('click', (e) => {
      if (e.target === dlg) this.close();
    });

    this.dialog = dlg;
    return dlg;
  },

  open() {
    const dlg = this.ensureDialog();
    this.selectedIndex = 0;
    const input = dlg.querySelector('#command-palette-input');
    if (input) input.value = '';
    this.renderResults('');
    if (!dlg.open && typeof dlg.showModal === 'function') dlg.showModal();
    input?.focus();
  },

  close() {
    if (this.dialog?.open) this.dialog.close();
  },

  toggle() {
    if (this.dialog?.open) this.close();
    else this.open();
  },

  buildCommands() {
    const commands = [
      { id: 'cmd-add', icon: '＋', title: '新建科研任务', hint: 'Ctrl+N', run: () => Modal.openAdd() },
      { id: 'cmd-view-list', icon: '📋', title: '切换到列表视图', hint: '1', run: () => UI.switchView('list') },
      { id: 'cmd-view-calendar', icon: '📅', title: '切换到日历视图', hint: '2', run: () => UI.switchView('calendar') },
      { id: 'cmd-view-kanban', icon: '🔄', title: '切换到看板分栏', hint: '3', run: () => UI.switchView('kanban') },
      { id: 'cmd-view-matrix', icon: '⚡', title: '切换到四象限优先级矩阵', hint: '5', run: () => UI.switchView('matrix') },
      { id: 'cmd-view-stats', icon: '📊', title: '打开学术效能统计仪表盘', hint: '4', run: () => UI.switchView('stats') },
      { id: 'cmd-group-lit', icon: '📚', title: UI.groupByLiterature ? '关闭按文献聚合模式' : '开启按关联文献聚合模式', hint: 'G', run: () => UI.toggleGroupByLiterature?.() },
      { id: 'cmd-select-mode', icon: '☑', title: TaskManager.isSelectionMode() ? '退出批量多选模式' : '进入批量多选模式', hint: 'M', run: () => UI.toggleSelectionMode?.() },
      { id: 'cmd-weekly-report', icon: '📝', title: '一键复制本周科研进展周报 (Markdown)', hint: 'Report', run: () => this.copyWeeklyReport() },
      { id: 'cmd-templates', icon: '📑', title: '打开学术任务模板库', hint: 'Templates', run: () => UI.openTemplates() },
      { id: 'cmd-theme', icon: '🎨', title: '切换主题 (跟随 Zotero / 浅色 / 深色)', hint: 'T', run: () => UI.toggleTheme() }
    ];

    if (typeof ZoteroBridge !== 'undefined' && ZoteroBridge.isZotero) {
      commands.splice(1, 0,
        {
          id: 'cmd-zotero-active',
          icon: '🔗',
          title: '为当前 Zotero 选中/阅读文献新建任务',
          hint: 'Zotero',
          run: () => UI.quickCreateFromActiveContext?.()
        },
        {
          id: 'cmd-zotero-reader',
          icon: '📖',
          title: '记录当前 PDF 阅读器页码与摘录为待办',
          hint: 'Ctrl+Shift+T',
          run: () => ZoteroBridge.createFromReaderContext?.()
        },
        {
          id: 'cmd-zotero-prefs',
          icon: '⚙️',
          title: '打开 Zotero TaskFlow 首选项设置',
          hint: 'S',
          run: () => UI.openSettings()
        }
      );
    }
    return commands;
  },

  renderResults(rawQuery) {
    const list = this.dialog?.querySelector('#command-palette-list');
    if (!list) return;
    const query = String(rawQuery || '').trim().toLowerCase();
    const commands = this.buildCommands().filter(
      (c) => !query || c.title.toLowerCase().includes(query) || c.hint.toLowerCase().includes(query)
    );

    const tasks = (typeof TaskManager !== 'undefined' ? TaskManager.getTasks() : [])
      .filter((t) => {
        if (!query) return !t.completed;
        return (
          (t.title || '').toLowerCase().includes(query) ||
          (t.zoteroItemTitle || '').toLowerCase().includes(query) ||
          (t.category || '').toLowerCase().includes(query)
        );
      })
      .slice(0, query ? 8 : 5)
      .map((t) => ({
        id: 'task-' + t.id,
        icon: t.completed ? '✅' : t.zoteroItemKey ? '📄' : '📌',
        title: t.title,
        hint: [t.zoteroItemTitle ? t.zoteroItemTitle.slice(0, 22) : '', t.dueDate || ''].filter(Boolean).join(' · ') || '任务',
        task: t,
        run: () => {
          if (t.zoteroPdfUri && query.includes('pdf')) {
            ZoteroBridge.openPdf(t.zoteroPdfUri, t.zoteroLibraryID, t.zoteroPage, t.zoteroAnnotationKey);
          } else {
            Modal.openEdit(t.id);
          }
        }
      }));

    this.items = [...commands, ...tasks];
    if (this.selectedIndex >= this.items.length) this.selectedIndex = 0;

    if (!this.items.length) {
      list.innerHTML = `<div class="command-palette-empty">未找到匹配的命令或任务</div>`;
      return;
    }

    list.innerHTML = this.items
      .map((item, idx) => `
        <button type="button" class="command-palette-item ${idx === this.selectedIndex ? 'active' : ''}" data-index="${idx}" role="option" aria-selected="${idx === this.selectedIndex}">
          <span class="command-item-icon">${Utils.escapeHtml(item.icon)}</span>
          <span class="command-item-title">${Utils.escapeHtml(item.title)}</span>
          <span class="command-item-hint">${Utils.escapeHtml(item.hint)}</span>
        </button>
      `)
      .join('');
  },

  highlightSelection() {
    const rows = this.dialog?.querySelectorAll('.command-palette-item') || [];
    rows.forEach((row, idx) => {
      const active = idx === this.selectedIndex;
      row.classList.toggle('active', active);
      row.setAttribute('aria-selected', String(active));
      if (active && typeof row.scrollIntoView === 'function') {
        row.scrollIntoView({ block: 'nearest' });
      }
    });
  },

  executeItem(item) {
    this.close();
    Promise.resolve(item.run()).catch((err) => Diagnostics?.report?.('命令执行', err));
  },

  generateWeeklyReportMarkdown(tasks = TaskManager.getTasks()) {
    const now = new Date();
    const weekAgo = new Date(now);
    weekAgo.setDate(weekAgo.getDate() - 7);
    const weekAgoIso = Utils.toDateISO(weekAgo);
    const todayIso = Utils.getTodayISO();

    const completedWeek = tasks.filter(
      (t) => t.completed && t.completedAt && t.completedAt.slice(0, 10) >= weekAgoIso
    );
    const pendingHigh = tasks.filter((t) => !t.completed && (t.priority === 'high' || Utils.isOverdue(t.dueDate)));
    const totalMs = tasks.reduce(
      (sum, t) => sum + (t.timeEntries || []).filter((e) => !e.date || e.date.slice(0, 10) >= weekAgoIso).reduce((s, e) => s + (e.duration || 0), 0),
      0
    );
    const hours = (totalMs / 3600000).toFixed(1);

    const lines = [
      `# Zotero TaskFlow 科研周报 (${weekAgoIso} ~ ${todayIso})`,
      '',
      `- 本周完成任务：**${completedWeek.length}** 项`,
      `- 累计专注研读时长：**${hours}** 小时`,
      `- 下阶段重点待办：**${pendingHigh.length}** 项`,
      '',
      '## ✅ 本周已完成',
      ...(completedWeek.length
        ? completedWeek.map((t) => `- [x] ${t.title}${t.zoteroItemTitle ? ` —— *《${t.zoteroItemTitle}》*` : ''}`)
        : ['- 暂无本周完成记录']),
      '',
      '## 🎯 重点待推进',
      ...(pendingHigh.length
        ? pendingHigh.slice(0, 10).map((t) => `- [ ] ${t.title}${t.dueDate ? ` (截止 ${t.dueDate})` : ''}`)
        : ['- 暂无高优先级/逾期任务'])
    ];
    return lines.join('\n');
  },

  async copyWeeklyReport() {
    const md = this.generateWeeklyReportMarkdown();
    if (typeof Advanced !== 'undefined' && Advanced.copyToClipboard) {
      await Advanced.copyToClipboard(md);
    } else if (navigator.clipboard) {
      await navigator.clipboard.writeText(md);
    }
    UI?.showToast?.('已复制 Markdown 科研周报到剪贴板');
    return md;
  }
};

if (typeof window !== 'undefined') {
  window.CommandPalette = CommandPalette;
}

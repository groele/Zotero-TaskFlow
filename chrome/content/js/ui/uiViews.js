// UI view rendering, layout switching, incremental DOM reuse, matrix & literature grouping submodule

const UIViews = {
  // Cycle through views: list -> calendar -> kanban -> matrix -> list
  cycleView() {
    const views = ['list', 'calendar', 'kanban', 'matrix'];
    const currentIndex = views.indexOf(this.currentView);
    const nextIndex = (currentIndex + 1) % views.length;
    this.switchView(views[nextIndex]);
  },

  // Switch to specific view
  async switchView(view) {
    if (!['list', 'calendar', 'kanban', 'stats', 'matrix'].includes(view)) view = 'list';
    this.currentView = view;

    const viewIds = ['list-view', 'calendar-view', 'kanban-view', 'stats-view', 'matrix-view'];
    viewIds.forEach(id => {
      const el = document.getElementById(id);
      if (el) {
        el.classList.toggle('active', id === view + '-view');
        el.classList.toggle('hidden', id !== view + '-view');
      }
    });

    const btn = document.getElementById('btn-toggle-view');
    const icons = {
      list: '<svg viewBox="0 0 24 24" width="20" height="20"><path fill="currentColor" d="M19 3h-1V1h-2v2H8V1H6v2H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm0 16H5V8h14v11zM9 10H7v2h2v-2zm4 0h-2v2h2v-2zm4 0h-2v2h2v-2z"/></svg>',
      calendar: '<svg viewBox="0 0 24 24" width="20" height="20"><path fill="currentColor" d="M19 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zM7 19H5v-6h2v6zm0-8H5V5h2v6zm6 8h-2v-4h2v4zm0-6h-2V5h2v6zm6 6h-2v-8h2v8z"/></svg>',
      kanban: '<svg viewBox="0 0 24 24" width="20" height="20"><path fill="currentColor" d="M3 3h8v8H3V3zm10 0h8v8h-8V3zM3 13h8v8H3v-8zm10 0h8v8h-8v-8z"/></svg>',
      matrix: '<svg viewBox="0 0 24 24" width="20" height="20"><path fill="currentColor" d="M3 13h2v-2H3v2zm0 4h2v-2H3v2zm0-8h2V7H3v2zm4 4h14v-2H7v2zm0 4h14v-2H7v2zM7 7v2h14V7H7z"/></svg>'
    };
    const titles = { list: '日历视图', calendar: '看板视图', kanban: '四象限矩阵', matrix: '列表视图' };

    if (btn) {
      btn.innerHTML = icons[view] || icons.list;
      btn.title = titles[view] || '切换视图';
    }

    if (view === 'calendar') await Calendar.render();
    else if (view === 'kanban') this.renderKanban();
    else if (view === 'matrix') this.renderMatrix();
    else if (view === 'stats') await this.showStats();
    else this.render();
  },

  buildCurrentFilters() {
    return {
      search: this.currentSearch,
      priority: this.currentPriorityFilter,
      category: this.currentCategoryFilter && this.currentCategoryFilter !== 'all' ? this.currentCategoryFilter : null,
      academicType: this.currentAcademicFilter && this.currentAcademicFilter !== 'all' ? this.currentAcademicFilter : null,
      showCompleted: this.showCompleted,
      sortOrder: this.currentSortOrder || 'dueDate'
    };
  },

  // Render the active view cleanly
  render() {
    this.updateHeaderProgress();
    this.updateSidebarFilterCounts();
    this.updateCategorySelect();
    this.updateQuickFilterChips?.();
    this.updateActiveFocusPill?.();
    const motionState = this.captureTaskMotionState();

    if (this.currentView === 'kanban') {
      this.renderKanban(motionState);
      return;
    }
    if (this.currentView === 'matrix') {
      this.renderMatrix(motionState);
      return;
    }
    if (this.currentView === 'calendar') {
      Calendar.render();
      return;
    }
    if (this.currentView === 'stats') {
      this.showStats();
      return;
    }

    const filters = this.buildCurrentFilters();
    const container = document.getElementById('task-list');
    const emptyState = document.getElementById('empty-state');
    if (!container) return;

    if (this.currentFilter === 'date') {
      const selectedDate = Calendar.getSelectedDate();
      if (selectedDate) {
        const dateTasks = TaskManager.getFilteredTasks({ ...filters, date: selectedDate });
        const sorted = TaskManager.getSortedTasks(dateTasks, 'dueDate');
        this.renderDateFilterResults(sorted, selectedDate);
        this.applyTaskEntryMotion(container, motionState);
        return;
      }
    }

    filters.status = this.currentFilter;

    if (this.groupByLiterature) {
      this.renderLiteratureGroupedList(container, emptyState, filters, motionState);
      return;
    }

    const groups = TaskManager.getGroupedTasks(filters);
    const totalTasks = Object.values(groups).reduce((sum, group) => sum + group.length, 0);

    if (totalTasks === 0) {
      container.innerHTML = '';
      this.showEmptyState(emptyState);
      this.applyTaskEntryMotion(container, motionState);
      return;
    }

    emptyState?.classList.add('hidden');
    const existingCards = new Map();
    container.querySelectorAll('.task-card[data-task-id]').forEach(card => {
      existingCards.set(card.dataset.taskId, card);
    });

    const frag = document.createDocumentFragment();
    frag.appendChild(this.createQuickAddBar());

    const sections = [
      { key: 'overdue', title: '已逾期', icon: '⚠️', className: 'section-overdue' },
      { key: 'today', title: '今天', icon: '📅', className: 'section-today' },
      { key: 'upcoming', title: '即将到来', icon: '📋', className: 'section-upcoming' },
      { key: 'completed', title: '已完成', icon: '✅', className: 'section-completed' }
    ];

    sections.forEach(section => {
      const tasks = groups[section.key];
      if (!tasks || tasks.length === 0) return;
      frag.appendChild(this.createSectionElement(section, tasks, existingCards));
    });

    if (typeof container.replaceChildren === 'function') container.replaceChildren(frag);
    else { container.innerHTML = ''; container.appendChild(frag); }

    this.bindQuickAddEvents();
    this.applyTaskEntryMotion(container, motionState);
  },

  showEmptyState(emptyState) {
    if (!emptyState) return;
    emptyState.classList.remove('hidden');
    const emptyMsg = emptyState.querySelector('p');
    if (emptyMsg) {
      if (this.currentSearch) emptyMsg.textContent = '未找到匹配的任务';
      else if (this.currentFilter === 'today') emptyMsg.textContent = '今天没有待办任务';
      else if (this.currentFilter === 'overdue') emptyMsg.textContent = '太棒了！没有逾期任务';
      else if (this.currentFilter === 'completed') emptyMsg.textContent = '还没有已完成的任务';
      else if (this.currentPriorityFilter !== 'all') emptyMsg.textContent = '没有该优先级的任务';
      else if (this.currentAcademicFilter && this.currentAcademicFilter !== 'all') emptyMsg.textContent = '该学术场景下暂无任务';
      else emptyMsg.textContent = '还没有任务';
    }
  },

  createQuickAddBar() {
    const quickAdd = document.createElement('div');
    quickAdd.className = 'quick-add';
    quickAdd.innerHTML = `
      <div class="quick-add-input-row">
        <input type="text" id="quick-add-input" placeholder="快速添加任务（支持 !高 @明天 #标签 ~研读），按 Enter 确认..." autocomplete="off">
      </div>
      <div id="quick-add-preview" class="quick-add-preview hidden"></div>
    `;
    return quickAdd;
  },

  bindQuickAddEvents() {
    const quickAddInput = document.getElementById('quick-add-input');
    const previewEl = document.getElementById('quick-add-preview');
    if (!quickAddInput) return;

    quickAddInput.addEventListener('input', () => {
      if (!previewEl || typeof QuickParser === 'undefined') return;
      const parsed = QuickParser.parse(quickAddInput.value);
      if (!parsed.tokens.length) {
        previewEl.classList.add('hidden');
        previewEl.innerHTML = '';
        return;
      }
      previewEl.classList.remove('hidden');
      previewEl.innerHTML = parsed.tokens
        .map(tok => `<span class="quick-parse-chip kind-${Utils.escapeHtml(tok.kind)}">${Utils.escapeHtml(tok.label)}</span>`)
        .join('');
    });

    quickAddInput.addEventListener('keypress', async (e) => {
      if (e.key === 'Enter' && quickAddInput.value.trim() && !quickAddInput.disabled) {
        e.preventDefault();
        const raw = quickAddInput.value.trim();
        quickAddInput.disabled = true;
        try {
          const parsed = typeof QuickParser !== 'undefined' ? QuickParser.parse(raw) : { title: raw, tokens: [] };
          const payload = parsed.tokens.length
            ? {
                title: parsed.title,
                ...(parsed.priority ? { priority: parsed.priority } : {}),
                ...(parsed.dueDate ? { dueDate: parsed.dueDate } : {}),
                ...(parsed.academicType ? { academicType: parsed.academicType, category: parsed.category } : {}),
                ...(parsed.tags.length ? { tags: parsed.tags } : {})
              }
            : { title: raw };
          await TaskManager.addTask(payload);
        } catch (error) {
          Diagnostics.showFailure('快速添加任务', error);
          const current = document.getElementById('quick-add-input');
          if (current) { current.value = raw; current.disabled = false; current.focus(); }
          return;
        }
        this.notifyServiceWorker();
        this.showToast('任务已添加');
      }
    });
  },

  renderLiteratureGroupedList(container, emptyState, filters, motionState) {
    const groups = TaskManager.getLiteratureGroups(filters);
    if (!groups.length) {
      container.innerHTML = '';
      this.showEmptyState(emptyState);
      this.applyTaskEntryMotion(container, motionState);
      return;
    }
    emptyState?.classList.add('hidden');

    const existingCards = new Map();
    container.querySelectorAll('.task-card[data-task-id]').forEach(card => {
      existingCards.set(card.dataset.taskId, card);
    });

    const frag = document.createDocumentFragment();
    frag.appendChild(this.createQuickAddBar());

    for (const group of groups) {
      const cardGroup = document.createElement('section');
      cardGroup.className = `lit-group-section ${group.key === '__unlinked__' ? 'is-unlinked' : ''}`;
      const pct = group.tasks.length ? Math.round((group.completed / group.tasks.length) * 100) : 0;
      const studyLabel = group.studyMs >= 60000 ? `${Math.round(group.studyMs / 60000)}m` : '';
      const meta = [group.authors, group.year, group.publication].filter(Boolean).join(' · ');

      const header = document.createElement('div');
      header.className = 'lit-group-header';
      header.innerHTML = `
        <div class="lit-group-main">
          <div class="lit-group-title-row">
            <span class="lit-group-icon">${group.key === '__unlinked__' ? '📌' : '📚'}</span>
            <h3 class="lit-group-title">${Utils.escapeHtml(group.title)}</h3>
            <span class="lit-group-progress-badge">${group.completed}/${group.tasks.length} (${pct}%)</span>
            ${studyLabel ? `<span class="lit-group-study-badge">⏱ ${studyLabel}</span>` : ''}
          </div>
          ${meta ? `<div class="lit-group-meta">${Utils.escapeHtml(meta)}</div>` : ''}
        </div>
        ${group.key !== '__unlinked__' ? `
          <div class="lit-group-actions">
            ${group.pdfUri ? `<button type="button" class="lit-group-btn" data-lit-action="pdf" data-key="${Utils.escapeHtml(group.key)}" data-lib="${Utils.escapeHtml(String(group.libraryID))}" data-pdf="${Utils.escapeHtml(group.pdfUri)}" title="打开 PDF">📖 PDF</button>` : ''}
            <button type="button" class="lit-group-btn" data-lit-action="sync" data-key="${Utils.escapeHtml(group.key)}" data-lib="${Utils.escapeHtml(String(group.libraryID))}" title="同步子笔记">📝 同步笔记</button>
            <button type="button" class="lit-group-btn" data-lit-action="locate" data-key="${Utils.escapeHtml(group.key)}" data-lib="${Utils.escapeHtml(String(group.libraryID))}" title="在 Zotero 中定位">↗ 定位</button>
          </div>
        ` : ''}
      `;
      cardGroup.appendChild(header);

      const listBody = document.createElement('div');
      listBody.className = 'task-section-content';
      for (const task of group.tasks) {
        const prev = existingCards.get(task.id);
        const sig = TaskCardRenderer?.computeRenderSignature?.(task, this);
        if (prev && sig && prev.dataset.renderSig === sig) {
          listBody.appendChild(prev);
        } else {
          listBody.appendChild(this.createTaskCard(task));
        }
      }
      cardGroup.appendChild(listBody);
      frag.appendChild(cardGroup);
    }

    if (typeof container.replaceChildren === 'function') container.replaceChildren(frag);
    else { container.innerHTML = ''; container.appendChild(frag); }

    this.bindQuickAddEvents();
    this.applyTaskEntryMotion(container, motionState);
  },

  // Render kanban view
  renderKanban(motionState = this.captureTaskMotionState()) {
    const kanbanData = TaskManager.getKanbanTasks({
      ...this.buildCurrentFilters(),
      status: this.currentFilter === 'date' ? 'all' : this.currentFilter
    });
    const container = document.getElementById('kanban-view');
    if (!container) return;

    const columns = [
      { key: 'overdue', title: '已逾期', icon: '⚠️' },
      { key: 'todo', title: '待办', icon: '📋' },
      { key: 'in-progress', title: '进行中', icon: '🔄' },
      { key: 'done', title: '已完成', icon: '✅' }
    ];
    const totalCount = Object.values(kanbanData).reduce((sum, list) => sum + (list || []).length, 0);

    container.innerHTML = columns.map(col => {
      const colTasks = kanbanData[col.key] || [];
      const pct = totalCount > 0 ? Math.round((colTasks.length / totalCount) * 100) : 0;
      return `
        <div class="kanban-column ${col.key}" data-column="${col.key}">
          <div class="kanban-column-header">
            <div class="kanban-column-title"><span>${col.icon}</span><span>${col.title}</span></div>
            <span class="kanban-column-count" title="${pct}% 的任务">${colTasks.length}${totalCount > 0 ? ` · ${pct}%` : ''}</span>
          </div>
          <div class="kanban-column-content" data-column="${col.key}">
            ${colTasks.map(task => this.createKanbanTask(task)).join('')}
            ${colTasks.length === 0 ? `<div class="kanban-empty"><span class="kanban-empty-icon">${col.icon}</span><span>暂无${col.title}任务</span></div>` : ''}
          </div>
          <div class="kanban-column-footer">
            <button type="button" class="kanban-quick-add-btn" data-column="${col.key}"><span>＋ 添加任务</span></button>
          </div>
        </div>
      `;
    }).join('');

    container.querySelectorAll('.kanban-task').forEach(card => {
      DragDrop.makeKanbanDraggable(card);
    });
    this.applyTaskEntryMotion(container, motionState);
  },

  // Render Eisenhower Matrix View
  renderMatrix(motionState = this.captureTaskMotionState()) {
    const container = document.getElementById('matrix-view');
    if (!container) return;

    const matrix = TaskManager.getMatrixTasks({
      ...this.buildCurrentFilters(),
      status: this.currentFilter === 'date' ? 'all' : this.currentFilter
    });

    const quadrants = [
      { key: 'do-first', title: '重要且紧急 · 立即推进', badge: 'Q1', tone: 'urgent-important', empty: '暂无急迫核心任务' },
      { key: 'schedule', title: '重要不紧急 · 深度精读', badge: 'Q2', tone: 'important-not-urgent', empty: '暂无高优规划任务' },
      { key: 'delegate', title: '紧急不重要 · 快速处理', badge: 'Q3', tone: 'urgent-not-important', empty: '暂无常规临期任务' },
      { key: 'later', title: '常规储备 · 稍后安排', badge: 'Q4', tone: 'later', empty: '暂无储备待办' }
    ];

    container.innerHTML = `
      <div class="matrix-grid">
        ${quadrants.map(q => {
          const list = matrix[q.key] || [];
          return `
            <section class="matrix-quadrant ${q.tone}" data-quadrant="${q.key}">
              <header class="matrix-quadrant-header">
                <div class="matrix-quadrant-heading">
                  <span class="matrix-badge">${q.badge}</span>
                  <h3>${q.title}</h3>
                </div>
                <div class="matrix-quadrant-meta">
                  <span class="matrix-count">${list.length}</span>
                  <button type="button" class="matrix-quick-add-btn" data-quadrant="${q.key}" title="在该象限新建任务">＋</button>
                </div>
              </header>
              <div class="matrix-quadrant-body" data-quadrant="${q.key}">
                ${list.length ? list.map(t => this.createKanbanTask(t)).join('') : `<div class="matrix-empty">${q.empty}</div>`}
              </div>
            </section>
          `;
        }).join('')}
      </div>
    `;

    container.querySelectorAll('.kanban-task').forEach(card => {
      DragDrop.makeKanbanDraggable(card);
    });
    this.applyTaskEntryMotion(container, motionState);
  },

  // Create kanban / matrix card HTML
  createKanbanTask(task) {
    const progress = TaskManager.getSubtaskProgress(task);
    const progressHtml = progress ? `
      <div class="kanban-task-progress">
        <div class="progress-bar" style="height: 4px; margin-top: 8px;">
          <div class="progress-fill" style="width: ${progress.percentage}%"></div>
        </div>
        <span style="font-size: 11px; color: var(--text-muted);">${progress.completed}/${progress.total}</span>
      </div>
    ` : '';

    let academicBadge = '';
    const typeIcons = {
      literature_reading: '📖', writing: '✍️',
      experiment: '🔬', submission: '⏰', peer_review: '📑'
    };
    if (task.academicType && task.academicType !== 'general') {
      academicBadge = `<span class="kanban-academic-badge" title="${Utils.escapeHtml(task.academicType)}">${typeIcons[task.academicType] || '🎓'}</span> `;
    } else if (task.zoteroItemKey) {
      academicBadge = '<span class="kanban-academic-badge" title="关联文献">📖</span> ';
    }

    const isAcademic = !!(task.zoteroItemKey || (task.academicType && task.academicType !== 'general'));
    const linkWarningHtml = ['missing', 'trashed'].includes(task.zoteroLinkStatus)
      ? `<span class="zotero-link-warning">${task.zoteroLinkStatus === 'trashed' ? '文献在回收站' : '文献已删除'}</span>`
      : '';

    return `
      <div class="kanban-task ${task.completed ? 'completed' : ''} ${isAcademic ? 'task-academic-kanban' : ''}" data-task-id="${Utils.escapeHtml(task.id)}">
        <div class="kanban-task-header-row">
          <button type="button" class="kanban-task-checkbox ${task.completed ? 'checked' : ''}" role="checkbox" aria-checked="${Boolean(task.completed)}" aria-label="${task.completed ? '标记任务为未完成' : '标记任务为已完成'}" data-task-id="${Utils.escapeHtml(task.id)}" title="${task.completed ? '标记为未完成' : '标记为已完成'}"></button>
          <div class="kanban-task-title">${academicBadge}${Utils.escapeHtml(task.title)}</div>
        </div>
        <div class="kanban-task-meta">
          <span class="kanban-task-priority ${Utils.escapeHtml(task.priority)}" title="优先级: ${Utils.escapeHtml(task.priority)}"></span>
          ${task.dueDate ? `<span class="kanban-task-date ${Utils.isOverdue(task.dueDate) && !task.completed ? 'overdue' : ''}">${Utils.formatRelativeDate(task.dueDate)}</span>` : ''}
          ${task.zoteroPage ? `<span class="kanban-task-page" data-task-id="${Utils.escapeHtml(task.id)}" title="点击直接打开关联 PDF 并跳转至第 ${Utils.escapeHtml(task.zoteroPage)} 页">📖 P.${Utils.escapeHtml(task.zoteroPage)}</span>` : ''}
          ${linkWarningHtml}
        </div>
        ${progressHtml}
        <div class="kanban-task-actions">
          <button type="button" class="kanban-edit" aria-label="编辑任务">编辑</button>
          <button type="button" class="kanban-delete" aria-label="删除任务">删除</button>
        </div>
      </div>
    `;
  },

  // Render date filter results (flat list, not grouped)
  renderDateFilterResults(tasks, dateStr) {
    const container = document.getElementById('task-list');
    const emptyState = document.getElementById('empty-state');
    if (tasks.length === 0) {
      container.innerHTML = '';
      emptyState.classList.remove('hidden');
      return;
    }
    emptyState.classList.add('hidden');
    container.innerHTML = '';
    const section = {
      key: 'date',
      title: Utils.formatRelativeDate(dateStr) || Utils.formatDate(dateStr),
      icon: '📅',
      className: 'section-today'
    };
    container.appendChild(this.createSectionElement(section, tasks));
  },

  // Create section element with incremental DOM node reuse & large completed list folding
  createSectionElement(section, tasks, existingCards = null) {
    const sectionEl = document.createElement('div');
    sectionEl.className = `task-section ${section.className}`;
    sectionEl.dataset.section = section.key;

    sectionEl.innerHTML = `
      <div class="task-section-header">
        <div class="task-section-title">
          <span>${section.icon}</span>
          <span>${section.title}</span>
          <span class="task-section-count">${tasks.length}</span>
        </div>
        <svg class="task-section-toggle" viewBox="0 0 24 24" width="20" height="20">
          <path fill="currentColor" d="M7.41 8.59L12 13.17l4.59-4.58L18 10l-6 6-6-6 1.41-1.41z"/>
        </svg>
      </div>
      <div class="task-section-content" data-section="${section.key}"></div>
    `;

    const header = sectionEl.querySelector('.task-section-header');
    header.addEventListener('click', () => {
      sectionEl.classList.toggle('collapsed');
    });

    const content = sectionEl.querySelector('.task-section-content');
    const taskFrag = document.createDocumentFragment();
    const limit = section.key === 'completed' && !this._showAllCompleted && tasks.length > 30 ? 30 : tasks.length;

    for (let i = 0; i < limit; i++) {
      const task = tasks[i];
      const existing = existingCards?.get(task.id);
      const sig = typeof TaskCardRenderer !== 'undefined' ? TaskCardRenderer.computeRenderSignature?.(task, this) : null;
      if (existing && sig && existing.dataset.renderSig === sig) {
        taskFrag.appendChild(existing);
      } else {
        taskFrag.appendChild(this.createTaskCard(task));
      }
    }

    if (limit < tasks.length) {
      const expandBtn = document.createElement('button');
      expandBtn.type = 'button';
      expandBtn.className = 'btn-expand-completed';
      expandBtn.textContent = `展开其余 ${tasks.length - limit} 项已完成任务`;
      taskFrag.appendChild(expandBtn);
    }

    content.appendChild(taskFrag);
    return sectionEl;
  },

  // Highlight matching search query text
  highlightText(text) {
    if (!text) return '';
    const query = (this.currentSearch || '').trim();
    const escapedText = Utils.escapeHtml(text);
    if (!query) return escapedText;

    const escapedQuery = Utils.escapeHtml(query);
    const regex = new RegExp(`(${escapedQuery.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi');
    return escapedText.replace(regex, '<mark class="search-highlight">$1</mark>');
  },

  // Create task card element
  createTaskCard(task) {
    if (typeof TaskCardRenderer !== 'undefined' && typeof TaskCardRenderer.createTaskCard === 'function') {
      return TaskCardRenderer.createTaskCard(task, this);
    }
    return document.createElement('div');
  }
};

if (typeof window !== 'undefined') {
  window.UIViews = UIViews;
}

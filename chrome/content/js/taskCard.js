/**
 * Zotero TaskFlow - Task Card Component
 * Renders clean layered task cards with academic badges, smart collapsible subtasks,
 * live focus timer pills, quick reschedule chips, and Zotero deep actions.
 */
(function (global) {
  const TaskCardRenderer = {
    computeRenderSignature(task, ui) {
      const isSelected = typeof TaskManager !== 'undefined' && TaskManager.isSelectionMode?.() && TaskManager.isTaskSelected?.(task.id);
      const isRunning = typeof TimeTracking !== 'undefined' && TimeTracking.isTimerRunning?.(task.id);
      const expanded = ui?._expandedSubtasks?.has(task.id) ? ui._expandedSubtasks.get(task.id) : !task.completed;
      return JSON.stringify([
        task.title,
        task.description,
        task.completed,
        task.dueDate,
        task.dueTime,
        task.priority,
        task.category,
        task.academicType,
        task.subtasks,
        task.tags,
        task.repeat,
        task.reminder?.enabled,
        task.timeEntries?.length || 0,
        task.zoteroItemKey,
        task.zoteroItemTitle,
        task.zoteroAuthors,
        task.zoteroYear,
        task.zoteroPublication,
        task.zoteroPage,
        task.zoteroQuote,
        task.zoteroLinkStatus,
        task.zoteroAnnotationKey,
        isSelected,
        isRunning,
        expanded,
        ui?.currentSearch || ''
      ]);
    },

    createTaskCard(task, uiContext) {
      const ui = uiContext || (typeof UI !== 'undefined' ? UI : { highlightText: (t) => Utils.escapeHtml(t) });
      const card = document.createElement('div');
      const isAcademic = !!(task.zoteroItemKey || (task.academicType && task.academicType !== 'general'));
      const isRunning = typeof TimeTracking !== 'undefined' && TimeTracking.isTimerRunning?.(task.id);
      card.className = `task-card ${task.completed ? 'completed' : ''} ${isAcademic ? 'task-card-academic' : ''} ${isRunning ? 'is-timing' : ''}`;
      card.dataset.taskId = task.id;
      card.dataset.renderSig = this.computeRenderSignature(task, ui);
      card.setAttribute('draggable', 'true');

      if (task.academicType) {
        card.dataset.academicType = task.academicType;
      } else if (task.zoteroItemKey) {
        card.dataset.academicType = 'literature_reading';
      }

      if (typeof TaskManager !== 'undefined' && TaskManager.isSelectionMode?.()) {
        card.classList.add('selectable');
        if (TaskManager.isTaskSelected?.(task.id)) {
          card.classList.add('selected');
        }
      }

      if (!task.completed && Utils.isOverdue(task.dueDate)) {
        card.classList.add('overdue');
      }

      card.style.setProperty('--priority-color', Utils.getPriorityColor(task.priority));

      const academicTypeConfig = {
        literature_reading: { label: '📖 论文研读', className: 'reading' },
        writing: { label: '✍️ 论文写作', className: 'writing' },
        experiment: { label: '🔬 实验复现', className: 'experiment' },
        submission: { label: '⏰ 截稿 DDL', className: 'submission' },
        peer_review: { label: '📑 同行审稿', className: 'review' },
        general: { label: '📌 学术待办', className: 'general' }
      };
      let academicTypeHtml = '';
      const activeType = task.academicType || (task.zoteroItemKey ? 'literature_reading' : null);
      if (activeType && academicTypeConfig[activeType] && activeType !== 'general') {
        const conf = academicTypeConfig[activeType];
        academicTypeHtml = `<span class="task-academic-pill ${conf.className}">${conf.label}</span>`;
      }

      let dueDateHtml = '';
      if (task.dueDate) {
        const relativeDate = Utils.formatRelativeDate(task.dueDate);
        let dateClass = '';
        if (Utils.isOverdue(task.dueDate) && !task.completed) dateClass = 'overdue';
        if (Utils.isToday(task.dueDate)) dateClass = 'today';

        dueDateHtml = `
          <span class="task-due-date ${dateClass}" title="截止日期：${Utils.escapeHtml(task.dueDate)}">
            <svg viewBox="0 0 24 24" width="12" height="12">
              <path fill="currentColor" d="M11.99 2C6.47 2 2 6.48 2 12s4.47 10 9.99 10C17.52 22 22 17.52 22 12S17.52 2 11.99 2zM12 20c-4.42 0-8-3.58-8-8s3.58-8 8-8 8 3.58 8 8-3.58 8-8 8zm.5-13H11v6l5.25 3.15.75-1.23-4.5-2.67z"/>
            </svg>
            ${relativeDate}${task.dueTime ? ` ${Utils.escapeHtml(task.dueTime)}` : ''}
          </span>
        `;
      }

      const priorityHtml = `
        <span class="task-priority ${Utils.escapeHtml(task.priority)}">
          ${Utils.getPriorityLabel(task.priority)}
        </span>
      `;

      const categoryHtml = task.category ? `<span class="task-category">${ui.highlightText(task.category)}</span>` : '';

      const progress = typeof TaskManager !== 'undefined' ? TaskManager.getSubtaskProgress(task) : null;
      const hasSubtasks = Boolean(task.subtasks && task.subtasks.length > 0);
      const isExpanded = ui?._expandedSubtasks?.has(task.id)
        ? ui._expandedSubtasks.get(task.id)
        : !task.completed;

      const subtaskItems = hasSubtasks ? task.subtasks.map(st => `
        <div class="card-subtask-item ${st.completed ? 'completed' : ''}">
          <button type="button" class="card-subtask-checkbox ${st.completed ? 'checked' : ''}" role="checkbox" aria-checked="${Boolean(st.completed)}" aria-label="${st.completed ? '标记子任务为未完成' : '标记子任务为已完成'}" data-subtask-id="${Utils.escapeHtml(st.id)}"></button>
          <span class="card-subtask-text">${ui.highlightText(st.title)}</span>
          <button type="button" class="btn-card-delete-subtask" data-subtask-id="${Utils.escapeHtml(st.id)}" title="删除子任务">×</button>
        </div>
      `).join('') : '';

      const progressHeader = progress ? `
        <div class="subtask-progress">
          <button type="button" class="subtask-progress-toggle" data-task-id="${Utils.escapeHtml(task.id)}" aria-expanded="${Boolean(isExpanded)}" title="${isExpanded ? '收起子任务' : '展开子任务'}">
            <span class="subtask-toggle-arrow">${isExpanded ? '▾' : '▸'}</span>
            <span class="subtask-progress-text">子任务 ${progress.completed}/${progress.total}</span>
          </button>
          <div class="subtask-progress-bar">
            <div class="subtask-progress-fill" style="width: ${progress.percentage}%"></div>
          </div>
        </div>
      ` : '';

      let subtaskHtml = '';
      if (hasSubtasks || !task.completed) {
        subtaskHtml = `
          ${progressHeader}
          <div class="card-subtasks-container ${isExpanded ? '' : 'is-collapsed'}">
            ${subtaskItems}
            ${!task.completed ? `
              <div class="card-add-subtask-row">
                <input type="text" class="card-add-subtask-input" placeholder="+ 添加子任务 (按 Enter 确认)" data-task-id="${Utils.escapeHtml(task.id)}" autocomplete="off" />
              </div>
            ` : ''}
          </div>
        `;
      }

      const reminderHtml = task.reminder?.enabled ? '<span class="task-reminder-indicator" title="已设置提醒">🔔</span>' : '';
      const tagsHtml = typeof Tags !== 'undefined' ? Tags.renderTagBadges(task.tags) : '';
      const repeatHtml = typeof Recurring !== 'undefined' ? Recurring.renderRepeatBadge(task.repeat) : '';
      const timeHtml = typeof TimeTracking !== 'undefined' ? TimeTracking.renderTimeStats(task) : '';
      const liveTimerHtml = isRunning
        ? `<span class="live-timer-pill" data-live-timer="${Utils.escapeHtml(task.id)}">⏱ ${TimeTracking.formatDurationShort(TimeTracking.getElapsedTime(task.id))}</span>`
        : '';

      const quickRescheduleHtml = !task.completed ? `
        <div class="task-quick-reschedule">
          <button type="button" class="btn-quick-reschedule" data-days="0" title="设为今天截止">今天</button>
          <button type="button" class="btn-quick-reschedule" data-days="1" title="设为明天截止">明天</button>
          <button type="button" class="btn-quick-reschedule" data-days="3" title="延后 3 天">+3天</button>
        </div>
      ` : '';

      let zoteroBadgeHtml = '';
      if (task.zoteroItemKey || task.zoteroItemTitle) {
        const pageChip = task.zoteroPage ? `<span class="zotero-badge-page" title="关联文献 PDF 锚点页码">P.${Utils.escapeHtml(task.zoteroPage)}</span>` : '';
        const authorYear = [task.zoteroAuthors, task.zoteroYear].filter(Boolean).join(' · ');
        const authorChip = authorYear ? `<span class="zotero-badge-author-year" title="作者/年份">${ui.highlightText(authorYear)}</span>` : '';
        const pubChip = task.zoteroPublication ? `<span class="zotero-badge-pub" title="发表期刊/会议">${ui.highlightText(task.zoteroPublication)}</span>` : '';
        const openPdfBtn = (task.zoteroPdfUri || task.zoteroItemKey) ?
          `<button type="button" class="btn-card-open-pdf" data-item-key="${Utils.escapeHtml(task.zoteroItemKey || '')}" data-page="${Utils.escapeHtml(task.zoteroPage || '')}" title="在 Zotero 阅读器中返回原文位置">${task.zoteroAnnotationKey ? '↗ 回到批注' : '📖 伴读'}</button>` : '';

        const quoteHtml = task.zoteroQuote ? `
          <blockquote class="task-lit-quote" title="论文关键摘录/观点">
            <span class="quote-mark">“</span>${ui.highlightText(task.zoteroQuote)}<span class="quote-mark">”</span>
          </blockquote>
        ` : '';

        zoteroBadgeHtml = `
          <div class="task-zotero-badge-card" data-item-key="${Utils.escapeHtml(task.zoteroItemKey || '')}">
            <div class="task-zotero-badge-main" title="点击在 Zotero 文献库中高亮定位：${Utils.escapeHtml(task.zoteroItemTitle || '')}">
              <span class="zotero-badge-icon">📄</span>
              <span class="zotero-badge-title">${ui.highlightText(task.zoteroItemTitle || '关联文献')}</span>
              ${['missing', 'trashed'].includes(task.zoteroLinkStatus) ? `<span class="zotero-link-warning">${task.zoteroLinkStatus === 'trashed' ? '文献在回收站' : '文献已删除'}</span>` : ''}
              ${pageChip}
              ${authorChip}
              ${pubChip}
              ${openPdfBtn}
            </div>
            ${quoteHtml}
          </div>
        `;
      }

      card.innerHTML = `
        <button type="button" class="task-checkbox ${task.completed ? 'checked' : ''}" role="checkbox" aria-checked="${Boolean(task.completed)}" aria-label="${task.completed ? '标记任务为未完成' : '标记任务为已完成'}" title="${task.completed ? '标记为未完成' : '标记为已完成'}"></button>
        <div class="task-content">
          <div class="task-title-row">
            <div class="task-title">
              ${academicTypeHtml}
              ${ui.highlightText(task.title)}
              ${reminderHtml}
              ${repeatHtml}
            </div>
            <button type="button" class="task-action delete task-quick-remove" aria-label="从 TaskFlow 移除此任务并保留关联的 Zotero 文献" title="仅移除 TaskFlow 任务，不删除关联的 Zotero 文献">移除</button>
          </div>
          ${task.description ? `<div class="task-description">${ui.highlightText(task.description)}</div>` : ''}
          ${zoteroBadgeHtml}
          ${subtaskHtml}
          ${tagsHtml ? `<div class="task-tags">${tagsHtml}</div>` : ''}
          <div class="task-meta">
            ${dueDateHtml}
            ${priorityHtml}
            ${categoryHtml}
            ${timeHtml}
            ${liveTimerHtml}
            ${quickRescheduleHtml}
          </div>
        </div>
        <div class="task-actions">
          ${task.zoteroItemKey ? `
            <button class="task-action zotero-copy-citation" title="复制文献学术引用 (Shift+点击复制 BibTeX)" data-item-key="${Utils.escapeHtml(task.zoteroItemKey)}">
              <svg viewBox="0 0 24 24" width="15" height="15">
                <path fill="currentColor" d="M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z"/>
              </svg>
            </button>
            <button class="task-action zotero-sync-note" title="同步待办至 Zotero 文献笔记 (支持云同步)" data-item-key="${Utils.escapeHtml(task.zoteroItemKey)}">
              <svg viewBox="0 0 24 24" width="15" height="15">
                <path fill="currentColor" d="M14 2H6c-1.1 0-1.99.9-1.99 2L4 20c0 1.1.89 2 1.99 2H18c1.1 0 2-.9 2-2V8l-6-6zm2 16H8v-2h8v2zm0-4H8v-2h8v2zm-3-5V3.5L18.5 9H13z"/>
              </svg>
            </button>
            <button class="task-action zotero-locate" title="在 Zotero 中定位该文献" data-item-key="${Utils.escapeHtml(task.zoteroItemKey)}">
              <svg viewBox="0 0 24 24" width="15" height="15">
                <path fill="currentColor" d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5c-1.38 0-2.5-1.12-2.5-2.5s1.12-2.5 2.5-2.5 2.5 1.12 2.5 2.5-1.12 2.5-2.5 2.5z"/>
              </svg>
            </button>
          ` : ''}
          <button class="task-action timer" title="${isRunning ? '停止计时' : '开始计时'}" data-task-id="${Utils.escapeHtml(task.id)}">
            ${isRunning ? `
              <svg viewBox="0 0 24 24" width="15" height="15">
                <path fill="currentColor" d="M6 19h4V5H6v14zm8-14v14h4V5h-4z"/>
              </svg>
            ` : `
              <svg viewBox="0 0 24 24" width="15" height="15">
                <path fill="currentColor" d="M15 1H9v2h6V1zm-4 13h2V8h-2v6zm8.03-6.61l1.42-1.42c-.43-.51-.9-.99-1.41-1.41l-1.42 1.42C16.07 4.74 14.12 4 12 4c-4.97 0-9 4.03-9 9s4.02 9 9 9 9-4.03 9-9c0-2.12-.74-4.07-1.97-5.61zM12 20c-3.87 0-7-3.13-7-7s3.13-7 7-7 7 3.13 7 7-3.13 7-7 7z"/>
              </svg>
            `}
          </button>
          <button class="task-action duplicate" title="复制">
            <svg viewBox="0 0 24 24" width="16" height="16">
              <path fill="currentColor" d="M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z"/>
            </svg>
          </button>
          <button class="task-action edit" title="编辑">
            <svg viewBox="0 0 24 24" width="16" height="16">
              <path fill="currentColor" d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04c.39-.39.39-1.02 0-1.41l-2.34-2.34c-.39-.39-1.02-.39-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z"/>
            </svg>
          </button>
        </div>
      `;

      return card;
    }
  };

  if (typeof global !== 'undefined') {
    global.TaskCardRenderer = TaskCardRenderer;
  }
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));

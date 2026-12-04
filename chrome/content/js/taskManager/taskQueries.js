// Task Queries, Filtering, Sorting and Grouping submodule for TaskManager

const TaskQueries = {
  // Filter tasks
  getFilteredTasks(filters = {}) {
    let filtered = [...this._tasks];
    if (filters.showCompleted === false && filters.status !== 'completed') {
      filtered = filtered.filter(t => !t.completed);
    }

    // Filter by search query
    if (filters.search) {
      const query = filters.search.toLowerCase();
      filtered = filtered.filter(t =>
        (t.title || '').toLowerCase().includes(query) ||
        (t.description || '').toLowerCase().includes(query) ||
        (t.category || '').toLowerCase().includes(query) ||
        (t.zoteroItemTitle || '').toLowerCase().includes(query) ||
        (t.tags || []).some(tag => {
          const resolved = typeof Tags !== 'undefined' ? Tags.getAllTags().find(t => t.id === tag) : null;
          return String(resolved?.name || tag).toLowerCase().includes(query);
        })
      );
    }

    // Filter by priority
    if (filters.priority && filters.priority !== 'all') {
      filtered = filtered.filter(t => t.priority === filters.priority);
    }

    // Filter by category
    if (filters.category && filters.category !== 'all') {
      filtered = filtered.filter(t => t.category === filters.category || t.academicType === filters.category);
    }

    // Filter by literature
    const litKey = filters.literatureKey || this._literatureFilter;
    if (litKey) {
      if (litKey === '__has_literature__') {
        filtered = filtered.filter(t => Boolean(t.zoteroItemKey));
      } else {
        filtered = filtered.filter(t => t.zoteroItemKey === litKey);
      }
    }

    // Filter by academic type
    if (filters.academicType && filters.academicType !== 'all') {
      if (filters.academicType === 'linked') {
        filtered = filtered.filter(t => Boolean(t.zoteroItemKey));
      } else {
        filtered = filtered.filter(t => (t.academicType || (t.zoteroItemKey ? 'literature_reading' : 'general')) === filters.academicType);
      }
    }

    // Filter by status
    if (filters.status) {
      switch (filters.status) {
        case 'literature':
          filtered = filtered.filter(t => Boolean(t.zoteroItemKey) || (t.academicType && t.academicType !== 'generic'));
          break;
        case 'today':
          filtered = filtered.filter(t => !t.completed && Utils.isToday(t.dueDate));
          break;
        case 'upcoming':
          filtered = filtered.filter(t => !t.completed && t.dueDate && !Utils.isOverdue(t.dueDate) && !Utils.isToday(t.dueDate));
          break;
        case 'completed':
          filtered = filtered.filter(t => t.completed);
          break;
        case 'overdue':
          filtered = filtered.filter(t => !t.completed && Utils.isOverdue(t.dueDate));
          break;
        case 'all':
        default:
          // No filter
          break;
      }
    }

    // Filter by date (for calendar view)
    if (filters.date) {
      filtered = filtered.filter(t => t.dueDate === filters.date);
    }

    return filtered;
  },

  // Sort tasks
  getSortedTasks(tasks, sortOrder = 'dueDate') {
    const sorted = [...tasks];

    sorted.sort((a, b) => {
      // Completed tasks always go to bottom
      if (a.completed !== b.completed) {
        return a.completed ? 1 : -1;
      }

      switch (sortOrder) {
        case 'dueDate':
          // Tasks without dates go to bottom
          if (!a.dueDate && !b.dueDate) return 0;
          if (!a.dueDate) return 1;
          if (!b.dueDate) return -1;
          const da = Utils.parseLocalDate ? Utils.parseLocalDate(a.dueDate) : new Date(a.dueDate);
          const db = Utils.parseLocalDate ? Utils.parseLocalDate(b.dueDate) : new Date(b.dueDate);
          return da - db;

        case 'priority':
          const priorityOrder = { high: 0, medium: 1, low: 2 };
          const pa = priorityOrder[a.priority] ?? 1;
          const pb = priorityOrder[b.priority] ?? 1;
          return pa - pb;

        case 'created':
          return new Date(b.createdAt) - new Date(a.createdAt);

        case 'alpha':
          return a.title.localeCompare(b.title);

        case 'order':
          return (a.order || 0) - (b.order || 0);

        default:
          return 0;
      }
    });

    return sorted;
  },

  // Group tasks by section (overdue, today, upcoming, completed)
  getGroupedTasks(filters = {}) {
    const filtered = this.getFilteredTasks(filters);
    const sorted = this.getSortedTasks(filtered, filters.sortOrder || 'order');

    const groups = {
      overdue: [],
      today: [],
      upcoming: [],
      completed: []
    };

    sorted.forEach(task => {
      if (task.completed) {
        groups.completed.push(task);
      } else if (Utils.isOverdue(task.dueDate)) {
        groups.overdue.push(task);
      } else if (Utils.isToday(task.dueDate)) {
        groups.today.push(task);
      } else if (task.dueDate) {
        groups.upcoming.push(task);
      } else {
        // Tasks without due date go to upcoming
        groups.upcoming.push(task);
      }
    });

    return groups;
  },

  // Get tasks for kanban view
  getKanbanTasks(filters = {}) {
    const tasks = this.getSortedTasks(this.getFilteredTasks(filters), filters.sortOrder || 'order');

    return {
      overdue: tasks.filter(t => !t.completed && this.getKanbanStatus(t) === 'overdue'),
      todo: tasks.filter(t => !t.completed && this.getKanbanStatus(t) === 'todo'),
      'in-progress': tasks.filter(t => !t.completed && this.getKanbanStatus(t) === 'in-progress'),
      done: tasks.filter(t => t.completed || this.getKanbanStatus(t) === 'done')
    };
  },

  // Resolve a task's kanban column with explicit user drag priority
  getKanbanStatus(task) {
    if (!task) return 'todo';
    if (task.completed || task.status === 'done') return 'done';

    // 1. Explicit user status takes priority (from kanban drag or explicit setting)
    if (task.statusExplicit && ['todo', 'in-progress', 'overdue'].includes(task.status)) {
      return task.status;
    }
    if (task.status === 'in-progress' || task.status === 'overdue') {
      return task.status;
    }

    // 2. Inferred status from date and subtask progress
    if (Utils.isOverdue(task.dueDate)) {
      return 'overdue';
    }

    if (task.subtasks?.length > 0 && task.subtasks.some(st => st.completed) && !task.subtasks.every(st => st.completed)) {
      return 'in-progress';
    }

    return 'todo';
  },

  // Get task counts
  getCounts() {
    const tasks = this._tasks;
    return {
      total: tasks.length,
      completed: tasks.filter(t => t.completed).length,
      incomplete: tasks.filter(t => !t.completed).length,
      overdue: tasks.filter(t => !t.completed && Utils.isOverdue(t.dueDate)).length,
      today: tasks.filter(t => !t.completed && Utils.isToday(t.dueDate)).length
    };
  },

  // Get tasks for a specific date
  getTasksForDate(dateStr) {
    return this._tasks.filter(t => t.dueDate === dateStr);
  },

  // Get subtask progress
  getSubtaskProgress(task) {
    if (!task.subtasks || task.subtasks.length === 0) {
      return null;
    }

    const total = task.subtasks.length;
    const completed = task.subtasks.filter(st => st.completed).length;

    return {
      total,
      completed,
      percentage: Math.round((completed / total) * 100)
    };
  },

  // Get tasks organized into 4 Eisenhower matrix quadrants
  getMatrixTasks(filters = {}) {
    const tasks = this.getSortedTasks(this.getFilteredTasks({ ...filters, showCompleted: false }), filters.sortOrder || 'dueDate')
      .filter(t => !t.completed);
    const soonLimit = new Date();
    soonLimit.setDate(soonLimit.getDate() + 3);
    const soonIso = Utils.toDateISO(soonLimit);

    const quadrants = {
      'do-first': [],
      schedule: [],
      delegate: [],
      later: []
    };

    for (const task of tasks) {
      const isUrgent = Boolean(task.dueDate && (Utils.isOverdue(task.dueDate) || task.dueDate <= soonIso));
      const isImportant = task.priority === 'high' || task.academicType === 'submission' || task.academicType === 'peer_review';
      if (isImportant && isUrgent) quadrants['do-first'].push(task);
      else if (isImportant) quadrants.schedule.push(task);
      else if (isUrgent) quadrants.delegate.push(task);
      else quadrants.later.push(task);
    }
    return quadrants;
  },

  // Group tasks by linked Zotero literature item
  getLiteratureGroups(filters = {}) {
    const tasks = this.getSortedTasks(this.getFilteredTasks(filters), filters.sortOrder || 'dueDate');
    const groupsMap = new Map();
    const unlinked = [];

    for (const task of tasks) {
      if (!task.zoteroItemKey) {
        unlinked.push(task);
        continue;
      }
      const key = `${task.zoteroLibraryID || 1}:${task.zoteroItemKey}`;
      if (!groupsMap.has(key)) {
        groupsMap.set(key, {
          key: task.zoteroItemKey,
          libraryID: task.zoteroLibraryID || 1,
          title: task.zoteroItemTitle || task.title,
          authors: task.zoteroAuthors || '',
          year: task.zoteroYear || '',
          publication: task.zoteroPublication || '',
          zoteroUri: task.zoteroUri || '',
          pdfUri: task.zoteroPdfUri || '',
          linkStatus: task.zoteroLinkStatus || 'active',
          tasks: [],
          completed: 0,
          studyMs: 0
        });
      }
      const group = groupsMap.get(key);
      group.tasks.push(task);
      if (task.completed) group.completed++;
      if (!group.pdfUri && task.zoteroPdfUri) group.pdfUri = task.zoteroPdfUri;
      group.studyMs += (task.timeEntries || []).reduce((sum, e) => sum + (e.duration || 0), 0);
    }

    const groups = [...groupsMap.values()].sort((a, b) => {
      const aPending = a.tasks.length - a.completed;
      const bPending = b.tasks.length - b.completed;
      if ((aPending > 0) !== (bPending > 0)) return aPending > 0 ? -1 : 1;
      return bPending - aPending;
    });

    if (unlinked.length) {
      groups.push({
        key: '__unlinked__',
        libraryID: 0,
        title: '通用科研与独立待办（未关联文献）',
        authors: '',
        year: '',
        publication: '',
        zoteroUri: '',
        pdfUri: '',
        linkStatus: 'active',
        tasks: unlinked,
        completed: unlinked.filter(t => t.completed).length,
        studyMs: unlinked.reduce((sum, t) => sum + (t.timeEntries || []).reduce((s, e) => s + (e.duration || 0), 0), 0)
      });
    }
    return groups;
  }
};

if (typeof window !== 'undefined') {
  window.TaskQueries = TaskQueries;
}


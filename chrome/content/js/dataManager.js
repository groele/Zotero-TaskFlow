// Data Manager - Export, Import, Clear, and Statistics

const DataManager = {
  // Export all data to JSON (including tasks, settings, customTags, customTemplates, searchHistory, activeTimers)
  async exportData() {
    const data = await Storage.getAll();
    const extraData = data;

    const exportData = {
      version: '3.0.0',
      exportDate: new Date().toISOString(),
      tasks: data.tasks,
      settings: data.settings,
      customTags: extraData.customTags || [],
      customTemplates: extraData.customTemplates || [],
      searchHistory: extraData.searchHistory || [],
      activeTimers: extraData.activeTimers || {}
    };

    const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);

    const a = document.createElement('a');
    a.href = url;
    a.download = `taskflow-backup-${Utils.getTodayISO()}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    return true;
  },

  // Import data from JSON file
  async importData(file, mode = 'merge') {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();

      reader.onload = async (e) => {
        try {
          const importData = JSON.parse(e.target.result);

          const saved = await Storage.saveAll({ importRequest: { payload: importData, mode } });
          const imported = saved.importResult.imported;
          if (mode === 'replace') TaskManager.clearUndo();

          // Reload in-memory modules
          try {
            await TaskManager.loadTasks();
            if (typeof Tags !== 'undefined' && Tags.loadCustomTags) await Tags.loadCustomTags();
            if (typeof Templates !== 'undefined' && Templates.loadCustomTemplates) await Templates.loadCustomTemplates();
            if (typeof Advanced !== 'undefined') await Advanced.loadSearchHistory();
          } catch (error) { Diagnostics.report('刷新导入结果（备份已导入）', error); }

          resolve({
            imported,
            mode: mode
          });
        } catch (error) {
          reject(new Error('解析文件失败：' + error.message));
        }
      };

      reader.onerror = () => {
        reject(new Error('读取文件失败'));
      };

      reader.readAsText(file);
    });
  },

  // Clear all tasks
  async clearAllTasks() {
    await Storage.saveAll({ tasks: [], activeTimers: {} });
    TaskManager.clearUndo();
    try { await TaskManager.loadTasks(); }
    catch (error) { Diagnostics.report('刷新任务列表（任务已清空）', error); }
    return true;
  },

  // Get statistics
  async getStats() {
    const tasks = (await Storage.getAll()).tasks;
    const now = new Date();
    const today = Utils.getTodayISO();

    // Basic counts
    const total = tasks.length;
    const completed = tasks.filter(t => t.completed).length;
    const incomplete = total - completed;
    const overdue = tasks.filter(t => !t.completed && Utils.isOverdue(t.dueDate)).length;
    const todayTasks = tasks.filter(t => !t.completed && Utils.isToday(t.dueDate)).length;

    // Completion rate
    const completionRate = total > 0 ? Math.round((completed / total) * 100) : 0;

    // Category distribution
    const categories = Object.create(null);
    tasks.forEach(t => {
      const cat = t.category || '未分类';
      categories[cat] = (categories[cat] || 0) + 1;
    });

    // Priority distribution
    const priorities = { high: 0, medium: 0, low: 0 };
    tasks.forEach(t => {
      if (Object.hasOwn(priorities, t.priority)) {
        priorities[t.priority]++;
      }
    });

    // Weekly completion trend (last 7 days)
    const weeklyTrend = [];
    for (let i = 6; i >= 0; i--) {
      const date = new Date(now);
      date.setDate(date.getDate() - i);
      const dateStr = Utils.toDateISO(date);
      const dayCompleted = tasks.filter(t =>
        t.completed && t.completedAt && Utils.toDateISO(new Date(t.completedAt)) === dateStr
      ).length;
      weeklyTrend.push({
        date: dateStr,
        day: ['日', '一', '二', '三', '四', '五', '六'][date.getDay()],
        count: dayCompleted
      });
    }

    // Average completion time (for completed tasks with due date)
    const completedWithDate = tasks.filter(t => t.completed && t.dueDate && t.completedAt);
    let avgDaysEarly = 0;
    if (completedWithDate.length > 0) {
      const totalDaysEarly = completedWithDate.reduce((sum, t) => {
        const due = Utils.parseLocalDate(t.dueDate);
        const completedRaw = new Date(t.completedAt);
        if (!due || Number.isNaN(due.getTime()) || Number.isNaN(completedRaw.getTime())) return sum;
        const completedDay = new Date(completedRaw.getFullYear(), completedRaw.getMonth(), completedRaw.getDate());
        return sum + Math.round((due - completedDay) / (1000 * 60 * 60 * 24));
      }, 0);
      avgDaysEarly = Math.round(totalDaysEarly / completedWithDate.length * 10) / 10;
    }

    // Total focused study time & academic type counts
    let totalStudyMs = 0;
    const academicTypes = {
      literature_reading: { label: '📖 论文研读', count: 0 },
      writing: { label: '✍️ 论文写作', count: 0 },
      experiment: { label: '🔬 实验复现', count: 0 },
      submission: { label: '⏰ 截稿 DDL', count: 0 },
      peer_review: { label: '📑 同行审稿', count: 0 },
      general: { label: '📌 通用待办', count: 0 }
    };
    let linkedPapersCount = 0;
    const linkedKeys = new Set();
    tasks.forEach(t => {
      totalStudyMs += (t.timeEntries || []).reduce((sum, e) => sum + (e.duration || 0), 0);
      const aType = t.academicType || (t.zoteroItemKey ? 'literature_reading' : 'general');
      if (Object.hasOwn(academicTypes, aType)) academicTypes[aType].count++;
      if (t.zoteroItemKey) linkedKeys.add(`${t.zoteroLibraryID || 1}:${t.zoteroItemKey}`);
    });
    linkedPapersCount = linkedKeys.size;

    return {
      total,
      completed,
      incomplete,
      overdue,
      todayTasks,
      completionRate,
      categories,
      priorities,
      weeklyTrend,
      avgDaysEarly,
      totalStudyMs,
      academicTypes,
      linkedPapersCount
    };
  },

  // Generate stats HTML
  async renderStats() {
    const stats = await this.getStats();
    const maxTrend = Math.max(1, ...stats.weeklyTrend.map(d => d.count));
    const studyHours = (stats.totalStudyMs / 3600000).toFixed(1);
    const studyMins = Math.round(stats.totalStudyMs / 60000);
    const studyText = stats.totalStudyMs >= 3600000 ? `${studyHours}h` : `${studyMins}m`;
    const ringRadius = 42;
    const ringCircumference = 2 * Math.PI * ringRadius;
    const ringOffset = ringCircumference * (1 - stats.completionRate / 100);

    return `
      <div class="stats-container">
        <div class="stats-header">
          <div class="stats-header-title">
            <h3>学术科研效能仪表盘</h3>
            <span class="stats-header-sub">已关联 ${stats.linkedPapersCount} 篇 Zotero 文献 · 累计专注 ${studyText}</span>
          </div>
          <div class="stats-header-actions">
            <button type="button" id="btn-copy-weekly-report" class="btn-stats-report" onclick="CommandPalette?.copyWeeklyReport?.()">📋 复制本周科研周报</button>
            <button id="btn-close-stats" class="btn-icon" title="关闭">
              <svg viewBox="0 0 24 24" width="20" height="20">
                <path fill="currentColor" d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/>
              </svg>
            </button>
          </div>
        </div>

        <div class="stats-overview">
          <div class="stat-card">
            <div class="stat-number">${stats.total}</div>
            <div class="stat-label">总任务</div>
          </div>
          <div class="stat-card completed">
            <div class="stat-number">${stats.completed}</div>
            <div class="stat-label">已完成</div>
          </div>
          <div class="stat-card pending">
            <div class="stat-number">${stats.incomplete}</div>
            <div class="stat-label">待完成</div>
          </div>
          <div class="stat-card overdue">
            <div class="stat-number">${stats.overdue}</div>
            <div class="stat-label">已逾期</div>
          </div>
        </div>

        <div class="stats-progress stats-ring-card">
          <div class="stats-ring-wrap">
            <svg class="stats-ring-svg" viewBox="0 0 100 100" width="96" height="96">
              <circle class="stats-ring-track" cx="50" cy="50" r="${ringRadius}" stroke-width="9" fill="none"/>
              <circle class="stats-ring-fill" cx="50" cy="50" r="${ringRadius}" stroke-width="9" fill="none"
                stroke-dasharray="${ringCircumference.toFixed(2)}"
                stroke-dashoffset="${ringOffset.toFixed(2)}"
                transform="rotate(-90 50 50)"/>
            </svg>
            <div class="stats-ring-value">${stats.completionRate}%</div>
          </div>
          <div class="stats-ring-details">
            <div class="progress-label">
              <span>总体完成率</span>
              <span>${stats.completed} / ${stats.total}</span>
            </div>
            <div class="progress-bar">
              <div class="progress-fill" style="width: ${stats.completionRate}%"></div>
            </div>
            <div class="stats-ring-kpis">
              <span>⏱ 累计专注：<strong>${studyText}</strong></span>
              <span>📚 关联文献：<strong>${stats.linkedPapersCount} 篇</strong></span>
              <span>📊 平均提前：<strong>${stats.avgDaysEarly} 天</strong></span>
              <span>📅 今日待办：<strong>${stats.todayTasks} 项</strong></span>
            </div>
          </div>
        </div>

        <div class="stats-chart">
          <h4>近 7 天完成趋势</h4>
          <div class="chart-bars">
            ${stats.weeklyTrend.map(day => {
              const heightPct = day.count > 0 ? Math.max(14, Math.round((day.count / maxTrend) * 100)) : 4;
              return `
                <div class="chart-bar-group">
                  <div class="chart-bar-track">
                    <div class="chart-bar" style="height: ${heightPct}%">
                      <span class="chart-value">${day.count}</span>
                    </div>
                  </div>
                  <span class="chart-label">${day.day}</span>
                </div>
              `;
            }).join('')}
          </div>
        </div>

        <div class="stats-distribution">
          <h4>优先级与学术场景分布</h4>
          <div class="distribution-bars">
            <div class="dist-item">
              <span class="dist-label high">高优先级</span>
              <div class="dist-bar">
                <div class="dist-fill high" style="width: ${stats.total > 0 ? (stats.priorities.high / stats.total * 100) : 0}%"></div>
              </div>
              <span class="dist-count">${stats.priorities.high}</span>
            </div>
            <div class="dist-item">
              <span class="dist-label medium">中优先级</span>
              <div class="dist-bar">
                <div class="dist-fill medium" style="width: ${stats.total > 0 ? (stats.priorities.medium / stats.total * 100) : 0}%"></div>
              </div>
              <span class="dist-count">${stats.priorities.medium}</span>
            </div>
            <div class="dist-item">
              <span class="dist-label low">低优先级</span>
              <div class="dist-bar">
                <div class="dist-fill low" style="width: ${stats.total > 0 ? (stats.priorities.low / stats.total * 100) : 0}%"></div>
              </div>
              <span class="dist-count">${stats.priorities.low}</span>
            </div>
            ${Object.values(stats.academicTypes).filter(t => t.count > 0).map(item => `
              <div class="dist-item">
                <span class="dist-label">${Utils.escapeHtml(item.label)}</span>
                <div class="dist-bar">
                  <div class="dist-fill" style="width: ${stats.total > 0 ? (item.count / stats.total * 100) : 0}%; background-color: var(--primary);"></div>
                </div>
                <span class="dist-count">${item.count}</span>
              </div>
            `).join('')}
          </div>
        </div>

        <div class="stats-distribution">
          <h4>分类分布</h4>
          <div class="distribution-bars">
            ${Object.entries(stats.categories).map(([cat, count]) => `
              <div class="dist-item">
                <span class="dist-label">${Utils.escapeHtml(cat)}</span>
                <div class="dist-bar">
                  <div class="dist-fill" style="width: ${stats.total > 0 ? (count / stats.total * 100) : 0}%; background-color: var(--primary);"></div>
                </div>
                <span class="dist-count">${count}</span>
              </div>
            `).join('')}
          </div>
        </div>
      </div>
    `;
  }
};

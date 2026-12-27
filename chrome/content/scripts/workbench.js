"use strict";
(() => {
  // src/research/checklist.ts
  var checklist = {
    general: [
      ["明确研究问题", "Identify the research question"],
      ["梳理方法与证据", "Map the methods and evidence"],
      ["记录结论与局限", "Record conclusions and limitations"]
    ],
    theory: [
      ["列出假设与边界条件", "List assumptions and boundary conditions"],
      ["推导关键公式", "Derive the key equations"],
      ["核对极限情形", "Check limiting cases"],
      ["整理可检验的预测", "Collect testable predictions"]
    ],
    experiment: [
      ["记录样品与实验条件", "Record sample and experimental conditions"],
      ["提取测量参数", "Extract measurement parameters"],
      ["核对对照与误差", "Check controls and uncertainties"],
      ["记录可复现实验步骤", "Document steps for replication"]
    ],
    review: [
      ["界定综述问题", "Define the scope of the review"],
      ["归纳文献与证据", "Organize studies and evidence"],
      ["比较分歧", "Compare conflicting findings"],
      ["整理待验证问题", "Identify open questions"]
    ],
    algorithm: [
      ["整理输入与环境", "Record inputs and environment"],
      ["梳理算法步骤", "Outline the algorithm"],
      ["复现实验基线", "Reproduce the baseline"],
      ["核对指标与误差", "Verify metrics and errors"]
    ]
  };
  var translations = new Map(Object.values(checklist).flat());
  function stepLabel(title, zh) {
    return zh ? title : translations.get(title) ?? title;
  }

  // src/research/task-changes.ts
  var messages = {
    focus: [
      "专注计时已在其他窗口变更。请核对当前计时后重试。",
      "Focus changed in another window. Check the current timer and try again."
    ],
    editor: [
      "任务已在其他窗口更新，草稿未保存。请复制需要的内容后重新打开任务。",
      "Task updated elsewhere. Your draft is still here. Copy your changes before reopening the task."
    ],
    project: [
      "项目已更改，草稿未保存。请复制需要的内容后重新打开项目。",
      "Project updated elsewhere. Your draft is still here. Copy your changes before reopening the project."
    ],
    action: [
      "任务阶段或计划日已变更。请确认最新任务后重试。",
      "The stage or plan date changed. Check the latest task and try again."
    ],
    step: [
      "精读清单已变更。请核对当前清单后重新勾选。",
      "The reading checklist changed. Check the current steps and try again."
    ]
  };
  function taskError(error, zh) {
    const kind = error?.taskFlowConflict;
    return kind && Object.hasOwn(messages, kind) ? messages[kind][zh ? 0 : 1] : String(error);
  }
  function taskAction(task, changes, drag = false) {
    const expected = drag || changes.planned !== void 0 ? { stage: task.stage, planned: task.planned } : { stage: task.stage };
    return { type: "edit", id: task.id, changes, expected };
  }
  function focusAction(state, action) {
    const expected = { focus: state.focus && { ...state.focus }, freeElapsed: state.freeElapsed };
    return { ...action, expected };
  }

  // src/workbench/ui.ts
  var stages = ["todo", "skim", "deep", "done"];
  function day(d = /* @__PURE__ */ new Date()) {
    return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
  }
  function clock(ms) {
    const seconds = Math.floor(Math.max(0, ms) / 1e3);
    return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60].map((x) => String(x).padStart(2, "0")).join(":");
  }
  function dueNow(t, today) {
    return t.stage !== "done" && !!t.due && t.due <= today;
  }
  function onToday(t, today) {
    return t.stage !== "done" && (!!t.planned && t.planned <= today || dueNow(t, today));
  }
  var icons = {
    brand: "M3 6.5 12 3l9 3.5-9 3.6zM3 11l9 3.6 9-3.6M3 15.5l9 3.6 9-3.6",
    stop: "M6 6h12v12H6z",
    time: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 6v6l4 2",
    chevron: "M6 9l6 6 6-6",
    today: "M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0M9 12l2 2 4-4",
    projects: "M3 18V6h7l2 2h9v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z",
    pool: "M3 14l3-9h12l3 9v5H3zM3 14h5l2 2h4l2-2h5",
    tasks: "M9 6h12M9 12h12M9 18h12M3 5l1 1 2-2M3 11l1 1 2-2M3 17l1 1 2-2",
    board: "M3 4h18v16H3zM9 4v16m6-16v16",
    calendar: "M4 6h16v14H4zM4 10h16M8 4v4m8-4v4",
    matrix: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z",
    review: "M4 3v17h17M8 16V9m5 7V5m5 11v-5",
    popout: "M10 5H4v15h15v-6M14 3h7v7M21 3 11 13",
    dock: "M3 5h18v15H3zM3 10h18M8 5v5M14 5v5",
    companion: "M3 4h18v16H3zM13 10h8v10h-8z",
    plus: "M12 5v14M5 12h14",
    play: "M7 4v16l12-8Z",
    pause: "M8 5v14m8-14v14",
    book: "M3 5q5-2 9 1 4-3 9-1v14q-4-2-9 1-4-3-9-1zM12 6v14",
    refresh: "M20 11a8 8 0 1 0-1 6M20 4v7h-7",
    search: "M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6",
    close: "M6 6l12 12M18 6 6 18",
    prev: "M14 6l-6 6 6 6",
    next: "M10 6l6 6-6 6",
    done: "M4 12l5 5L20 6",
    edit: "M4 16 16 4l4 4L8 20H4ZM13 7l4 4",
    flag: "M5 21V4h14l-3 4 3 5H5",
    menu: "M4 6h16M4 12h16M4 18h16"
  };
  var UI = class {
    constructor(root2, api, compact) {
      this.root = root2;
      this.api = api;
      this.compact = compact;
      this.doc = root2.ownerDocument;
      this.win = this.doc.defaultView;
      this.zh = this.win.navigator.language.toLowerCase().startsWith("zh");
      this.abort = new this.win.AbortController();
      this.state = api.snapshot();
      this.body = this.el("div", "tf-layout");
      this.alert = this.el("div", "tf-notice");
      this.alert.setAttribute("role", "status");
      this.modal = this.el("dialog", "tf-dialog");
      this.root.classList.add("tf");
      this.root.classList.toggle("companion", compact);
      this.root.replaceChildren(this.body, this.alert, this.modal);
    }
    root;
    api;
    compact;
    state;
    page = "today";
    project = "";
    poolProject = "";
    filter = "all";
    query = "";
    month = /* @__PURE__ */ new Date();
    reviewDays = 7;
    limit = 60;
    today = day();
    taskFilter = "all";
    planning = false;
    scheduling = false;
    planDate = "";
    schedule = /* @__PURE__ */ new Map();
    selected = /* @__PURE__ */ new Set();
    collapsed = /* @__PURE__ */ new Set();
    expandedDays = /* @__PURE__ */ new Set();
    issue = "";
    taskMap = /* @__PURE__ */ new Map();
    papers = /* @__PURE__ */ new Map();
    projectNames = /* @__PURE__ */ new Map();
    render = () => {
    };
    active = true;
    doc;
    win;
    zh;
    body;
    alert;
    modal;
    abort;
    noticeTimer;
    sync(state) {
      this.state = state;
      this.taskMap = new Map(state.tasks.map((t) => [t.id, t]));
      this.papers = new Map(state.papers.map((p) => [p.id, p]));
      this.projectNames = new Map(state.projects.map((p) => [p.id, p.name]));
    }
    tr = (zh, en) => this.zh ? zh : en;
    get labels() {
      const t = this.tr;
      return {
        today: t("今日工作", "Today"),
        projects: t("项目总览", "Projects"),
        tasks: t("全部任务", "All tasks"),
        pool: t("待筛选文献", "Reading inbox"),
        calendar: t("日历", "Calendar"),
        matrix: t("四象限", "Priorities"),
        board: t("研读看板", "Reading board"),
        review: t("统计复盘", "Review"),
        project: this.projectName(this.project),
        todo: t("待读", "To read"),
        skim: t("泛读", "Skimming"),
        deep: t("精读", "Deep reading"),
        done: t("已完成", "Completed")
      };
    }
    projectName = (id) => this.projectNames.get(id) || this.tr("未分组", "Unassigned");
    time = (ms) => ms < 6e4 ? Math.floor(ms / 1e3) + this.tr(" 秒", " s") : Math.floor(ms / 6e4) + this.tr(" 分钟", " min");
    title = (t) => [t.title, t.kind === "todo" ? this.tr("日常待办", "To-do") : this.projectName(t.projectId), t.paperId && this.papers.get(t.paperId)?.author].join(" ");
    matches = (value) => value.toLowerCase().includes(this.query.trim().toLowerCase());
    el = (tag, cls = "", ...parts) => {
      const e = this.doc.createElement(tag);
      if (cls) e.className = cls;
      for (const item of parts) if (item) e.append(item);
      return e;
    };
    icon = (key) => {
      const s = this.doc.createElementNS("http://www.w3.org/2000/svg", "svg"), p = this.doc.createElementNS(s.namespaceURI, "path");
      s.setAttribute("viewBox", "0 0 24 24");
      s.setAttribute("aria-hidden", "true");
      p.setAttribute("d", icons[key]);
      s.append(p);
      return s;
    };
    button = (name, run, key, style = "", only = false) => {
      const b = this.el("button", style, key && this.icon(key), !only && name);
      b.type = "button";
      b.title = name;
      b.setAttribute("aria-label", name);
      b.onclick = () => this.run(run);
      return b;
    };
    async run(fn) {
      try {
        await fn();
      } catch (err) {
        this.notice(taskError(err, this.zh), true);
      }
    }
    notice(message, error = false) {
      if (!this.active) return;
      const node = this.modal.open ? this.modal.querySelector(".message") || this.alert : this.alert;
      node.textContent = message;
      node.classList.toggle("error", error);
      if (node === this.alert) {
        this.win.clearTimeout(this.noticeTimer);
        this.noticeTimer = this.win.setTimeout(() => {
          node.textContent = "";
        }, error ? 9e3 : 3200);
      }
    }
    dispatch = async (cmd) => {
      const before = this.state.revision;
      await this.api.dispatch(cmd);
      if (this.active && this.state.revision === before) this.refresh();
    };
    refresh = () => {
      this.sync(this.api.snapshot());
      this.render();
    };
    go = (page, project = "") => {
      this.taskFilter = "all";
      this.planning = false;
      this.schedule.clear();
      this.planDate = "";
      this.page = page;
      this.project = project;
      this.poolProject = page === "pool" ? project : "";
      this.expandedDays.clear();
      this.query = "";
      this.filter = "all";
      this.limit = 60;
      this.selected.clear();
      this.root.classList.remove("expanded");
      this.render();
      this.body.querySelector("main")?.scrollTo?.(0, 0);
    };
    select = (options, value, name) => {
      const field = this.el("select");
      field.setAttribute("aria-label", name);
      for (const [id, text] of options) {
        const o = this.el("option", "", text);
        o.value = id;
        field.append(o);
      }
      field.value = value;
      return field;
    };
    input = (type, value, name) => {
      const field = this.el("input");
      field.type = type;
      field.value = value;
      field.setAttribute("aria-label", name);
      return field;
    };
    cleanup() {
      this.active = false;
      this.win.clearTimeout(this.noticeTimer);
      this.abort.abort();
      this.root.replaceChildren();
    }
  };

  // src/workbench/overview.ts
  function daySummary(ui) {
    const { state, today, el, tr } = ui;
    const midnight = /* @__PURE__ */ new Date();
    midnight.setHours(0, 0, 0, 0);
    const start = midnight.getTime();
    const now = Date.now();
    const total = state.sessions.reduce((n, s) => n + Math.max(0, Math.min(now, s.end) - Math.max(start, s.start)), 0);
    const active = state.focus;
    const done = state.tasks.filter((t) => t.stage === "done" && t.completedAt !== void 0 && day(new Date(t.completedAt)) === today).length;
    const remaining = state.tasks.filter((t) => onToday(t, today) || t.id === active?.taskId).length;
    const size = done + remaining;
    const ring = el("span", "dial");
    ring.style.setProperty("--sweep", (size ? 360 * done / size : 0) + "deg");
    ring.setAttribute("aria-hidden", "true");
    const time = el("time", "duration");
    time.dataset.base = String(total);
    time.dataset.since = active ? String(Math.max(active.since, start)) : "";
    updateTotal(time, ui);
    return el(
      "div",
      "day-summary",
      !!state.tasks.length && el("span", "day-done", ring, tr("已完成", "Done"), el("strong", "", done + " / " + size)),
      el("span", "day-time", ui.icon("time"), tr("今日专注", "Focus today"), time)
    );
  }
  function updateTotal(time, ui) {
    const elapsed2 = Number(time.dataset.base) + (time.dataset.since ? Math.max(0, Date.now() - Number(time.dataset.since)) : 0);
    const mins = Math.floor(elapsed2 / 6e4);
    const value = mins === 0 && elapsed2 > 0 ? ui.tr("不足 1 分钟", "<1 min") : (mins >= 60 ? Math.floor(mins / 60) + ui.tr(" 小时 ", " h ") : "") + mins % 60 + ui.tr(" 分钟", " min");
    if (time.textContent !== value) time.textContent = value;
  }
  function contours(ui) {
    const ns = "http://www.w3.org/2000/svg";
    const svg = ui.doc.createElementNS(ns, "svg");
    svg.classList.add("contours");
    svg.setAttribute("viewBox", "0 0 560 160");
    svg.setAttribute("preserveAspectRatio", "none");
    svg.setAttribute("aria-hidden", "true");
    for (let i = 0; i < 21; i++) {
      const p = ui.doc.createElementNS(ns, "path");
      p.setAttribute("d", [
        "M -5 " + (142 + i * 2),
        "C 85 " + (162 + i * 2) + " 126 " + (48 + i * 5) + " 245 " + (87 + i * 3),
        "S 407 " + (213 - i * 8) + " 565 " + (i * 5 - 15)
      ].join(" "));
      svg.append(p);
    }
    return svg;
  }
  function issueBanner(ui) {
    const { el, tr } = ui;
    const retry = ui.button(tr("重新同步", "Retry sync"), async () => {
      retry.disabled = true;
      try {
        await ui.api.refresh();
      } finally {
        retry.disabled = false;
      }
    }, "refresh", "link");
    const box = el("div", "sync-issue", el("span", "", ui.issue), retry);
    box.setAttribute("role", "status");
    return box;
  }

  // src/workbench/free-focus.ts
  function freeFocus(ui) {
    const { el, tr, state } = ui;
    const running = state.focus?.taskId === null;
    const started = state.freeElapsed !== void 0;
    const row = el("div", "free-focus" + (started ? " stopwatch" + (running ? " running" : " paused") : ""));
    const actions = el("div", "clock-actions");
    row.setAttribute("role", "group");
    row.setAttribute("aria-label", tr("自由专注", "Free focus"));
    const action = (text, icon, command, style) => {
      const request = focusAction(state, command);
      const button = ui.button(text, async () => {
        if (!row.isConnected || row.hasAttribute("aria-busy")) return;
        row.setAttribute("aria-busy", "true");
        try {
          await ui.dispatch(request);
        } finally {
          row.removeAttribute("aria-busy");
        }
      }, icon, style);
      actions.append(button);
      return button;
    };
    if (started) {
      const value = state.freeElapsed + (running ? Math.max(0, Date.now() - state.focus.since) : 0);
      const timer2 = el("time", "free-clock", clock(value));
      timer2.setAttribute("role", "timer");
      timer2.setAttribute("aria-label", tr("本次自由专注", "Current free focus session"));
      if (running) timer2.dataset.timer = "free";
      const status = el("strong", "signal", running ? tr("自由专注中", "Free focus in progress") : tr("专注已暂停", "Focus paused"));
      status.setAttribute("role", "status");
      row.append(contours(ui), status, timer2);
    }
    if (running) action(tr("暂停", "Pause"), "pause", { type: "stop", id: null }, "focus-action");
    else {
      const label = started ? tr("继续专注", "Resume focus") : tr("开始专注", "Start focus");
      const start = action(label, "play", { type: "start", id: null }, "focus-action");
      start.title = tr("直接计时，无需关联文献或任务", "Start a timer without a paper or task");
    }
    if (started) action(tr("结束", "End"), "stop", { type: "endFree" }, "end-focus");
    row.append(actions);
    return row;
  }

  // src/workbench/planning.ts
  var selectionUpdates = /* @__PURE__ */ new WeakMap();
  function selectTask(ui, task) {
    const check = ui.input("checkbox", task.id, ui.tr("选择 ", "Select ") + task.title);
    check.checked = ui.schedule.has(task.id);
    check.disabled = ui.scheduling;
    check.onchange = () => {
      if (check.checked) ui.schedule.set(task.id, task.planned);
      else ui.schedule.delete(task.id);
      selectionUpdates.get(ui)?.();
    };
    return check;
  }
  function planningBar(ui, tasks, parent) {
    selectionUpdates.delete(ui);
    const { el, button, tr } = ui;
    const open = tasks.filter((t) => t.stage !== "done");
    const subsets = {
      all: tasks,
      daily: tasks.filter((t) => t.kind === "todo"),
      unscheduled: open.filter((t) => !t.planned),
      important: open.filter((t) => t.important),
      due: open.filter((t) => dueNow(t, ui.today)),
      done: tasks.filter((t) => t.stage === "done")
    };
    const labels = {
      all: tr("全部", "All"),
      daily: tr("日常待办", "To-dos"),
      unscheduled: tr("未排期", "Unscheduled"),
      important: tr("重要", "Important"),
      due: tr("到期", "Due"),
      done: tr("已完成", "Completed")
    };
    const tabs = el("div", "task-tabs");
    const strip = el("div", "filter-strip", tabs);
    for (const key of Object.keys(labels)) {
      if (key === "daily" && ui.page === "project") continue;
      const tab = button(labels[key], () => {
        if (ui.taskFilter === key) return;
        ui.taskFilter = key;
        ui.limit = 60;
        ui.planning = false;
        ui.schedule.clear();
        ui.render();
      });
      tab.disabled = ui.scheduling;
      tab.setAttribute("aria-pressed", String(ui.taskFilter === key));
      tab.append(el("span", "", String(subsets[key].length)));
      tabs.append(tab);
    }
    const rows = subsets[ui.taskFilter];
    const available = rows.filter((t) => t.stage !== "done");
    const toggle = button(ui.planning ? tr("取消排期", "Cancel scheduling") : tr("批量排期", "Schedule tasks"), () => {
      ui.planning = !ui.planning;
      ui.planDate = day();
      ui.schedule.clear();
      ui.render();
    }, ui.planning ? "close" : "calendar", "plan-toggle");
    toggle.disabled = ui.scheduling;
    toggle.setAttribute("aria-pressed", String(ui.planning));
    if (available.length || ui.planning) strip.append(toggle);
    parent.append(strip);
    if (!ui.planning) return rows;
    const visible = available.slice(0, ui.limit);
    const select = ui.input("checkbox", "", tr("选择显示的任务", "Select visible tasks"));
    select.disabled = ui.scheduling || !visible.length;
    select.onchange = () => {
      ui.schedule.clear();
      if (select.checked) for (const t of visible) ui.schedule.set(t.id, t.planned);
      for (const item of parent.querySelectorAll(".group input[type=checkbox]")) item.checked = select.checked;
      update();
    };
    const when = ui.input("date", ui.planDate, tr("计划日", "Scheduled date"));
    when.disabled = ui.scheduling;
    const submit = button(tr("应用日期", "Apply date"), () => apply(when.value), "done", "primary");
    const today = button(tr("今天", "Today"), () => apply(day()));
    const clear = button(tr("移除计划日", "Clear plan date"), () => apply(""));
    const count = el("span");
    count.setAttribute("aria-live", "polite");
    function update() {
      select.checked = visible.length > 0 && visible.every((t) => ui.schedule.has(t.id));
      select.indeterminate = !select.checked && visible.some((t) => ui.schedule.has(t.id));
      count.textContent = tr("已选 ", "Selected ") + ui.schedule.size;
      const disabled = ui.scheduling || !ui.schedule.size;
      today.disabled = clear.disabled = disabled;
      submit.disabled = disabled || !when.value || !when.checkValidity();
    }
    when.oninput = () => {
      ui.planDate = when.value;
      update();
    };
    selectionUpdates.set(ui, update);
    update();
    const bar = el(
      "div",
      "toolbar schedule-bar",
      el("label", "check", select, count),
      when,
      submit,
      today,
      clear,
      el("small", "", tr("截止日不变", "Deadlines stay unchanged"))
    );
    parent.append(bar);
    async function apply(planned) {
      if (ui.scheduling || !ui.schedule.size) return;
      const items = Array.from(ui.schedule, ([id, planned2]) => ({ id, planned: planned2 }));
      const selected = new Set(visible.map((t) => t.id));
      if (items.some((item) => !selected.has(item.id) || ui.taskMap.get(item.id)?.planned !== item.planned)) {
        ui.schedule.clear();
        ui.render();
        throw Error(tr("任务列表已更新，请重新选择。", "Task list updated. Select tasks again."));
      }
      ui.scheduling = true;
      ui.render();
      try {
        await ui.dispatch({ type: "schedule", items, planned });
        ui.schedule.clear();
        ui.planning = false;
        ui.notice((planned ? tr("已安排到 ", "Scheduled for ") + planned : tr("已移除计划日", "Plan dates cleared")) + " · " + items.length);
      } finally {
        ui.scheduling = false;
        ui.render();
      }
    }
    return available;
  }

  // src/workbench/drag.ts
  var sessions = /* @__PURE__ */ new WeakMap();
  var format = "application/x-taskflow-task";
  function draggable(ui, card, t) {
    card.draggable = true;
    card.ondragstart = (e) => {
      if (!e.dataTransfer) return;
      e.dataTransfer.setData(format, t.id);
      e.dataTransfer.effectAllowed = "move";
      sessions.set(ui, t);
      card.classList.add("dragging");
    };
    card.ondragend = () => {
      sessions.delete(ui);
      card.classList.remove("dragging");
      for (const n of ui.body.querySelectorAll(".drag-over")) n.classList.remove("drag-over");
    };
  }
  function acceptDrop(ui, target, changes) {
    const valid = (e) => sessions.has(ui) && e.dataTransfer?.types.includes(format);
    target.ondragover = (e) => {
      if (!valid(e)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      target.classList.add("drag-over");
    };
    target.ondragleave = (e) => {
      if (e.relatedTarget instanceof ui.win.Node && target.contains(e.relatedTarget)) return;
      target.classList.remove("drag-over");
    };
    target.ondrop = (e) => {
      target.classList.remove("drag-over");
      if (!valid(e)) return;
      e.preventDefault();
      const original = sessions.get(ui);
      sessions.delete(ui);
      if (e.dataTransfer?.getData(format) !== original.id) return;
      const current = ui.taskMap.get(original.id);
      if (!current || current.stage !== original.stage || current.planned !== original.planned) {
        ui.notice(ui.tr("任务已更新，请重新拖动。", "Task updated. Drag it again."), true);
        return;
      }
      if (changes.stage === current.stage || changes.planned === current.planned) return;
      if (changes.planned && current.stage === "done") {
        ui.notice(ui.tr("请先重新打开已完成的任务。", "Reopen completed tasks before scheduling."), true);
        return;
      }
      void ui.run(async () => {
        await ui.dispatch(taskAction(current, changes, true));
        if (changes.planned) ui.notice(ui.tr("已调整计划日期，截止日期不变。", "Rescheduled. Deadline unchanged."));
      });
    };
  }

  // src/workbench/editors.ts
  function editor(ui, title, save) {
    const { el, modal, button, tr } = ui;
    const body = el("div", "fields");
    const submit = el("button", "primary", tr("保存", "Save"));
    submit.type = "submit";
    const form = el(
      "form",
      "",
      el("header", "", el("h2", "", title), button(tr("关闭", "Close"), () => modal.close(), "close", "icon", true)),
      body,
      el("div", "message"),
      el("footer", "", button(tr("取消", "Cancel"), () => modal.close()), submit)
    );
    modal.setAttribute("aria-label", title);
    modal.oncancel = (e) => {
      if (submit.disabled) e.preventDefault();
    };
    form.onsubmit = (e) => {
      e.preventDefault();
      if (submit.disabled) return;
      if (!modal.open || !modal.contains(form)) return;
      submit.disabled = true;
      form.inert = true;
      form.setAttribute("aria-busy", "true");
      void ui.run(async () => {
        try {
          await save();
          if (modal.contains(form)) modal.close();
        } finally {
          submit.disabled = false;
          form.inert = false;
          form.removeAttribute("aria-busy");
        }
      });
    };
    modal.replaceChildren(form);
    if (!modal.open) modal.showModal();
    return body;
  }
  function projectEditor(ui, project) {
    const { tr, el, input } = ui;
    const name = input("text", project?.name || "", tr("项目名称", "Project name"));
    name.required = true;
    name.maxLength = 120;
    const collections = ui.api.collections();
    const picked = new Set(project?.collections || []);
    const body = editor(ui, project ? tr("编辑项目", "Edit project") : tr("新建项目", "New project"), async () => {
      if (!name.value.trim()) throw new Error(tr("请输入项目名称", "Enter a project name"));
      const expected = project ? { name: project.name, collections: project.collections } : void 0;
      await ui.dispatch({ type: "project", id: project?.id, name: name.value.trim(), collections: Array.from(picked), expected });
      if (!project) ui.go("projects");
    });
    const list2 = el("div", "checklist"), search = input("search", "", tr("搜索分类", "Find a collection"));
    search.placeholder = tr("搜索 Zotero 分类", "Find a Zotero collection");
    const entries = collections.slice();
    const counter = el("small");
    const updateCount = () => {
      counter.textContent = tr("已选分类 ", "Linked collections ") + picked.size;
    };
    updateCount();
    search.onkeydown = (e) => {
      if (e.key === "Enter") e.preventDefault();
    };
    for (const id of picked) if (!entries.some((c) => c.id === id)) entries.push({ id, name: tr("分类不可用 · ", "Unavailable · ") + id });
    let collectionLimit = 80;
    function rebuild() {
      const q = search.value.trim().toLowerCase();
      const available = entries.filter((c) => c.name.toLowerCase().includes(q));
      list2.replaceChildren();
      for (const c of available.slice(0, collectionLimit)) {
        const check = input("checkbox", c.id, c.name);
        check.checked = picked.has(c.id);
        check.onchange = () => {
          if (check.checked) picked.add(c.id);
          else picked.delete(c.id);
          updateCount();
        };
        list2.append(el("label", "check", check, c.name));
      }
      if (available.length > collectionLimit) list2.append(ui.button(tr("显示更多分类", "More collections"), () => {
        collectionLimit += 80;
        rebuild();
      }, void 0, "link"));
      if (!list2.childElementCount) list2.append(el("p", "muted", q ? tr("没有匹配的分类", "No matching collections") : tr("暂无可选分类，可先创建独立项目。", "No collections. You can create a standalone project.")));
    }
    search.oninput = () => {
      collectionLimit = 80;
      rebuild();
      list2.scrollTop = 0;
    };
    rebuild();
    body.append(
      el("label", "field", tr("项目名称", "Project name"), name),
      el("h3", "", tr("关联 Zotero 分类", "Linked Zotero collections"), counter),
      search,
      list2,
      el("small", "", tr("分类中的文献会进入待筛选池，不会自动创建任务。", "Linked items appear in the inbox without creating tasks."))
    );
    name.focus();
  }
  function todoEditor(ui) {
    const { tr, input, el } = ui;
    const name = input("text", "", tr("待办事项", "To-do"));
    name.required = true;
    name.placeholder = tr("记下要做的事…", "What needs doing?");
    const planned = input("date", ui.today, tr("计划日期", "Plan date"));
    const body = editor(ui, tr("新建待办", "New to-do"), async () => {
      if (!name.value.trim()) throw new Error(tr("请输入待办事项", "Enter a to-do"));
      await ui.dispatch({ type: "todo", title: name.value.trim(), planned: planned.value });
      if (!ui.compact) ui.go(planned.value && planned.value <= ui.today ? "today" : "tasks");
    });
    body.append(el("label", "field", tr("待办事项", "To-do"), name), el("label", "field", tr("计划日期", "Plan date"), planned));
    name.focus();
  }
  function taskEditor(ui, t, plannedDate = "") {
    const { tr, el, input, select, button, labels } = ui;
    const name = input("text", t?.title || "", tr("任务名称", "Task name"));
    name.required = true;
    name.placeholder = tr("下一步要做什么？", "What is the next step?");
    const project = select([["", tr("未分组", "Unassigned")], ...ui.projectNames.entries()], t?.projectId ?? ui.project, tr("科研项目", "Project"));
    project.disabled = !!t;
    const planned = input("date", t?.planned ?? plannedDate, tr("计划日期", "Plan date"));
    const due = input("date", t?.due || "", tr("截止日期", "Deadline"));
    const stage = select(stages.map((s) => [s, labels[s]]), t?.stage || "todo", tr("研读阶段", "Stage"));
    const important = input("checkbox", "1", tr("重要任务", "Important"));
    important.checked = !!t?.important;
    const templates = [
      ["general", tr("通用研读", "General")],
      ["theory", tr("理论论文", "Theory")],
      ["experiment", tr("实验论文", "Experiment")],
      ["review", tr("综述论文", "Review")],
      ["algorithm", tr("算法与复现", "Reproduction")]
    ];
    const profile = select(templates, t?.profile || "general", tr("精读模板", "Template"));
    const fields = el("div", "fields"), stepChecks = [];
    const profileBlock = () => {
      fields.replaceChildren();
      if (stage.value !== "deep") return;
      fields.append(el("label", "field", tr("精读模板", "Template"), profile));
      if (!t?.steps.length || profile.value !== (t.profile || "general")) {
        fields.append(el("small", "", t?.steps.length ? tr("更换模板会重建精读清单。", "Changing template resets the checklist.") : tr("保存后生成专业精读清单。", "Save to create the checklist.")));
      } else {
        t.steps.forEach((s, i) => {
          const title = stepLabel(s.title, ui.zh);
          if (!stepChecks[i]) {
            stepChecks[i] = input("checkbox", "1", title);
            stepChecks[i].checked = s.done;
          }
          fields.append(el("label", "check", stepChecks[i], title));
        });
      }
    };
    stage.onchange = profileBlock;
    profile.onchange = profileBlock;
    profileBlock();
    const body = editor(ui, t?.kind === "todo" ? tr("待办详情", "To-do details") : t ? tr("任务详情", "Task details") : tr("新建任务", "New task"), async () => {
      if (!name.value.trim()) throw new Error(tr("请输入任务名称", "Enter a title"));
      const values = {
        title: name.value.trim(),
        planned: planned.value,
        due: due.value,
        important: important.checked,
        stage: stage.value,
        ...stage.value === "deep" ? { profile: profile.value } : {}
      };
      if (!t) {
        await ui.dispatch({ type: "create", projectId: project.value, ...values });
        if (ui.page === "project" && ui.project === project.value) ui.go("project", project.value);
        else if (ui.page !== "calendar") ui.go(values.planned === ui.today || values.due === ui.today ? "today" : "tasks");
      } else {
        const changes = {
          ...values,
          ...stepChecks.length && profile.value === (t.profile || "general") ? { steps: t.steps.map((s, i) => ({ ...s, done: stepChecks[i].checked })) } : {}
        };
        await ui.dispatch({ type: "edit", id: t.id, changes, expected: { task: t } });
      }
    });
    body.append(el("label", "field", tr("任务名称", "Task name"), name));
    if (t?.kind !== "todo") body.append(el("label", "field", tr("项目", "Project"), project));
    body.append(
      el("div", "pair", el("label", "field", tr("计划日期", "Plan date"), planned), el("label", "field", tr("截止日期", "Deadline"), due))
    );
    body.append(el("label", "check", important, tr("重要任务", "Important")));
    if (t?.kind !== "todo") body.append(el("label", "field", tr("研读阶段", "Stage"), stage), fields);
    if (t) {
      if (t.paperId) {
        const paper = ui.papers.get(t.paperId);
        if (paper?.missing) body.append(el("p", "warning", tr("原文献不可用", "Source unavailable")));
        else body.append(button(paper?.title || tr("打开文献", "Open paper"), () => ui.api.open(t.paperId), "book", "link"));
        renderResults(ui, body, t.paperId, !!paper?.missing);
      }
    }
    name.focus();
  }
  function renderResults(ui, body, paperId, missing) {
    const { el, tr, input, button, select } = ui;
    const links = ui.state.results.filter((r) => r.paperId === paperId).sort((a, b) => b.createdAt - a.createdAt);
    const options = [["", tr("仅文献共享", "Shared only")]];
    for (const task of ui.state.tasks) if (task.paperId === paperId) {
      options.push([task.id, ui.projectName(task.projectId) + " · " + task.title]);
    }
    body.append(el("h3", "", tr("文献共享成果", "Shared notes & annotations") + " · " + links.length));
    if (!links.length) return;
    const search = input("search", "", tr("搜索批注和笔记", "Search results"));
    search.placeholder = search.getAttribute("aria-label");
    search.onkeydown = (e) => {
      if (e.key === "Enter") e.preventDefault();
    };
    const items = el("div", "fields");
    const pageSize = 12;
    let offset = 0;
    function show() {
      const q = search.value.trim().toLowerCase();
      const rows = links.filter((r) => r.title.toLowerCase().includes(q));
      const visible = rows.slice(offset, offset + pageSize);
      items.replaceChildren();
      if (!rows.length) items.append(el("small", "", tr("没有匹配的成果", "No matching results")));
      if (rows.length > pageSize) {
        const prev = button(tr("上一页", "Previous page"), () => {
          offset -= pageSize;
          show();
        }, "prev", "icon", true);
        const next = button(tr("下一页", "Next page"), () => {
          offset += pageSize;
          show();
        }, "next", "icon", true);
        prev.disabled = offset === 0;
        next.disabled = offset + pageSize >= rows.length;
        items.append(el("div", "toolbar", prev, el("small", "", offset + 1 + "–" + (offset + visible.length) + " / " + rows.length), next));
      }
      const latest = new Map(ui.state.results.map((r) => [r.id, r]));
      for (const link of visible) {
        const r = latest.get(link.id);
        if (!r) continue;
        const target = select(options, r.taskId || "", tr("成果归属", "Assign to"));
        target.onchange = () => ui.run(async () => {
          if (target.disabled) return;
          target.disabled = true;
          try {
            await ui.dispatch({ type: "assign", resultId: r.id, taskId: target.value || void 0 });
          } finally {
            target.value = ui.state.results.find((x) => x.id === r.id)?.taskId || "";
            target.disabled = false;
          }
        });
        const open = button(r.title, () => ui.api.open(paperId, r.id), "book", "link");
        open.disabled = missing;
        items.append(el("div", "fields", open, target));
      }
    }
    search.oninput = () => {
      offset = 0;
      show();
    };
    body.append(el("small", "", tr("更改成果归属立即生效。", "Assignment changes are saved immediately.")));
    if (links.length > pageSize) body.append(search);
    body.append(items);
    show();
  }

  // src/workbench/tasks.ts
  function placeholder(ui, text, ...buttons) {
    return ui.el("div", "empty", ui.icon("book"), ui.el("p", "", text), ...buttons);
  }
  function timer(ui, t) {
    const active = ui.state.focus?.taskId === t.id;
    const node = ui.el("time", "timer", clock(t.elapsed + (active ? Math.max(0, Date.now() - ui.state.focus.since) : 0)));
    if (active) node.dataset.timer = t.id;
    return node;
  }
  function controls(ui, t, wide = false) {
    const { el, button, tr, dispatch } = ui;
    const active = t.id === ui.state.focus?.taskId;
    const result = el("div", "actions");
    if (t.paperId && !ui.papers.get(t.paperId)?.missing)
      result.append(button(tr("打开文献", "Open paper"), () => ui.api.open(t.paperId), "book", "icon", true));
    if (t.stage !== "done") {
      if (wide && !ui.compact) result.append(button(tr("完成任务", "Complete task"), () => dispatch(taskAction(t, { stage: "done" })), "done", "icon", true));
      if (!wide && (!t.planned || t.planned > ui.today))
        result.append(button(tr("加入今天", "Plan today"), () => dispatch(taskAction(t, { planned: ui.today })), "calendar", "icon", true));
      const request = focusAction(ui.state, { type: active ? "stop" : "start", id: t.id });
      result.append(button(active ? tr("暂停", "Pause") : tr("开始专注", "Focus"), () => dispatch(request), active ? "pause" : "play", wide ? "primary" : "icon play", !wide));
    }
    return result;
  }
  function taskRow(ui, t, compact = false) {
    const { el, button, tr, today, dispatch } = ui;
    const done = t.stage === "done", active = ui.state.focus?.taskId === t.id;
    const toggle = button(
      done ? tr("重新打开任务", "Reopen task") : tr("完成任务", "Complete"),
      () => dispatch(taskAction(t, { stage: done ? t.kind === "todo" ? "todo" : t.steps.length ? "deep" : "skim" : "done" })),
      done ? "done" : void 0,
      "circle",
      true
    );
    const name = button(t.title, () => taskEditor(ui, t), t.important ? "flag" : void 0, "title");
    const meta = el(
      "div",
      "meta",
      t.kind === "todo" ? tr("日常待办", "To-do") : ui.projectName(t.projectId),
      (t.kind !== "todo" || done) && el("span", "stage " + t.stage, ui.labels[t.stage])
    );
    if (t.paperId && ui.papers.get(t.paperId)?.missing) meta.append(el("span", "warning", tr("关联失效", "Unavailable")));
    if (t.planned && !done) meta.append(el("span", "", t.planned < today ? tr("延续自 ", "Carried from ") + t.planned : t.planned === today ? tr("今天", "Today") : tr("计划 ", "Plan ") + t.planned));
    if (t.due && !done) meta.append(el("span", t.due < today ? "warning" : "", t.due < today ? tr("已逾期 ", "Overdue ") + t.due : t.due === today ? tr("今天截止", "Due today") : tr("截止 ", "Due ") + t.due));
    if (t.steps.length) meta.append(el("span", "", t.steps.filter((s) => s.done).length + "/" + t.steps.length));
    if (t.elapsed || active) meta.append(timer(ui, t));
    const card = el(
      "div",
      "task" + (compact ? " compact" : "") + (done ? " finished" : "") + (active ? " live" : ""),
      ui.planning && !done ? selectTask(ui, t) : toggle,
      el("div", "copy", name, meta),
      !ui.planning && controls(ui, t)
    );
    if (ui.page === "board") draggable(ui, card, t);
    return card;
  }
  function focusBanner(ui, t) {
    const { tr, el, button, dispatch } = ui;
    return el(
      "section",
      "focus",
      contours(ui),
      el(
        "div",
        "copy",
        el("strong", "signal", tr("正在专注", "Focusing")),
        button(t.title, () => taskEditor(ui, t), void 0, "title"),
        el(
          "div",
          "meta",
          t.kind === "todo" ? tr("日常待办", "To-do") : ui.projectName(t.projectId),
          t.kind !== "todo" && el("span", "stage", ui.labels[t.stage]),
          !!t.planned && t.planned < ui.today && el("span", "", tr("延续自 ", "Carried from ") + t.planned),
          !!t.due && el("span", t.due < ui.today ? "warning" : "", t.due < ui.today ? tr("已逾期 ", "Overdue ") + t.due : tr("截止 ", "Due ") + t.due)
        )
      ),
      timer(ui, t),
      controls(ui, t, true),
      ui.compact && el(
        "div",
        "toolbar",
        t.kind !== "todo" && t.stage !== "deep" && button(tr("进入精读", "Deep reading"), () => dispatch(taskAction(t, { stage: "deep" })), "book"),
        button(tr("完成任务", "Complete"), () => dispatch(taskAction(t, { stage: "done" })), "done")
      )
    );
  }
  function group(ui, title, tasks, compact = false) {
    const { el, tr } = ui;
    const key = [ui.page, ui.project, title].join("/");
    const closed = ui.collapsed.has(key) && !ui.query && !ui.planning;
    const fold = ui.button(title, () => {
      if (ui.collapsed.has(key)) ui.collapsed.delete(key);
      else ui.collapsed.add(key);
      ui.render();
    }, "chevron", "fold");
    fold.setAttribute("aria-expanded", String(!closed));
    const count = el("small", "count", String(tasks.length));
    const section = el("section", "group", el("h3", "", ui.query || ui.planning || !tasks.length ? title : fold, count));
    if (closed) return section;
    for (const t of tasks.slice(0, ui.limit)) section.append(taskRow(ui, t, compact));
    if (tasks.length > ui.limit) section.append(ui.button(tr("显示更多", "Show more"), () => {
      ui.limit += 60;
      ui.render();
    }, void 0, "link"));
    return section;
  }
  function list(ui, all) {
    const { el, tr, today } = ui;
    const home = ui.page === "today", active = ui.state.focus?.taskId;
    const block = el("div", "stack");
    if (!home) all = planningBar(ui, all, block);
    const free = home && active == null && ui.state.freeElapsed !== void 0;
    if (free) block.append(freeFocus(ui));
    const activeTask = ui.planning ? void 0 : home && active ? ui.taskMap.get(active) : all.find((t) => t.id === active);
    if (activeTask) block.append(focusBanner(ui, activeTask));
    const available = activeTask ? all.filter((t) => t.id !== active) : all;
    if (home) {
      const completed = available.filter((t) => t.completedAt && day(new Date(t.completedAt)) === today && t.stage === "done");
      const todayTasks = available.filter((t) => onToday(t, today));
      const overdue = todayTasks.filter((t) => t.due && t.due < today);
      const next = todayTasks.filter((t) => !t.due || t.due >= today);
      const suggested = available.filter((t) => !onToday(t, today) && t.stage !== "done" && !t.planned);
      if (overdue.length) block.append(group(ui, tr("已逾期", "Overdue"), overdue));
      if (next.length) block.append(group(ui, tr("今日计划", "Today’s plan"), next));
      if (!free && !ui.state.projects.length && !ui.state.tasks.length && !ui.query) {
        const entry = el(
          "section",
          "welcome",
          contours(ui),
          el("div", "mark", ui.icon("book")),
          el("h2", "", tr("从一组文献开始", "Start your reading project")),
          el("p", "", tr("关联 Zotero 分类，筛选值得研读的论文，再安排到今天。", "Link a collection, choose papers and plan your day.")),
          el(
            "div",
            "toolbar",
            ui.button(tr("建立科研项目", "Create project"), () => projectEditor(ui), "projects", "primary"),
            ui.button(tr("直接安排任务", "Plan a task"), () => taskEditor(ui, void 0, today), "plus", "link")
          )
        );
        block.append(entry);
      } else if (!free && !todayTasks.length && !activeTask) block.append(placeholder(
        ui,
        ui.query ? tr("没有匹配的任务", "No matching tasks") : tr("今天暂无待办，可安排下一篇文献。", "Your schedule is clear. Choose your next read."),
        ui.button(tr("安排任务", "Plan task"), () => taskEditor(ui, void 0, today), "plus", "primary"),
        ui.button(tr("浏览待筛选文献", "Open inbox"), () => ui.go("pool"), "pool")
      ));
      if (suggested.length) block.append(group(ui, tr("待安排", "Unscheduled"), suggested.slice(0, 4)));
      if (completed.length) block.append(group(ui, tr("今天完成", "Completed today"), completed));
    } else {
      const open = available.filter((t) => t.stage !== "done"), done = available.filter((t) => t.stage === "done");
      if (open.length) block.append(group(ui, tr("未完成", "Open"), open));
      if (done.length) block.append(group(ui, ui.labels.done, done));
      if (!all.length) block.append(placeholder(
        ui,
        tr("当前没有匹配的任务", "No matching tasks"),
        ui.taskFilter !== "all" ? ui.button(tr("查看全部", "Show all"), () => {
          ui.taskFilter = "all";
          ui.render();
        }, "tasks") : ui.button(tr("新建任务", "New task"), () => taskEditor(ui), "plus")
      ));
    }
    return block;
  }
  function columns(ui, all) {
    const { tr, today, el } = ui;
    const board = ui.page === "board";
    const node = el("div", board ? "board" : "matrix");
    const names = board ? stages.map((s) => ui.labels[s]) : [tr("重要且紧急", "Do first"), tr("重要不紧急", "Schedule"), tr("紧急不重要", "Delegate"), tr("不紧急不重要", "Later")];
    const groups = names.map(() => []);
    for (const t of all) {
      if (board ? t.kind === "todo" : t.stage === "done") continue;
      groups[board ? stages.indexOf(t.stage) : (t.important ? 0 : 2) + (dueNow(t, today) ? 0 : 1)].push(t);
    }
    groups.forEach((a, i) => {
      const lane = group(ui, names[i], a, true);
      if (board) {
        acceptDrop(ui, lane, { stage: stages[i] });
        if (!a.length) lane.append(el("div", "drop-hint", tr("拖动任务至此", "Drop a task here")));
      }
      node.append(lane);
    });
    return node;
  }
  function calendar(ui, all) {
    const { el, tr, button } = ui;
    const d = ui.month, y = d.getFullYear(), m = d.getMonth();
    function shift(n) {
      ui.month = new Date(y, m + n, 1);
      ui.render();
    }
    const grid = el("div", "calendar");
    const toolbar = el(
      "div",
      "toolbar",
      button(tr("上个月", "Previous month"), () => shift(-1), "prev", "icon", true),
      el("h3", "", d.toLocaleDateString(ui.zh ? "zh-CN" : "en", { year: "numeric", month: "long" })),
      button(tr("下个月", "Next month"), () => shift(1), "next", "icon", true),
      button(tr("本月", "Current month"), () => {
        ui.month = /* @__PURE__ */ new Date();
        ui.render();
      })
    );
    for (const n of (ui.zh ? "一 二 三 四 五 六 日" : "Mon Tue Wed Thu Fri Sat Sun").split(" ")) grid.append(el("small", "weekday", n));
    const first = (new Date(y, m, 1).getDay() + 6) % 7;
    const days = /* @__PURE__ */ new Map();
    for (const t of all) for (const key of /* @__PURE__ */ new Set([t.planned, t.due])) {
      if (!key) continue;
      if (!days.has(key)) days.set(key, []);
      days.get(key).push(t);
    }
    for (let i = 0; i < first; i++) grid.append(el("div", "blank"));
    for (let i = 1; i <= new Date(y, m + 1, 0).getDate(); i++) {
      const key = day(new Date(y, m, i));
      const box = el("div", "day" + (key === ui.today ? " current" : ""), button(String(i), () => taskEditor(ui, void 0, key), void 0, "date"));
      const items = days.get(key) || [];
      const expanded = ui.expandedDays.has(key);
      acceptDrop(ui, box, { planned: key });
      for (const t of expanded ? items : items.slice(0, 3)) {
        const entry = button((t.due === key ? tr("截止 · ", "Due · ") : "") + t.title, () => taskEditor(ui, t), void 0, t.stage === "done" ? "finished" : t.due === key ? "deadline" : "");
        if (t.stage !== "done") draggable(ui, entry, t);
        box.append(entry);
      }
      if (items.length > 3) {
        const more = button(expanded ? tr("收起", "Less") : "＋ " + (items.length - 3), () => {
          if (expanded) ui.expandedDays.delete(key);
          else ui.expandedDays.add(key);
          ui.render();
        }, void 0, "link more");
        more.setAttribute("aria-expanded", String(expanded));
        box.append(more);
      }
      grid.append(box);
    }
    return el("div", "calendar-wrap", toolbar, grid);
  }

  // src/workbench/review.ts
  function reviewData(state, range, now) {
    const date = new Date(now);
    const bins = Array.from({ length: range }, (_, index) => {
      const a = new Date(date.getFullYear(), date.getMonth(), date.getDate() - range + 1 + index);
      const b = new Date(a.getFullYear(), a.getMonth(), a.getDate() + 1);
      return { date: day(a), start: +a, end: +b, ms: 0 };
    });
    const start = bins[0].start;
    const byProject = /* @__PURE__ */ new Map();
    const projectIds = new Map(state.tasks.map((t) => [t.id, t.projectId]));
    let cumulative = 0, duration = 0;
    function accumulate(id, from, to) {
      const end = Math.min(to, now);
      if (end <= from) return;
      cumulative += end - from;
      const at = Math.max(from, start);
      if (end <= at) return;
      duration += end - at;
      const project = id === null ? null : projectIds.get(id) || "";
      byProject.set(project, (byProject.get(project) || 0) + end - at);
      for (const bin of bins) {
        if (bin.start >= end) break;
        if (bin.end > at) bin.ms += Math.min(end, bin.end) - Math.max(at, bin.start);
      }
    }
    for (const session of state.sessions) accumulate(session.taskId, session.start, session.end);
    if (state.focus) accumulate(state.focus.taskId, state.focus.since, now);
    const done = state.tasks.filter((t) => t.stage === "done");
    const completed = done.filter((t) => t.completedAt != null && t.completedAt >= start && t.completedAt <= now).sort((a, b) => (b.completedAt || 0) - (a.completedAt || 0));
    const linked = state.results.filter((r) => r.taskId);
    return {
      bins,
      duration,
      cumulative,
      completed,
      doneCount: done.length,
      linked: linked.length,
      recent: linked.filter((r) => r.createdAt >= start && r.createdAt <= now).length,
      projects: Array.from(byProject.entries()).sort((a, b) => b[1] - a[1]),
      activeDays: bins.filter((bin) => bin.ms > 0).length
    };
  }
  function elapsed(ui, ms) {
    if (ms <= 0) return ui.tr("0 分钟", "0 min");
    if (ms < 1e3) return ui.tr("< 1 秒", "< 1 s");
    if (ms < 36e5) return ui.time(ms);
    const min = Math.floor(ms / 6e4) % 60;
    return Math.floor(ms / 36e5) + ui.tr(" 小时", " h") + (min ? " " + min + ui.tr(" 分", " min") : "");
  }
  function dailyChart(ui, stats) {
    const { el, tr } = ui;
    const dense = stats.bins.length === 30;
    const readout = el("small", "rv-readout");
    const graph = el("div", "rv-plot" + (dense ? " rv-month" : ""));
    const peak = Math.max(...stats.bins.map((b) => b.ms));
    const scale = peak > 36e5 ? 36e5 : peak >= 6e4 ? 6e4 : 1e3;
    const steps = [2, 4, 6, 8, 10, 12, 16, 20, 24, 30, 40, 50, 60];
    const top = (steps.find((v) => v * scale >= peak) ?? Math.ceil(peak / scale)) * scale;
    const unit = scale === 36e5 ? tr("小时", "h") : scale === 6e4 ? tr("分", "min") : tr("秒", "s");
    const label = (value) => value / scale + " " + unit;
    const axis = el("div", "rv-axis", el("small", "", label(top)), el("small", "", label(top / 2)), el("small", "", "0"));
    const chart = el("section", "chart rv-panel", el("header", "", el("h3", "", tr("每日专注", "Daily focus")), readout));
    const area = el("div", "rv-area", axis, graph);
    chart.append(area);
    if (!peak) {
      area.replaceChildren(el("p", "rv-empty", tr("这段时间暂无专注记录。", "No focus time in this period.")));
      return chart;
    }
    const last = stats.bins.length - 1;
    const defaultIndex = stats.bins[last].ms > 0 ? last : stats.bins.findLastIndex((b) => b.ms > 0);
    const bars = [];
    function show(index) {
      const bin = stats.bins[index];
      readout.textContent = (index === last ? tr("今天", "Today") : bin.date.slice(5)) + " · " + clock(bin.ms);
      bars.forEach((b, i) => {
        b.classList.toggle("rv-current", i === index);
        b.tabIndex = i === index ? 0 : -1;
      });
    }
    stats.bins.forEach((bin, index) => {
      const fill = el("span", "rv-fill");
      fill.style.height = bin.ms ? "max(3px, " + 100 * bin.ms / top + "%)" : "0";
      const caption = bin.date.slice(5).replace("-", "/");
      const text = index === last ? tr("今天", "Today") : caption;
      const visible = !dense || index === last || index % 6 === 0;
      const bar = el("div", "rv-day", el("div", "rv-track", fill), el("small", "", visible && text));
      bar.setAttribute("role", "img");
      bar.setAttribute("aria-label", bin.date + " · " + clock(bin.ms));
      bar.title = bin.date + " · " + clock(bin.ms);
      bar.onmouseenter = () => show(index);
      bar.onfocus = () => show(index);
      bar.onclick = () => bar.focus();
      bar.onkeydown = (e) => {
        const pos = e.key === "ArrowLeft" ? Math.max(0, index - 1) : e.key === "ArrowRight" ? Math.min(last, index + 1) : e.key === "Home" ? 0 : e.key === "End" ? last : null;
        if (pos != null) {
          e.preventDefault();
          bars[pos].focus();
        }
      };
      bars.push(bar);
      graph.append(bar);
    });
    show(defaultIndex);
    graph.onmouseleave = () => {
      const focused = bars.findIndex((b) => b === ui.doc.activeElement);
      show(focused < 0 ? defaultIndex : focused);
    };
    return chart;
  }
  function projectChart(ui, stats) {
    const { tr, el } = ui;
    const panel = el("section", "rv-panel", el(
      "header",
      "",
      el("h3", "", tr("项目投入", "Time by project")),
      el("small", "", tr("专注占比", "Focus share"))
    ));
    if (!stats.projects.length) {
      panel.append(el("p", "rv-empty", tr("专注后，这里会按项目汇总时间。", "Focus on a task to see its project here.")));
      return panel;
    }
    const rows = el("div", "rv-projects");
    for (const [id, ms] of stats.projects) {
      const name = id === null ? tr("自由专注", "Free focus") : ui.projectName(id);
      const ratio = ms / stats.duration * 100;
      const percent = ratio < 1 ? "<1%" : ratio.toFixed(0) + "%";
      const title = id && ui.projectNames.has(id) ? ui.button(name, () => ui.go("project", id), void 0, "rv-name") : el("span", "rv-name", name);
      const meter = el("progress");
      meter.max = stats.duration;
      meter.value = ms;
      meter.setAttribute("aria-label", name);
      meter.setAttribute("aria-valuetext", clock(ms) + " · " + percent);
      const value = el("small", "", elapsed(ui, ms));
      value.title = clock(ms);
      rows.append(el("div", "rv-project", title, value, meter, el("small", "rv-share", percent)));
    }
    panel.append(rows);
    return panel;
  }
  function review(ui) {
    const { tr, el } = ui;
    const range = ui.reviewDays;
    const stats = reviewData(ui.state, range, Date.now());
    const tabs = el("div", "rv-tabs");
    tabs.setAttribute("role", "group");
    tabs.setAttribute("aria-label", tr("统计周期", "Period"));
    for (const days of [7, 30]) {
      const button = ui.button(tr("近 " + days + " 天", days + " days"), () => {
        if (days === range) return;
        ui.reviewDays = days;
        ui.limit = 60;
        ui.render();
        ui.body.querySelector('.rv-tabs [aria-pressed="true"]')?.focus();
      });
      button.setAttribute("aria-pressed", String(days === range));
      tabs.append(button);
    }
    const dateText = stats.bins[0].date + " – " + stats.bins[range - 1].date;
    const toolbar = el("div", "rv-toolbar", el("small", "", ui.icon("calendar"), dateText), tabs);
    const metric = (name, value, summary, icon) => el("div", "rv-metric", el("small", "", ui.icon(icon), name), el("strong", "", value), el("small", "", summary));
    const all = tr("累计 ", "All time ");
    const metrics = el(
      "div",
      "rv-metrics",
      metric(tr("专注时长", "Focus time"), elapsed(ui, stats.duration), all + elapsed(ui, stats.cumulative), "time"),
      metric(tr("完成任务", "Tasks completed"), String(stats.completed.length), all + stats.doneCount, "done"),
      metric(tr("新建并关联的成果", "New linked results"), String(stats.recent), all + stats.linked, "book"),
      metric(tr("专注天数", "Active days"), stats.activeDays + " / " + range, tr("日均 ", "Daily avg ") + elapsed(ui, stats.duration / range), "calendar")
    );
    const completed = group(ui, tr("本期完成", "Completed in this period"), stats.completed);
    if (!stats.completed.length) completed.append(el("p", "rv-note", tr("本期还没有已完成的任务。", "No tasks completed in this period.")));
    return el("div", "rv", toolbar, metrics, el("div", "rv-grid", dailyChart(ui, stats), projectChart(ui, stats)), completed);
  }

  // src/workbench/library.ts
  function projects(ui) {
    const { el, button, tr, state } = ui;
    const panel = el("div", "projects");
    const totals = new Map(state.projects.map((p) => [p.id, { tasks: 0, complete: 0, waiting: 0 }]));
    for (const t of state.tasks) {
      const count = totals.get(t.projectId);
      if (count) {
        count.tasks++;
        if (t.stage === "done") count.complete++;
      }
    }
    for (const c of state.candidates) {
      const count = totals.get(c.projectId);
      if (count && !c.ignored) count.waiting++;
    }
    for (const p of state.projects.filter((p2) => ui.matches(p2.name))) {
      const { tasks, complete, waiting } = totals.get(p.id);
      const progress = el("progress");
      progress.setAttribute("aria-label", p.name + " · " + tr("完成进度", "Completion"));
      progress.max = tasks || 1;
      progress.value = complete;
      const card = el(
        "section",
        "summary",
        el(
          "header",
          "",
          button(p.name, () => ui.go("project", p.id), "projects", "title"),
          button(tr("编辑项目", "Edit project"), () => projectEditor(ui, p), "edit", "icon", true)
        ),
        el(
          "div",
          "meta",
          el("span", "", tr("关联分类 ", "Collections ") + p.collections.length),
          !!p.pendingCollections?.length && el("span", "inbox-wait", tr("等待首次同步", "Initial sync pending")),
          el("span", "", tr("已完成 ", "Completed ") + complete + " / " + tasks)
        ),
        progress,
        el(
          "div",
          "toolbar",
          button(tr("待筛选 ", "Inbox ") + waiting, () => ui.go("pool", p.id), "pool", "link"),
          button(tr("项目任务", "Project tasks"), () => ui.go("project", p.id), "next", "link")
        )
      );
      panel.append(card);
    }
    if (!panel.childElementCount) return placeholder(
      ui,
      ui.query ? tr("没有匹配的项目", "No matching projects") : tr("建立科研项目，关联 Zotero 分类后即可筛选文献。", "Create a project and connect a collection to screen papers."),
      button(tr("新建项目", "New project"), () => projectEditor(ui), "plus", "primary")
    );
    return panel;
  }
  var pendingPools = /* @__PURE__ */ new WeakSet();
  var schedules = /* @__PURE__ */ new WeakMap();
  var keyOf = (row) => JSON.stringify([row.projectId, row.paperId]);
  async function processRows(ui, type, rows, planned) {
    if (!ui.active || pendingPools.has(ui) || !rows.length) return;
    const { tr } = ui;
    const batches = /* @__PURE__ */ new Map();
    const completed = /* @__PURE__ */ new Set();
    for (const row of rows) {
      if (!batches.has(row.projectId)) batches.set(row.projectId, /* @__PURE__ */ new Set());
      batches.get(row.projectId).add(row.paperId);
    }
    pendingPools.add(ui);
    try {
      ui.render();
      for (const [projectId, ids] of batches) {
        const eligible = ui.state.candidates.filter((c) => c.projectId === projectId && ids.has(c.paperId) && (type !== "admit" || !ui.papers.get(c.paperId)?.missing) && (type === "admit" || c.ignored === (type === "restore")));
        if (!eligible.length) continue;
        const requested = new Set(eligible.map(keyOf));
        const before = type === "admit" ? new Set(ui.state.tasks.map((t) => t.id)) : null;
        await ui.dispatch({ type, projectId, paperIds: eligible.map((c) => c.paperId), ...planned ? { planned } : {} });
        if (before) {
          for (const task of ui.state.tasks) {
            if (task.projectId === projectId && !before.has(task.id) && requested.has(keyOf(task)) && task.planned === (planned || "")) {
              completed.add(keyOf(task));
            }
          }
        } else {
          for (const row of ui.state.candidates) {
            if (row.projectId === projectId && requested.has(keyOf(row)) && row.ignored === (type === "ignore")) completed.add(keyOf(row));
          }
        }
      }
      const label = type === "ignore" ? tr("已忽略", "Ignored") : type === "restore" ? tr("已恢复至待筛选", "Returned to inbox") : planned ? tr("已排期 ", "Scheduled ") + planned : tr("已加入全部任务", "Added to all tasks");
      const skipped = rows.length - completed.size;
      ui.notice(label + " · " + completed.size + (skipped ? tr("，未处理 ", " · Skipped ") + skipped : ""), !!skipped);
    } catch (err) {
      throw new Error(tr("已处理 ", "Processed ") + completed.size + " / " + rows.length + " · " + String(err));
    } finally {
      for (const id of completed) ui.selected.delete(id);
      if (!ui.selected.size) schedules.delete(ui);
      pendingPools.delete(ui);
      if (ui.active) ui.render();
    }
  }
  function projectLinks(ui) {
    const map = /* @__PURE__ */ new Map();
    const include = (paperId, projectId) => {
      if (!map.has(paperId)) map.set(paperId, /* @__PURE__ */ new Set());
      map.get(paperId).add(projectId);
    };
    for (const c of ui.state.candidates) include(c.paperId, c.projectId);
    for (const t of ui.state.tasks) if (t.paperId && t.projectId) include(t.paperId, t.projectId);
    return map;
  }
  function pool(ui) {
    const { tr, el, button, state } = ui;
    const busy = pendingPools.has(ui);
    const project = ui.select([["", tr("全部项目", "All projects")], ...ui.projectNames.entries()], ui.poolProject, tr("项目", "Project"));
    function reset() {
      ui.limit = 60;
      ui.render();
    }
    project.onchange = () => {
      ui.poolProject = project.value;
      reset();
    };
    const tabs = el("div", "inbox-tabs");
    tabs.setAttribute("role", "group");
    tabs.setAttribute("aria-label", tr("筛选文献", "Filter papers"));
    const filters = { all: tr("全部", "All"), fresh: tr("新增", "New"), initial: tr("存量", "Existing"), ignored: tr("已忽略", "Ignored") };
    const links = projectLinks(ui);
    const valid = /* @__PURE__ */ new Set();
    const source = state.candidates.filter((c) => {
      const p = ui.papers.get(c.paperId);
      if (!p) return false;
      if (ui.selected.size) valid.add(keyOf(c));
      return (!ui.poolProject || ui.poolProject === c.projectId) && ui.matches([p.author, p.title, p.year, ui.projectName(c.projectId)].join(" "));
    });
    for (const k of ui.selected) if (!valid.has(k)) ui.selected.delete(k);
    if (!ui.selected.size && !busy) schedules.delete(ui);
    const subset = (key) => source.filter((c) => c.ignored ? key === "ignored" : key === "all" || key === (c.fresh ? "fresh" : "initial"));
    for (const key of Object.keys(filters)) {
      const count = subset(key).length;
      const tab = button(filters[key] + " " + count, () => {
        ui.filter = key;
        reset();
      });
      tab.replaceChildren(filters[key], el("small", "", String(count)));
      tab.setAttribute("aria-pressed", String(ui.filter === key));
      tabs.append(tab);
    }
    const entries = subset(ui.filter).sort((a, b) => Number(b.fresh) - Number(a.fresh));
    const visible = entries.slice(0, ui.limit);
    const body = el("div", "inbox", el("div", "inbox-head", tabs, project));
    const bar = el("div", "toolbar bulk");
    bar.setAttribute("role", "region");
    bar.setAttribute("aria-label", tr("批量操作", "Batch actions"));
    const checks = /* @__PURE__ */ new Map();
    const all = ui.input("checkbox", "", tr("选择已显示的文献", "Select visible items"));
    all.disabled = busy || !visible.length;
    all.onchange = () => {
      for (const [k, check] of checks) {
        check.checked = all.checked;
        if (check.checked) ui.selected.add(k);
        else ui.selected.delete(k);
      }
      updateBar();
    };
    function updateBar() {
      const selected = entries.filter((c) => ui.selected.has(keyOf(c)));
      const hidden = ui.selected.size - selected.length;
      all.checked = visible.length > 0 && visible.every((c) => ui.selected.has(keyOf(c)));
      all.indeterminate = !all.checked && visible.some((c) => ui.selected.has(keyOf(c)));
      const total = tr("已选 ", "Selected ") + selected.length + " / " + entries.length;
      const summary = el("span", "", total);
      summary.setAttribute("aria-live", "polite");
      bar.replaceChildren(el("label", "check", all, summary));
      if (busy) {
        bar.append(el("small", "", tr("正在处理…", "Saving…")));
        return;
      }
      if (hidden) bar.append(el("small", "inbox-hidden", tr("筛选外另有 ", "Excluding ") + hidden + tr(" 项，不参与本次操作", " hidden selections")));
      if (entries.length > visible.length && selected.length < entries.length) bar.append(button(
        tr("全选筛选结果", "Select all matches"),
        () => {
          for (const c of entries) ui.selected.add(keyOf(c));
          ui.render();
        },
        void 0,
        "link"
      ));
      if (ui.selected.size) bar.append(button(tr("清空选择", "Clear selection"), () => {
        ui.selected.clear();
        ui.render();
      }, void 0, "link"));
      else schedules.delete(ui);
      if (!selected.length) return;
      const date = ui.input("date", schedules.get(ui) || "", tr("计划日期", "Plan date"));
      const schedule = button(tr("按日期加入", "Schedule"), () => {
        if (!date.value || !date.checkValidity()) {
          date.reportValidity();
          return;
        }
        return processRows(ui, "admit", selected, date.value);
      }, void 0, "inbox-button");
      date.required = true;
      date.oninput = date.onchange = () => {
        schedules.set(ui, date.value);
        schedule.disabled = !date.value || !date.checkValidity();
      };
      schedule.disabled = !date.value;
      const commands = el(
        "div",
        "inbox-commands",
        button(tr("加入今天", "Plan today"), () => processRows(ui, "admit", selected, day()), "calendar", "primary"),
        button(tr("加入计划", "Add tasks"), () => processRows(ui, "admit", selected), "plus", "inbox-button"),
        el("div", "inbox-date", date, schedule),
        ui.filter === "ignored" ? button(tr("恢复待筛选", "Restore to inbox"), () => processRows(ui, "restore", selected), void 0, "inbox-button") : button(tr("忽略", "Ignore"), () => processRows(ui, "ignore", selected), void 0, "inbox-button")
      );
      bar.append(commands);
    }
    if (entries.length || ui.selected.size) body.append(bar);
    if (!entries.length) body.append(placeholder(
      ui,
      state.projects.length ? tr("当前筛选下没有文献。", "No papers match this filter.") : tr("先建立项目并关联 Zotero 分类。", "Create a project and link a collection first."),
      ui.poolProject || ui.filter !== "all" || ui.query ? button(tr("重置筛选", "Reset filters"), () => {
        ui.poolProject = "";
        ui.filter = "all";
        ui.query = "";
        reset();
      }, "refresh") : button(tr("管理项目", "Manage projects"), () => ui.go("projects"), "projects")
    ));
    for (const c of visible) {
      const p = ui.papers.get(c.paperId), k = keyOf(c);
      const check = ui.input("checkbox", k, p.title + " · " + ui.projectName(c.projectId));
      checks.set(k, check);
      check.checked = ui.selected.has(k);
      check.disabled = busy;
      check.onchange = () => {
        check.checked ? ui.selected.add(k) : ui.selected.delete(k);
        updateBar();
      };
      const projects2 = links.get(p.id);
      const shared = el("span", "inbox-cross", tr("跨 ", "Across ") + projects2.size + tr(" 个项目", " projects"));
      if (projects2.size > 1) {
        shared.title = Array.from(projects2, (id) => ui.projectName(id)).join(" · ") + tr("。各项目独立排期。", ". Scheduled separately per project.");
      }
      const sourceLabel = c.fresh ? filters.fresh : filters.initial;
      const title = button(p.title, () => ui.api.open(p.id), void 0, "title");
      title.disabled = !!p.missing;
      body.append(el(
        "div",
        "task",
        check,
        el(
          "div",
          "copy",
          title,
          el(
            "div",
            "meta",
            el("span", c.fresh ? "inbox-fresh" : "", sourceLabel),
            el("span", "", ui.projectName(c.projectId)),
            projects2.size > 1 && shared,
            !!(p.author || p.year) && el("span", "inbox-author", [p.author, p.year].filter(Boolean).join(" · ")),
            !!p.missing && el("span", "warning", tr("原文献不可用", "Source unavailable"))
          )
        ),
        !busy && el(
          "div",
          "actions",
          c.ignored ? button(tr("恢复待筛选", "Restore to inbox"), () => processRows(ui, "restore", [c]), "refresh", "icon", true) : button(tr("忽略", "Ignore"), () => processRows(ui, "ignore", [c]), "close", "icon", true),
          !p.missing && button(tr("加入今天", "Plan today"), () => processRows(ui, "admit", [c], day()), "calendar", "icon", true),
          !p.missing && button(tr("加入计划", "Add task"), () => processRows(ui, "admit", [c]), "plus", "inbox-button")
        )
      ));
    }
    updateBar();
    if (entries.length > ui.limit) body.append(button(tr("显示更多", "Show more") + " · " + visible.length + " / " + entries.length, () => {
      ui.limit += 60;
      ui.render();
    }, void 0, "link"));
    return body;
  }

  // src/workbench/mount.ts
  function sidebar(ui) {
    const { el, tr, labels, button, go, state, page } = ui;
    const mark = el("img");
    mark.src = "icons/taskflow.svg";
    mark.alt = "";
    const logo = el("div", "brand", mark, el("span", "", "Zotero TaskFlow"));
    const side = el("nav", "rail", logo);
    const counts = {
      today: state.tasks.filter((t) => onToday(t, ui.today) || t.id === state.focus?.taskId).length,
      pool: state.candidates.filter((c) => !c.ignored).length
    };
    function link(key) {
      const btn = button(labels[key], () => go(key), key, key === page ? "selected" : "");
      if (key === page) btn.setAttribute("aria-current", "page");
      if ((key === "today" || key === "pool") && counts[key]) btn.append(el("small", "count", String(counts[key])));
      side.append(btn);
    }
    link("today");
    link("pool");
    link("tasks");
    side.append(el("small", "caption", tr("研读视图", "Views")));
    link("board");
    link("calendar");
    link("matrix");
    link("review");
    side.append(el("div", "caption", tr("科研项目", "Research"), button(tr("新建项目", "New project"), () => projectEditor(ui), "plus", "icon", true)));
    link("projects");
    const names = el("div", "project-links");
    for (const [index, p] of state.projects.entries()) {
      const btn = button(p.name, () => go("project", p.id), void 0, ui.project === p.id && page === "project" ? "selected" : "");
      const dot = el("i", "project-dot");
      if (p.pendingCollections?.length) {
        const waiting = el("span", "pending-scan");
        waiting.title = tr("等待首次同步", "Waiting for the initial sync");
        waiting.setAttribute("aria-label", waiting.title);
        btn.append(waiting);
      }
      dot.style.setProperty("--tone", String([169, 212, 36, 266, 348, 120][index % 6]));
      btn.prepend(dot);
      names.append(btn);
    }
    side.append(names, button(tr("伴读窗口", "Companion"), () => ui.api.openWindow("companion"), "companion", "companion-launch"));
    return side;
  }
  function companion(ui) {
    const { el, state, button, tr } = ui;
    const task = state.focus?.taskId ? ui.taskMap.get(state.focus.taskId) : void 0;
    const main = el("main", "small", el(
      "header",
      "",
      el("h3", "", tr("伴读", "Companion")),
      button(tr("打开工作台", "Workbench"), () => ui.api.openWindow("main"), "companion", "link")
    ));
    if (ui.issue) main.append(issueBanner(ui));
    if (task) {
      main.append(focusBanner(ui, task));
      if (task.stage === "deep" && task.steps.length) {
        main.append(el("h3", "step-title", tr("精读清单", "Reading checklist"), el("small", "count", task.steps.filter((x) => x.done).length + " / " + task.steps.length)));
      }
      if (task.stage === "deep") task.steps.forEach((s, i) => {
        const title = stepLabel(s.title, ui.zh);
        const check = ui.input("checkbox", "", title);
        check.checked = s.done;
        check.onchange = () => ui.run(async () => {
          try {
            await ui.dispatch({ type: "step", id: task.id, index: i, title: s.title, profile: task.profile, done: check.checked });
          } catch (e) {
            check.checked = s.done;
            throw e;
          }
        });
        main.append(el("label", "check step", check, title));
      });
    } else {
      main.append(freeFocus(ui));
      const open = state.tasks.filter((t) => t.stage !== "done").sort((a, b) => Number(onToday(b, ui.today)) - Number(onToday(a, ui.today)));
      if (open.length || state.freeElapsed === void 0) main.append(open.length ? group(ui, tr("选择专注任务", "Choose a task"), open, true) : placeholder(ui, tr("没有待办任务", "No open tasks"), button(tr("新建任务", "New task"), () => taskEditor(ui, void 0, ui.today), "plus", "primary")));
    }
    return main;
  }
  function mainPage(ui) {
    const { tr, el, button, page, labels } = ui;
    const toolbar = el("div", "toolbar");
    const main = el("main", "");
    if (ui.api.switchWorkspace) {
      const tab = ui.win.parent !== ui.win;
      const move = button(tab ? tr("独立窗口", "Open in window") : tr("移回标签页", "Move to tab"), () => {
        if (ui.scheduling || ui.modal.open) return;
        const { page: page2, project, poolProject, query, month, limit, filter, taskFilter, selected, collapsed, expandedDays, planning, planDate, schedule } = ui;
        ui.api.switchWorkspace?.(ui.win, {
          page: page2,
          project,
          poolProject,
          query,
          month: +month,
          limit,
          filter,
          taskFilter,
          selected: [...selected],
          collapsed: [...collapsed],
          expandedDays: [...expandedDays],
          scroll: main.scrollTop,
          planning,
          planDate,
          schedule: [...schedule],
          reviewDays: ui.reviewDays
        });
      }, tab ? "popout" : "dock", "view-switch");
      toolbar.append(move);
    }
    const search = ui.input("search", ui.query, tr("搜索", "Search"));
    search.placeholder = page === "pool" ? tr("搜索文献、作者、年份", "Title, author or year") : page === "projects" ? tr("搜索项目", "Find projects") : tr("搜索任务或项目", "Find tasks or projects");
    search.oninput = () => {
      ui.query = search.value;
      if (page !== "pool") ui.selected.clear();
      ui.schedule.clear();
      ui.limit = 60;
      content();
    };
    const refresh = button(tr("刷新分类", "Refresh collections"), async () => {
      refresh.disabled = true;
      try {
        await ui.api.refresh();
        ui.refresh();
        ui.notice(tr("已刷新分类", "Collections refreshed"));
      } finally {
        refresh.disabled = false;
      }
    }, "refresh", "icon", true);
    if (page === "project") {
      const p = ui.state.projects.find((p2) => p2.id === ui.project);
      if (p) toolbar.append(
        button(tr("编辑项目", "Edit project"), () => projectEditor(ui, p), "edit", "icon", true),
        button(labels.pool, () => ui.go("pool", p.id), "pool")
      );
    }
    if (page === "today" || page === "tasks") toolbar.append(button(tr("新建待办", "New to-do"), () => todoEditor(ui), "plus"));
    if (page === "pool" || page === "projects") toolbar.append(refresh, button(tr("新建项目", "New project"), () => projectEditor(ui), "plus", "primary"));
    else toolbar.append(button(tr("新建任务", "New task"), () => taskEditor(ui, void 0, page === "today" ? ui.today : ""), "plus", "primary"));
    const toggle = button(tr("导航", "Navigation"), () => ui.root.classList.toggle("expanded"), "menu", "icon menu", true);
    const top = el("header", "top", toggle, page !== "review" && el("div", "search", ui.icon("search"), search, el("kbd", "", "Ctrl K")), toolbar);
    const date = (/* @__PURE__ */ new Date()).toLocaleDateString(ui.zh ? "zh-CN" : "en", { month: "long", day: "numeric", weekday: "long" });
    const panel = el("div", "page");
    const head = el("div", "page-title", el("h1", "", labels[page]), page === "today" && el("small", "date-label", date));
    if (page === "today") {
      if (!ui.state.focus && ui.state.freeElapsed === void 0) head.append(freeFocus(ui));
      if (ui.state.tasks.length || ui.state.sessions.length || ui.state.focus) head.append(daySummary(ui));
    }
    if (page !== "today" && ui.state.focus?.taskId === null) {
      const live = button(tr("返回自由专注", "Return to free focus"), () => ui.go("today"), "time", "live-clock", true);
      const value = el("time", "", clock((ui.state.freeElapsed ?? 0) + Math.max(0, Date.now() - ui.state.focus.since)));
      value.dataset.timer = "free";
      live.append(value);
      head.append(live);
    }
    if (page === "board") head.append(el("small", "hint", tr("拖动卡片切换研读阶段", "Drag a task to change its stage")));
    if (page === "calendar") head.append(el("small", "hint", tr("拖动调整计划日，截止日不变", "Drag to reschedule without moving deadlines")));
    main.append(top, head);
    if (ui.issue) main.append(issueBanner(ui));
    main.append(panel);
    function content() {
      const all = page === "pool" || page === "projects" || page === "review" ? [] : ui.state.tasks.filter((t) => (page !== "project" || t.projectId === ui.project) && ui.matches(ui.title(t))).sort((a, b) => (a.due || "z").localeCompare(b.due || "z") || Number(b.important) - Number(a.important) || b.createdAt - a.createdAt);
      panel.replaceChildren(page === "pool" ? pool(ui) : page === "projects" ? projects(ui) : page === "review" ? review(ui) : page === "calendar" ? calendar(ui, all) : page === "board" || page === "matrix" ? columns(ui, all) : list(ui, all));
    }
    content();
    return main;
  }
  function mount(root2, api, mode2) {
    const ui = new UI(root2, api, mode2 === "companion");
    const { body, win: win2, abort } = ui;
    const signal = abort.signal;
    ui.render = () => {
      if (!ui.active) return;
      const scroll = body.querySelector("main")?.scrollTop || 0;
      const nav = body.querySelector(".project-links")?.scrollTop || 0;
      const active = ui.doc.activeElement, search = active?.matches(".search input") ? active : null;
      const pos = search?.selectionStart;
      if (ui.compact) body.replaceChildren(companion(ui));
      else body.replaceChildren(sidebar(ui), mainPage(ui));
      body.querySelector("main").scrollTop = scroll;
      const names = body.querySelector(".project-links");
      if (names) names.scrollTop = nav;
      if (search) {
        const f = body.querySelector(".search input");
        f?.focus();
        if (pos != null) f?.setSelectionRange(pos, pos);
      }
    };
    const stop = api.subscribe((state) => {
      if (!ui.active || state.revision <= ui.state.revision) return;
      ui.sync(state);
      ui.render();
    });
    const stopErrors = api.onLibraryError?.((message) => {
      if (ui.active && ui.issue !== message) {
        ui.issue = message;
        ui.render();
      }
    });
    const cleanup = () => {
      if (ui.active) {
        stopErrors?.();
        stop();
        win2.clearInterval(tick);
        ui.cleanup();
      }
    };
    let minute = Math.floor(Date.now() / 6e4);
    const tick = win2.setInterval(() => {
      const current = day();
      const now = Math.floor(Date.now() / 6e4);
      if (now !== minute && ui.page === "review" && ui.state.focus && !ui.modal.open) ui.render();
      minute = now;
      if (current !== ui.today) {
        ui.today = current;
        ui.render();
      }
      const total = body.querySelector(".duration");
      if (total) updateTotal(total, ui);
      const focus = ui.state.focus;
      if (focus) for (const node of body.querySelectorAll("time[data-timer]")) {
        const base = focus.taskId === null ? ui.state.freeElapsed : ui.taskMap.get(focus.taskId)?.elapsed;
        node.textContent = clock((base ?? 0) + Math.max(0, Date.now() - focus.since));
      }
    }, 1e3);
    win2.addEventListener("unload", cleanup, { signal });
    win2.addEventListener("keydown", (e) => {
      if (e.key === "Escape") root2.classList.remove("expanded");
      if (!ui.modal.open && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        const input = body.querySelector(".search input");
        if (input) {
          e.preventDefault();
          input.focus();
          input.select();
        }
      }
    }, { signal });
    body.addEventListener("click", (e) => {
      if (e.target instanceof win2.Element && e.target.closest("main") && !e.target.closest(".menu")) root2.classList.remove("expanded");
    }, { signal });
    const saved = ui.compact ? void 0 : api.navigation?.(win2);
    if (saved) {
      const { month, scroll, selected, collapsed, expandedDays, schedule, ...fields } = saved;
      Object.assign(ui, fields, {
        month: new Date(month),
        selected: new Set(selected),
        collapsed: new Set(collapsed),
        expandedDays: new Set(expandedDays),
        schedule: new Map(schedule)
      });
    }
    ui.sync(ui.state);
    ui.render();
    if (saved) body.querySelector("main").scrollTop = saved.scroll;
    return cleanup;
  }

  // src/host/view.ts
  var win = window;
  var host = win.parent !== win ? win.parent : win.opener;
  var app = win.arguments?.[0]?.Zotero?.TaskFlow ?? host?.Zotero?.TaskFlow;
  var root = document.getElementById("app");
  if (!app) throw new Error("TaskFlow host unavailable");
  var mode = new URLSearchParams(location.search).get("mode") === "companion" ? "companion" : "main";
  document.documentElement.lang = navigator.language;
  mount(root, app, mode);
  if (mode === "main") app.workspaceReady?.(win);
})();

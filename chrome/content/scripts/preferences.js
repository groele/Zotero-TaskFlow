"use strict";
(() => {
  // src/host/settings-tabs.ts
  function bindSettingsTabs(root, signal) {
    const tabs = Array.from(root.querySelectorAll?.(".flow-tabs > button") ?? []);
    const panels = tabs.map((tab) => root.ownerDocument.getElementById(tab.getAttribute("aria-controls")));
    function activate(index, focus = false) {
      tabs.forEach((tab, i) => {
        const selected = i === index;
        tab.tabIndex = selected ? 0 : -1;
        tab.setAttribute("aria-selected", String(selected));
        const panel = panels[i];
        if (!panel) return;
        panel.hidden = !selected;
        if (selected && !panel.hasAttribute("data-visited")) {
          const first = panel.querySelector("details");
          if (first) first.open = true;
          panel.setAttribute("data-visited", "true");
        }
      });
      if (focus) tabs[index]?.focus();
    }
    tabs.forEach((tab, i) => {
      tab.addEventListener("click", () => activate(i), { signal });
      tab.addEventListener("keydown", (event) => {
        const next = /* @__PURE__ */ new Map([
          ["Home", 0],
          ["End", tabs.length - 1],
          ["ArrowLeft", (i + tabs.length - 1) % tabs.length],
          ["ArrowRight", (i + 1) % tabs.length]
        ]);
        const index = next.get(event.key);
        if (index === void 0) return;
        event.preventDefault();
        activate(index, true);
      }, { signal });
    });
    activate(Math.max(0, tabs.findIndex((tab) => tab.getAttribute("aria-selected") === "true")));
  }

  // src/host/archive-controls.ts
  function mountArchive(w, api, signal) {
    const doc = w.document;
    const find = (key) => doc.getElementById("tf-" + key);
    const select = (key) => doc.getElementById("tf-" + key);
    const history = select("history");
    const status = find("archive-status");
    const report = (key) => {
      if (signal.aborted) return;
      status.dataset.tone = ["error", "rejected"].includes(key) ? "error" : "ok";
      status.setAttribute("data-l10n-id", key === "selection" ? "taskflow-flow-selection" : "taskflow-archive-" + key);
    };
    const option = (text, value = text) => {
      const el = doc.createElementNS("http://www.w3.org/1999/xhtml", "option");
      el.textContent = text;
      el.value = value;
      return el;
    };
    let verified = "";
    history.addEventListener("change", () => {
      verified = "";
      report(api.status() === "pending" ? "pending" : "selection");
      update();
    }, { signal });
    let busy = false;
    function update() {
      const p = api.settings();
      const pending = api.status() === "pending";
      find("destination").textContent = api.directory();
      find("auto").checked = p.auto;
      find("hours").value = String(p.hours);
      find("keep").value = String(p.keep);
      for (const key of ["choose", "default", "reveal", "auto", "hours", "keep", "apply", "verify", "history", "cancel", "refresh"]) {
        find(key).disabled = busy || key === "apply" && verified !== history.value || pending && !["cancel", "reveal", "verify", "history", "refresh"].includes(key) || !p.auto && ["hours", "keep"].includes(key) || !history.value && ["verify", "apply", "history"].includes(key);
      }
      find("cancel").hidden = !pending;
    }
    let generation = 0;
    async function refresh() {
      const serial = ++generation;
      verified = "";
      update();
      try {
        const ids = await api.list();
        if (signal.aborted || serial !== generation) return;
        const selected = history.value;
        history.replaceChildren(...ids.map((id) => {
          const date = id.slice(0, 16).replace(/^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z$/, "$1-$2-$3T$4:$5:$6Z");
          return option(new Date(date).toLocaleString() + " · " + id.slice(-6), id);
        }));
        if (ids.includes(selected)) history.value = selected;
        if (!ids.length) {
          const empty = option("", "");
          empty.setAttribute("data-l10n-id", "taskflow-flow-empty-list");
          history.append(empty);
        }
        report(api.status() || (ids.length ? "ready" : "empty"));
      } catch {
        if (signal.aborted || serial !== generation) return;
        history.replaceChildren();
        report("error");
      }
      if (!signal.aborted) update();
    }
    function bind(key, fn) {
      find(key).addEventListener(["auto", "hours", "keep"].includes(key) ? "change" : "click", async () => {
        if (busy || signal.aborted || find(key).disabled) return;
        busy = true;
        try {
          const result = fn();
          update();
          const message = await result;
          if (signal.aborted) return;
          if (message) report(message);
          else await refresh();
        } catch {
          report("error");
        } finally {
          busy = false;
          if (!signal.aborted) update();
        }
      }, { signal });
    }
    for (const key of ["auto", "hours", "keep"]) bind(key, async () => {
      if (key !== "auto" && (!find(key).validity.valid || !Number.isInteger(find(key).valueAsNumber))) return "range";
      await api.configure({
        ...api.settings(),
        auto: find("auto").checked,
        hours: Number(find("hours").value),
        keep: Number(find("keep").value)
      });
      return "changed";
    });
    bind("default", async () => {
      await api.configure({ ...api.settings(), root: "" });
    });
    bind("choose", async () => {
      const host = w;
      const picker = host.Cc["@mozilla.org/filepicker;1"].createInstance(host.Ci.nsIFilePicker);
      picker.init(host.browsingContext || host, find("choose").textContent, picker.modeGetFolder);
      const code = await new Promise((resolve) => picker.open(resolve));
      if (!signal.aborted && code === picker.returnOK && picker.file?.path) {
        await api.configure({ ...api.settings(), root: picker.file.path });
      }
    });
    bind("reveal", async () => {
      await api.reveal();
    });
    bind("refresh", async () => {
    });
    bind("verify", async () => {
      const id = history.value;
      const serial = generation;
      verified = "";
      await api.verify(id);
      if (serial === generation && history.value === id) {
        verified = id;
        return "verified";
      }
    });
    bind("apply", async () => {
      const id = history.value;
      if (!verified || verified !== id) return;
      verified = "";
      const message = await doc.l10n.formatValue("taskflow-archive-confirm");
      if (!signal.aborted && message && message !== "taskflow-archive-confirm" && history.value === id) await api.request(id, (b) => !signal.aborted && w.confirm(message + "\n\n" + new Date(b.savedAt).toLocaleString()));
    });
    bind("cancel", async () => {
      api.cancel();
    });
    void refresh();
    return refresh;
  }

  // src/host/settings.ts
  var instances = /* @__PURE__ */ new WeakMap();
  async function init(w) {
    const doc = w.document;
    const app = w.Zotero.TaskFlow;
    const root = doc.getElementById("taskflow-research-settings");
    if (!root) return;
    instances.get(root)?.abort();
    const controller = new w.AbortController();
    const { signal } = controller;
    instances.set(root, controller);
    bindSettingsTabs(root, signal);
    const node = (id) => doc.getElementById("tf-" + id);
    const input = (id) => node(id);
    const panel = node("data-panel");
    const status = node("status");
    const syncState = node("sync-state");
    const dataState = node("data-state");
    const controls = ["notes", "tags", "reset", "backup", "restore", "main", "companion", "retry", "windowed"];
    const localize = (element, key, tone) => {
      element.dataset.tone = tone;
      const id = "taskflow-" + key;
      if (element.getAttribute("data-l10n-id") !== id) element.setAttribute("data-l10n-id", id);
      element.hidden = false;
    };
    const report = (key, tone = "ok") => localize(status, key, tone);
    node("build").setAttribute("data-l10n-args", JSON.stringify({ version: app.version }));
    for (const key of controls) input(key).disabled = true;
    status.hidden = true;
    node("warning").hidden = true;
    syncState.hidden = true;
    localize(dataState, "loading", "idle");
    root.addEventListener("unload", () => {
      controller.abort();
      instances.delete(root);
      if (w.TaskFlowSettings === init) Reflect.deleteProperty(w, "TaskFlowSettings");
    }, { signal, once: true });
    let busy = false;
    let failed = false;
    let settings = { notes: false, tags: false };
    let subscribed = false;
    function updateDependencies() {
      if (signal.aborted) return;
      const { notes, tags } = settings;
      for (const key of controls) {
        input(key).disabled = busy || (key === "restore" ? !failed : failed);
      }
      input("reset").disabled = busy || failed || !notes && !tags;
      input("notes").checked = notes;
      input("tags").checked = tags;
      input("windowed").checked = !!settings.windowed;
      syncState.hidden = failed;
      if (!failed) {
        const badge = notes && tags ? "sync-both" : notes ? "sync-notes" : tags ? "sync-tags" : "sync-off";
        localize(syncState, badge, notes || tags ? "ok" : "idle");
      }
      localize(dataState, failed ? "data-failed" : "data-ready", failed ? "error" : "ok");
    }
    function watch() {
      if (subscribed || signal.aborted) return;
      settings = app.snapshot().settings;
      const unsubscribe = app.subscribe((next) => {
        if (signal.aborted) return;
        if (settings.notes === next.settings.notes && settings.tags === next.settings.tags && settings.windowed === next.settings.windowed) return;
        settings = next.settings;
        updateDependencies();
      });
      signal.addEventListener("abort", unsubscribe, { once: true });
      subscribed = true;
    }
    function bind(key, action, pending, success, error) {
      const event = key === "notes" || key === "tags" || key === "windowed" ? "change" : "click";
      input(key).addEventListener(event, async () => {
        if (busy || input(key).disabled) return;
        busy = true;
        report(pending, "pending");
        try {
          const saving = action();
          for (const id of controls) input(id).disabled = true;
          await saving;
          if (signal.aborted) return;
          if (key === "restore") {
            watch();
            failed = false;
          }
          if (key === "retry") node("warning").hidden = true;
          report(success);
        } catch {
          if (signal.aborted) return;
          report(error, "error");
        } finally {
          busy = false;
          if (!signal.aborted) updateDependencies();
        }
      }, { signal });
    }
    try {
      await app.ready;
      if (signal.aborted) return;
      const unwatch = app.onLibraryError?.((message) => {
        if (!signal.aborted) node("warning").hidden = !message;
      });
      if (unwatch) signal.addEventListener("abort", unwatch, { once: true });
      failed = app.unavailable();
      if (!failed) watch();
      else {
        doc.getElementById("taskflow-settings-tab-2")?.click();
        panel.open = true;
        report("unavailable", "error");
      }
    } catch {
      if (!signal.aborted) {
        localize(dataState, "data-failed", "error");
        report("init-failed", "error");
      }
      return;
    }
    for (const key of ["notes", "tags"]) {
      bind(key, () => app.dispatch({
        type: "settings",
        notes: input("notes").checked,
        tags: input("tags").checked
      }), "saving", "saved", "save-failed");
    }
    bind("windowed", () => app.dispatch({ type: "layout", windowed: input("windowed").checked }), "saving", "layout-saved", "save-failed");
    bind("reset", () => app.dispatch({ type: "settings", notes: false, tags: false }), "saving", "reset-done", "save-failed");
    const refreshArchive = app.archive ? mountArchive(w, app.archive, signal) : void 0;
    bind("backup", async () => {
      await app.backup();
      await refreshArchive?.();
    }, "backing", "backed", "backup-failed");
    bind("restore", () => app.restore(), "recovering", "recovered", "restore-failed");
    bind("retry", () => app.refresh(), "retrying", "refreshed", "sync-error");
    for (const mode of ["main", "companion"]) {
      input(mode).addEventListener("click", () => {
        try {
          app.openWindow(mode);
        } catch {
          report("window-failed", "error");
        }
      }, { signal });
    }
    updateDependencies();
  }
  window.TaskFlowSettings = init;
})();

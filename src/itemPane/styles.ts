/**
 * Zotero TaskFlow - ItemPane Stylesheet
 * Harmonized with Zotero 10-12 native ItemPane tokens and the Zotero Flow suite.
 */

export const ITEM_PANE_CSS = `
  item-pane-custom-section[data-pane*="todolist-item-pane"],
  item-pane-custom-section[data-pane*="todolist-item-pane"] > collapsible-section,
  item-pane-custom-section[data-pane*="todolist-item-pane"] [data-type="body"] {
    min-width: 0; max-width: 100%; box-sizing: border-box; contain: inline-size;
  }

  /* Must target only TaskFlow's sidenav icon button so sibling pane buttons keep labels/styles intact. */
  item-pane-sidenav .btn[data-pane*="todolist-item-pane"] {
    width: 28px !important; height: 28px !important; min-width: 28px !important; padding: 4px !important;
    overflow: hidden !important; font-size: 0 !important; line-height: 0 !important; color: transparent !important; white-space: nowrap !important;
  }

  .td-pane-wrap {
    --td-bg: var(--material-background, light-dark(#ffffff, #25262a));
    --td-surface: var(--material-mix-quinary, var(--fill-quinary, color-mix(in srgb, currentColor 3%, transparent)));
    --td-hover: var(--fill-quinary, color-mix(in srgb, currentColor 6.5%, transparent));
    --td-line: var(--material-panedivider, var(--material-border, color-mix(in srgb, currentColor 12%, transparent)));
    --td-text: var(--fill-primary, CanvasText);
    --td-muted: var(--fill-secondary, GrayText);
    --td-blue: var(--accent-blue, var(--color-accent, light-dark(#245ac7, #6ea8fe)));
    --td-blue-soft: var(--accent-blue10, color-mix(in srgb, var(--td-blue) 11%, transparent));
    --td-blue-border: var(--accent-blue30, color-mix(in srgb, var(--td-blue) 30%, transparent));
    --td-green: light-dark(#16804a, #5cd48b);
    --td-green-soft: color-mix(in srgb, var(--td-green) 11%, transparent);
    --td-green-border: color-mix(in srgb, var(--td-green) 28%, transparent);
    --td-red: var(--color-red, light-dark(#c43b3b, #f87171));
    --td-red-soft: color-mix(in srgb, var(--td-red) 11%, transparent);
    --td-red-border: color-mix(in srgb, var(--td-red) 28%, transparent);
    display: flex; flex-direction: column; gap: 8px; contain: inline-size;
    width: 100%; min-width: 0; max-width: 100%; box-sizing: border-box; padding: 4px 2px 10px;
    font: 12.5px/1.45 system-ui, -apple-system, "Microsoft YaHei UI", "Segoe UI", sans-serif;
    color: var(--td-text); color-scheme: inherit;
  }
  .td-pane-wrap * { box-sizing: border-box; }
  .td-pane-wrap :is(button, input, select, summary) { font: inherit; color: inherit; min-width: 0; max-width: 100%; }
  .td-pane-wrap button { cursor: pointer; transition: background-color 130ms ease, border-color 130ms ease, color 130ms ease, opacity 130ms ease; }
  .td-pane-wrap button:disabled { opacity: 0.52; cursor: default; }
  .td-pane-wrap :is(button, input, select, summary):focus-visible { outline: 2px solid var(--td-blue); outline-offset: 1px; }

  /* Status & Progress Strip */
  .td-pane-wrap .td-header-card { display: flex; flex-direction: column; gap: 6px; padding: 7px 9px; border: 1px solid var(--td-line); border-radius: 6px; background: var(--td-surface); }
  .td-pane-wrap .td-header-top { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
  .td-pane-wrap .td-status-badge { display: inline-flex; align-items: center; gap: 6px; font-weight: 600; font-size: 12px; color: var(--td-text); min-width: 0; }
  .td-pane-wrap .td-status-badge::before { content: ""; width: 7px; height: 7px; border-radius: 50%; flex: 0 0 auto; background: var(--td-muted); opacity: 0.65; }
  .td-pane-wrap .td-status-active::before { background: var(--td-blue); opacity: 1; box-shadow: 0 0 0 2px var(--td-blue-soft); }
  .td-pane-wrap .td-status-done::before { background: var(--td-green); opacity: 1; box-shadow: 0 0 0 2px var(--td-green-soft); }
  .td-pane-wrap .td-header-metrics { display: inline-flex; align-items: center; gap: 5px; flex: 0 0 auto; }
  .td-pane-wrap .td-study-time-chip { font-size: 11px; font-variant-numeric: tabular-nums; padding: 1px 6px; border-radius: 999px; color: var(--td-blue); background: var(--td-blue-soft); border: 1px solid color-mix(in srgb, var(--td-blue) 20%, transparent); font-weight: 500; }
  .td-pane-wrap .td-progress-pct { font-size: 11.5px; font-weight: 600; font-variant-numeric: tabular-nums; color: var(--td-muted); }
  .td-pane-wrap .td-progress-track { height: 3.5px; border-radius: 999px; overflow: hidden; background: var(--td-line); }
  .td-pane-wrap .td-progress-fill { height: 100%; border-radius: 999px; background: var(--td-blue); transition: width 220ms ease; }

  /* Primary Reading Action & Helper Hint */
  .td-pane-wrap .td-add-reading,
  .td-pane-wrap .td-btn-milestone-primary {
    appearance: none; -moz-appearance: none; width: 100%; min-height: 29px; padding: 5px 10px; border-radius: 5px;
    font-size: 12.5px; font-weight: 550; color: var(--td-blue); background: var(--td-blue-soft); border: 1px solid var(--td-blue-border);
    white-space: normal; overflow-wrap: anywhere;
  }
  .td-pane-wrap .td-add-reading:hover:not(:disabled),
  .td-pane-wrap .td-btn-milestone-primary:hover:not(:disabled) {
    background: color-mix(in srgb, var(--td-blue) 17%, transparent); border-color: color-mix(in srgb, var(--td-blue) 42%, transparent);
  }
  .td-pane-wrap .td-add-reading.is-added,
  .td-pane-wrap .td-add-reading.is-added:disabled { opacity: 0.92; color: var(--td-green); background: var(--td-green-soft); border-color: var(--td-green-border); }
  .td-pane-wrap :is(.td-add-hint, .td-empty-desc) { color: var(--td-muted); font-size: 11.5px; line-height: 1.45; }
  .td-pane-wrap .td-add-hint { margin-top: -4px; padding-inline: 2px; }

  /* Quick Add Bar & Reading Profile */
  .td-pane-wrap .td-quick-label { display: block; margin: 2px 0 -4px; padding-inline: 2px; font-weight: 600; font-size: 11.5px; color: var(--td-muted); }
  .td-pane-wrap .td-quick-box {
    display: flex; align-items: center; gap: 4px; padding: 3px 4px; border: 1px solid var(--td-line); border-radius: 5px;
    background: var(--td-bg); transition: border-color 130ms ease, box-shadow 130ms ease;
  }
  .td-pane-wrap .td-quick-box:focus-within { border-color: var(--td-blue); box-shadow: 0 0 0 2px color-mix(in srgb, var(--td-blue) 18%, transparent); }
  .td-pane-wrap .td-prio-select { flex: 0 0 auto; height: 24px; padding: 0 4px; border: 0; border-inline-end: 1px solid var(--td-line); background: transparent; color: var(--td-muted); font-size: 11.5px; cursor: pointer; }
  .td-pane-wrap .td-quick-input { flex: 1 1 0; width: 0; height: 24px; padding: 0 4px; border: 0; background: transparent; color: var(--td-text); font-size: 12px; }
  .td-pane-wrap .td-quick-input::placeholder { color: var(--td-muted); opacity: 0.85; }
  .td-pane-wrap .td-quick-box button.td-quick-submit,
  .td-pane-wrap button.td-quick-submit {
    appearance: none; -moz-appearance: none; flex: 0 0 auto; width: auto; min-width: 42px; height: 24px; padding: 0 8px;
    border-radius: 4px; font-size: 11.5px; font-weight: 550; white-space: nowrap; display: inline-flex; align-items: center; justify-content: center;
    color: var(--td-blue); background: var(--td-blue-soft); border: 1px solid var(--td-blue-border);
  }
  .td-pane-wrap button.td-quick-submit:hover:not(:disabled) { background: color-mix(in srgb, var(--td-blue) 18%, transparent); border-color: color-mix(in srgb, var(--td-blue) 42%, transparent); }
  .td-pane-wrap .td-reading-profile { display: flex; align-items: center; gap: 8px; color: var(--td-muted); font-size: 11.5px; font-weight: 500; padding-inline: 2px; }
  .td-pane-wrap .td-reading-profile select { flex: 1; height: 26px; padding: 0 7px; border: 1px solid var(--td-line); border-radius: 5px; background: var(--td-bg); color: var(--td-text); font-size: 12px; cursor: pointer; }

  /* Empty State Guide */
  .td-pane-wrap .td-empty-card { display: flex; flex-direction: column; align-items: flex-start; gap: 8px; padding: 10px 11px; border: 1px dashed var(--td-line); border-radius: 6px; background: var(--td-surface); }

  /* Task Cards */
  .td-pane-wrap .td-task-list,
  .td-pane-wrap .td-fallback-task-list { display: flex; flex-direction: column; gap: 5px; min-width: 0; }
  .td-pane-wrap .td-task-card {
    display: flex; flex-direction: column; gap: 5px; min-width: 0; padding: 8px 9px;
    border: 1px solid var(--td-line); border-radius: 6px; background: var(--td-bg);
    transition: border-color 130ms ease, background-color 130ms ease;
  }
  .td-pane-wrap .td-task-card.is-prio-high:not(.is-completed) { border-inline-start: 2.5px solid var(--td-red); padding-inline-start: 7.5px; }
  .td-pane-wrap .td-task-card.is-completed { background: var(--td-surface); opacity: 0.78; }
  .td-pane-wrap .td-task-card:hover { border-color: color-mix(in srgb, currentColor 22%, transparent); }
  .td-pane-wrap .td-task-row { display: flex; align-items: flex-start; gap: 6px; min-width: 0; }
  .td-pane-wrap .td-prio-dot { width: 6px; height: 6px; margin-top: 6px; border-radius: 50%; flex-shrink: 0; background: var(--td-blue); opacity: 0.65; }
  .td-pane-wrap .td-prio-high { background: var(--td-red); opacity: 1; }
  .td-pane-wrap .td-prio-low { background: var(--td-muted); opacity: 0.45; }
  .td-pane-wrap .td-checkbox { flex: 0 0 auto; width: 14px; height: 14px; margin: 2px 0 0; accent-color: var(--td-blue); cursor: pointer; }
  .td-pane-wrap .td-task-title { flex: 1 1 0; min-width: 0; margin: 0; padding: 0; border: 0; background: transparent; text-align: start; white-space: normal; overflow-wrap: anywhere; line-height: 1.45; font-weight: 500; font-size: 12.5px; color: var(--td-text); }
  .td-pane-wrap .td-task-title:hover { color: var(--td-blue); background: transparent; }
  .td-pane-wrap .is-done { text-decoration: line-through; color: var(--td-muted); font-weight: 400; }
  .td-pane-wrap .td-task-delete { appearance: none; flex: 0 0 auto; display: inline-flex; align-items: center; justify-content: center; height: 20px; margin: 0; padding: 0 6px; border: 1px solid transparent; border-radius: 4px; color: var(--td-muted); background: transparent; font-size: 11px; opacity: 0.72; }
  .td-pane-wrap .td-task-card:hover .td-task-delete,
  .td-pane-wrap .td-task-delete:focus-visible { opacity: 1; }
  .td-pane-wrap .td-task-delete:hover:not(:disabled) { opacity: 1; color: var(--td-red); border-color: var(--td-red-border); background: var(--td-red-soft); }

  /* Task Controls Row */
  .td-pane-wrap .td-task-controls { display: flex; flex-wrap: wrap; align-items: center; gap: 3px 5px; padding-inline-start: 20px; color: var(--td-muted); font-size: 11px; }
  .td-pane-wrap :is(.td-task-controls button, .td-reschedule summary, .td-subtask-toggle) { appearance: none; min-height: 21px; padding: 1px 6px; border: 1px solid transparent; border-radius: 4px; background: transparent; font: inherit; color: var(--td-muted); cursor: pointer; list-style: none; }
  .td-pane-wrap :is(.td-task-edit, .td-task-pdf, .td-task-locate, .td-task-timer, .td-subtask-toggle):hover:not(:disabled),
  .td-pane-wrap .td-reschedule summary:hover { color: var(--td-text); background: var(--td-hover); border-color: var(--td-line); }
  .td-pane-wrap .td-badge-date { padding: 1px 5px; border-radius: 4px; background: var(--td-surface); font-variant-numeric: tabular-nums; line-height: 1.4; }
  .td-pane-wrap .td-badge-date.is-overdue { color: var(--td-red); background: var(--td-red-soft); font-weight: 550; }
  .td-pane-wrap .td-task-timer.is-running { color: var(--td-green); background: var(--td-green-soft); border-color: var(--td-green-border); font-weight: 600; }
  .td-pane-wrap .td-reschedule[open] { flex-basis: 100%; display: flex; flex-wrap: wrap; align-items: center; gap: 4px; margin-top: 2px; padding: 4px; border-radius: 5px; background: var(--td-surface); border: 1px solid var(--td-line); }
  .td-pane-wrap .td-reschedule-option { border: 1px solid var(--td-line) !important; background: var(--td-bg) !important; color: var(--td-text) !important; }
  .td-pane-wrap .td-reschedule-option:hover:not(:disabled) { border-color: var(--td-blue-border) !important; background: var(--td-blue-soft) !important; color: var(--td-blue) !important; }

  /* Subtask Tree */
  .td-pane-wrap .td-subtask-list { display: flex; flex-direction: column; gap: 4px; margin: 2px 0 0 20px; padding-inline-start: 9px; border-inline-start: 1.5px solid var(--td-line); }
  .td-pane-wrap .td-subtask-item { display: flex; align-items: flex-start; gap: 6px; font-size: 11.5px; line-height: 1.4; }
  .td-pane-wrap .td-subtask-item .td-checkbox { width: 13px; height: 13px; margin-top: 1.5px; }
  .td-pane-wrap .td-subtask-title { flex: 1; min-width: 0; overflow-wrap: anywhere; }
  .td-pane-wrap .td-subtask-quick-input { width: 100%; height: 24px; margin-top: 2px; padding: 2px 6px; border: 1px dashed var(--td-line); border-radius: 4px; background: transparent; font-size: 11.5px; color: var(--td-text); }
  .td-pane-wrap .td-subtask-quick-input:focus { border-style: solid; border-color: var(--td-blue); background: var(--td-bg); outline: none; }

  /* Footer Action Toolbar Grid */
  .td-pane-wrap .td-action-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 5px; padding-top: 8px; border-top: 1px solid var(--td-line); }
  .td-pane-wrap .td-action-btn { appearance: none; -moz-appearance: none; min-height: 27px; padding: 4px 8px; border: 1px solid var(--td-line); border-radius: 5px; background: var(--td-surface); color: var(--td-text); text-align: center; font-size: 12px; font-weight: 500; white-space: normal; overflow-wrap: anywhere; }
  .td-pane-wrap .td-action-btn:hover:not(:disabled) { background: var(--td-hover); border-color: color-mix(in srgb, currentColor 24%, transparent); }
  .td-pane-wrap .td-action-btn-milestones-row { grid-column: 1 / -1; width: 100%; color: var(--td-blue); background: var(--td-blue-soft); border-color: var(--td-blue-border); font-weight: 550; }
  .td-pane-wrap .td-action-btn-milestones-row:hover:not(:disabled) { background: color-mix(in srgb, var(--td-blue) 17%, transparent); border-color: color-mix(in srgb, var(--td-blue) 42%, transparent); }
`;

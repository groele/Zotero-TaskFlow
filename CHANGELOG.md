# Changelog

## 0.0.13 - 2026-12-28

- Index project names once per progress-note batch. Tag-only runs skip this work.
- Reject mismatched paper and note identities before writeback and verify the parent again after an asynchronous note save.

## 0.0.12 - 2026-12-27

- Bind focus controls to the interval shown in the workbench, companion and item pane. Stale commands cannot stop a restarted timer or discard a newer free-focus subtotal.
- Keep timer actions valid across unrelated edits and skip redundant end requests.

## 0.0.11 - 2026-12-27

- Save companion checklist steps independently so rapid changes keep every selection. Stop a queued change if the checklist has been replaced or the task completed.
- Recheck task and project edits when the write reaches the SQLite queue. Keep conflicting drafts open, and allow unrelated timer or collection updates to finish.
- Recheck stage and plan date on board and calendar drops. The item pane reports conflicts even after another window has refreshed the task.

## 0.0.10 - 2026-12-26

- Store snapshots directly in dated folders and support restoring legacy backups.

## 0.0.9 - 2026-12-26

- Group sync, workspace and storage settings in keyboard-accessible tabs and show backup controls first in Storage.

## 0.0.8 - 2026-12-26

- Reconnect tasks after verified same-library merges while preserving focus and results. Keep ambiguous links untouched. Validate snapshot times and sort same-second records accurately.

## 0.0.6 - 2026-12-26

- 统一备份位置、自动备份和恢复操作。校验通过后方可恢复，保留已有工作目录。

## 0.0.5 - 2026-12-26

- Add independent, verified profile backups, automatic retention and guarded restore at startup. Keep original workspace files and the local recovery path intact.

## 0.0.4 - 2026-12-25

- Make running timers prominent with a large, high-contrast clock and a distinct paused state.
- Keep the local SQLite workspace and versioned JSON backups. Document the storage format and validate record fields against the published JSON Schema.
- Save a small local focus checkpoint every 15 seconds while timing. Recover only the interval confirmed for this database and session.

## 0.0.3 - 2026-12-25

- Start free focus from Today or the companion without creating a task. Pause, resume or end a session and review the recorded time.

## 0.0.2 - 2026-12-25

- Move the blue check mark to the leading toolbar group and size the artwork for small controls.
- Create independent to-dos in the item pane, Today or All tasks. Schedule, filter and focus on them without entering reading stages.
- Switch between a native tab and a separate workspace window. Remember the choice and keep the companion independent.
- Restore the reading section label even when localization loads late. Show the task title even when it matches the paper title.

## 0.0.1 - 2026-12-25

The research workspace starts a new numbering series. Install manually if you already have a higher version. TaskFlow preserves legacy files and starts a separate SQLite workspace without importing 17.x data or preferences.

- Screen papers from linked Zotero collections, then plan independent reading tasks for each project.
- Schedule multiple tasks without changing deadlines. Use the board, calendar, priorities and 7-day or 30-day review.
- Share a single focus timer across the main window, companion and item pane. Connect native notes and annotations with the current task.
- Keep note and tag writes off by default. Back up the workspace from TaskFlow settings.

## Earlier release series

## 17.1.1 - 2026-12-04

### Sidebar UI & Visual Harmony Polish
- **Zotero Native ItemPane Sidebar (`src/itemPane/styles.ts`, `domView.ts`, `quickAdd.ts`, `scheduler.ts`)**: Harmonized with Zotero 10–12 native `--material-background`, `--material-panedivider`, `--fill-primary/secondary`, and `--accent-blue` tokens; compact typography (`12.5px`), clean priority left-accent bar on high-priority items, subtle green-tinted added badge state, refined reschedule pill tray, and cohesive action toolbar grid.
- **Workspace Left Navigation Sidebar & Companion Sidepanel (`chrome/content/css/redesign.css`, `chrome/content/index.html`)**: Unified `60px` collapsed rail and `220px` expanded drawer proportions matching Zotero's collection tree & Zotero TabFlow's vertical sidebar, added `3px` left active indicator bars, revealed section headers when expanded, aligned tabular count pills & horizontal expanded footer toolbar, and aligned `body > .filter-tabs` styling in `sidepanel.html`.

## 17.1.0 - 2026-12-04

### Architecture, Performance, UX & Deep Zotero Integration
- **Deep Zotero Context & Services (`src/modules/literature/zoteroContext.ts`)**: Added real-time Zotero library/reader context tracking (`TASKFLOW_ACTIVE_CONTEXT`), hierarchical Zotero collection paths, native QuickCopy/BibTeX/Markdown citation formatting, batch child note synchronization, and Zotero collection context-menu plan generation.
- **Enhanced ItemPane (`src/itemPane/`)**: Added inline study timer toggle (`⏱ 计时` / `⏸ 计时中`), header cumulative study-time pill, immediate sync feedback, and inline subtask quick-add directly inside Zotero's right-hand item pane.
- **Workbench UI, Performance & Power Workflows (`chrome/content/`)**:
  - Added incremental keyed DOM card reuse, fast field-level storage diffing, and automatic folding for completed task lists (> 30 items).
  - Added `QuickParser` natural-language quick entry (`!高`, `@明天`, `#标签`, `~研读`) with live parse preview chips.
  - Added `Ctrl+K` Command Palette (`CommandPalette`), one-click Markdown Weekly Research Report generator, live header focus timer pill, live Zotero context bar, academic quick-filter chips, Zotero collection filter/plan bar, Literature-Grouped view (`G`), Eisenhower 4-Quadrant Matrix view (`5`) with drag-and-drop, keyboard navigation (`J`/`K`/`X`/`O`/`L`), and enhanced batch bar (reschedule, priority, batch note sync).
  - Upgraded Calendar (today jump, per-day `+` quick-add) and Analytics Dashboard (SVG completion ring, normalized trend bars, study hours & academic distribution).

## 17.0.2 - 2026-11-29

### UI & Localization Polish
- Added the missing CJK/Latin spacing in Simplified Chinese UI labels (`Zotero TaskFlow 待办事项`) across `locale/zh-CN/taskflow.ftl`, `src/modules/window.ts`, and `src/preferences/model.ts` so the Item Pane section heading matches native Zotero Flow naming conventions.

## 17.0.1 - 2026-11-29

### Bug Fixes & Native UI Polish
- Restored `Zotero.PreferencePanes.register` / `unregister` lifecycle in host runtime (`src/modules/windowMenus.ts`, `src/index.ts`) so **Zotero TaskFlow** appears reliably in Zotero Settings and cleans up cleanly on disable/shutdown.
- Fixed `chrome/content/preferences.xhtml` Fluent localization namespace (`<linkset><html:link rel="localization" href="taskflow.ftl"/></linkset>`), added `insertFTLIfNeeded('taskflow.ftl')` fallback in `src/preferences.ts`, restored `#todolist-tag-color-palette` ID for custom tag color selection, and corrected `<html:strong>` namespace.
- Aligned settings pane with the 40px subordinate alignment grid (`is-subordinate` class in `src/preferences/uiBinding.ts`), removed scattered inline styles, and added missing styles for color dots, custom tag badges, warning buttons, and disabled rows.
- Refined ItemPane (`src/itemPane/domView.ts`), workbench, Kanban, and sidebar visuals (`variables.css`, `redesign.css`) to match Zotero 10 native Light & Dark desktop aesthetics.
- Added architecture guard checks for `PreferencePanes` lifecycle, `preferences.xhtml` localization/palette IDs, and FTL version synchronicity, plus end-to-end regression tests.

## 17.0.0 - 2026-11-13

### Engineering, Type Safety & Lifecycle Reliability
- Enabled strict TypeScript compiler checks (`strict`, `noImplicitAny`, `strictNullChecks`, `isolatedModules`, `verbatimModuleSyntax`, `ES2023`, `bundler`) across all modules in `src/` with zero exemptions (`@ts-ignore` / `@ts-nocheck`).
- Replaced ad-hoc listener and timer tracking with declarative `AbortController` (`src/lifecycle.ts`) across host windows, toolbar/menus/message bridge, ItemPane sections & item renders, Preferences controller, and `ZoteroBridge`.
- Fixed concurrent `updateTaskState` atomic updates inside `_saveQueue`, cross-realm `Error` message extraction, strict calendar date parsing in `TaskRules.reminderIsDue`, `overwrite` import mode normalization, `Preferences` auto-init fallback flag ordering, and `literature/` edge cases (deleted attachments, empty selections, trashed item status sync).
- Extracted `src/types/host.ts`, `src/itemPane/fallbackView.ts`, and `src/preferences/tagsBinding.ts` so every `src/**/*.ts` module remains <= 360 lines.

## 16.0.2 - 2026-11-12

### Bug Fixes & Reliability
- Unified Kanban column status resolution (`getKanbanStatus`) and move persistence (`moveTaskToKanbanColumn`) via explicit `statusExplicit` tracking so dragging overdue tasks to `todo`/`in-progress` or non-overdue tasks to `overdue` stays consistent while preserving `dueDate`.
- Wired ItemPane drop handling (`setupPaneDragAndDrop`) to accept Zotero library item drags (`zotero/item` / `text/x-zotero-item`) via `host.addDroppedLiteratureTasks` and added card drag-and-drop order persistence (`makeTaskCardDraggable`).
- Settled running `activeTimers` into `timeEntries` on workspace `unload` (`TimeTracking.settleAllTimers`) and `TaskFlowHost.shutdown` (`settleActiveTimers`) via `TaskRules.applyTimerAction({ type: 'stop_all' })` to prevent offline wall-clock accumulation.
- Surfaced `zoteroLinkStatus` (`missing`/`trashed`) warning badges inside Kanban cards (`createKanbanTask`), matching list cards.
- Queued cross-window updates (`_pendingRefresh` / `_pendingSnapshot` / `_pendingExternalRefresh`) received while `TaskManager._mutating` is active and applied them cleanly once the mutation finishes.
- Exposed `enableSound` preference control in Reminders group, added parent-child `updateDependencies()` sync across init/change/Prefs observer/reset in `src/preferences/dependencies.ts`, and attached symmetric Fluent `data-l10n-id` attributes on dynamic `<option>` elements, status messages, and ItemPane action buttons.
- Fixed local calendar date parsing in `DataManager.getStatistics` (`avgDaysEarly`) and `TaskFlowStorage.exportData` export filenames.

## 16.0.1 - 2026-11-10

### User Experience & Spatial Optimization
- Optimized task editing modal: expanded modal dimensions from 660px to 720px width and up to 780px height with modern 12px border radius.
- Enhanced task title input height to 38px with focus glow ring and 13.5px typography.
- Enhanced task description multi-line textarea with rows="3", min-height 84px, line-height 1.55, dynamic vertical resizing and auto-expansion.
- Polished academic scene chips, priority controls, category selectors, and primary action buttons.

### Modular Architecture & Zero-Debt Governance
- Decomposed oversized frontend scripts into high-cohesion, maintainable submodules strictly within the $\le 360$-line ceiling:
  - `modal.js` decomposed into `modalSubtasks.js`, `modalLiterature.js`, `modalForm.js`, and `modal.js`.
  - `taskManager.js` decomposed into `taskQueries.js`, `taskBatch.js`, `taskOperations.js`, and `taskManager.js`.
  - `ui.js` decomposed into `uiState.js`, `uiActions.js`, `uiViews.js`, `uiDelegation.js`, `uiInlineEdit.js`, `uiEvents.js`, and `ui.js`.
  - Streamlined `zoteroBridge.js` down to 303 lines while preserving 100% self-containment for test sandboxes.
- Eliminated dangling CSS rule in `redesign.css` and added cross-sandbox global window object bindings for all submodules.
- Verified 100% pass across all 15 architecture guard tests and 158 test suite specifications.

## 16.0.0 - 2026-11-06

### Architecture Refactoring & Debt Clearance
- Fully decomposed monolithic modules into domain-focused submodules:
  - `src/itemPane.ts` (848 lines) -> modular `src/itemPane/` components (DOM view, context menu, drag & drop, task scheduler, quick add, and profile section).
  - `src/modules/windowToolbar.ts` (597 lines) -> `src/modules/toolbar/` (button group, shortcuts, and message bridge).
  - `src/preferences.ts` (524 lines) -> `src/preferences/` (configuration model and UI binding).
  - `src/modules/literature.ts` (462 lines) -> `src/modules/literature/` (literature task mapping, reading plan templates, and child note sync).
- All 30 TypeScript source files in `src/` strictly adhere to the $le 360$-line ceiling (maximum is 302 lines).
- Established `scripts/architecture-baseline.json` (`debtCleared: true`, 0 oversized modules) and `scripts/architecture-guard.mjs` (14 automated architecture guard tests).
- Completely eliminated legacy version compatibility baggage: removed historical `[Todolist]` note and tag checks in child note sync, using pure `[TaskFlow]` and `TaskFlow` tags.
- Upgraded `bootstrap.js` to modern XPCOM shorthands (`Cc`/`Ci`).
- End-to-end automated verification with 158 tests passing and 14 architecture guard tests.

## 15.0.0 - 2026-11-05

### Major Architectural Milestone
- Completed end-to-end data processing pipeline audit: hardened persistence, IPC messaging, literature note sync, and export workflows.
- Closed timer escape in `shutdown()` by explicitly clearing `_paneUndoTimer` and resetting deletion buffers.
- Guarded `printTasks` window against browser popup blocker failures.
- Granular domain module decoupling under `src/modules/` with strictly bounded file lengths (100~300 lines per module).
- Migrated codebase to modern modular TypeScript (`src/`) and esbuild compilation pipeline.
- Standardized package commands (`npm run tsc`, `npm run build:source`, `npm run build`, `npm test`) aligned with Zotero Flow engineering standards.
- Production host build outputs pure Firefox 140+ / Gecko 153+ IIFE bundle `chrome/content/scripts/index.js`.
- Fully decoupled domain rules (`taskRules.ts`), workflow rules (`literatureWorkflow.ts`), and item pane controls (`itemPane.ts`).
- End-to-end automated verification with 158 tests passing and automated SHA-512 package checksum generation.


## 14.4.0 - 2026-11-05

### Added
- Modern TypeScript + esbuild compilation pipeline: modularized host architecture into src/ (config.ts, 	askRules.ts, literatureWorkflow.ts, itemPane.ts, index.ts).
- Standardized package scripts: unified cross-platform workflow with 
pm run tsc, 
pm run build:source, 
pm run build, and 
pm test.
- Automated packaging and hash closure: scripts/build.mjs orchestrates TypeScript compilation, esbuild bundle generation (Firefox 140+ / Gecko 153+ target), XPI packaging, and SHA-512 verification.

### Changed
- Refactored legacy monolithic script loading into single modern IIFE host runtime bundle.
- Streamlined clean build lifecycle and added comprehensive test coverage with 158 tests passing.


## 14.3.0 - 2026-11-04

### Changed
- Lifecycle shutdown closes all standalone companion windows (`Todolist_SubWindow`, `Todolist_Window`) and cleans up recursive delivery retry timers.
- Align preferences UI controls with Workspace 4.2 Grid standards: unify action group classes, support release-info CSS classes, and indent Card 4 controls by 24px (40px golden line).
- Guard read-only literature items in sidebar: disable "同步子笔记" button for non-editable items, prevent false-positive sync success notices, and support direct item ID lookups.
- Deduplicate data change notifications: avoid 3x duplicate `postMessage` delivery when direct data listeners are registered.
- Protect CSV exports against spreadsheet formula injection (`=`, `+`, `@`, `-` prefix escaping) in host export handler.
- Upgrade update feed and package checksums to SHA-512 (`sha512:`), prune redundant historical feed entries, and expand sub-repository AGENTS.md documentation.

## 12.8.3 - 2026-10-30

- Ensure "打开 PDF" consistently aligns side-by-side to the right of "同步子笔记" across both empty and populated states.
- Re-position additional milestone creation to its own full-width bottom row when tasks are present.
## 12.8.2 - 2026-10-30

- Soften quick-add submit button and container colors to align with sidebar's functional pastel palette.
## 12.8.1 - 2026-10-30

- Fix layout overflow for the quick-add submit button in narrow item panes with nowrap and flex alignment.
- Place the "打开 PDF" button alongside "同步子笔记" in the two-column action grid instead of spanning full width.

## 12.8.0 - 2026-10-30

- Harden the item-linked literature card: escape year and page values before inserting them into HTML.
- Rename the Zotero item-pane section, its side-nav entry, tooltips and the TaskFlow tab title from "学术待办"/"Academic Tasks" to "Zotero TaskFlow待办事项"/"Zotero TaskFlow Tasks".
- Make the item-pane quick-create row prominent: visible "快速新建待办" label, accent-bordered larger field, clearer placeholder and a solid "添加" submit button (class names and accessible labels unchanged).
- Declutter the item-pane empty state: remove the duplicate "暂无研读任务" title and the duplicate bottom "精读清单" button, and correct the hint to name the real "添加到论文研读" button.
- Label the new-task priority choices as "高优先/中优先/低优先" and give the selector a tooltip.
- Add a repository-level AGENTS.md documenting build, test, versioning and release constraints.

## 12.7.3 - 2026-10-30

- Let long item-pane task titles grow to their full height instead of overflowing Zotero native button sizing into controls and reading steps.
- Move the Zotero locate action below the title and make the generate-reading-checklist button fill its own row with a larger click target.

## 12.7.2 - 2026-10-30

- Fix standalone TaskFlow windows failing to recover the Zotero host instance, which prevented initialization and made the window-mode button appear inert.
- Route standalone-window host commands directly through Zotero APIs; retain message transport for embedded tabs and frames.

## 12.7.1 - 2026-10-30

### Changed
- Add a clearly labeled remove-task control beside task titles in the main list and Zotero item pane. It removes only the TaskFlow task, keeps the linked Zotero item, and retains the existing undo behavior.
- Count only non-overdue to-do and in-progress tasks in the toolbar badge. Completed and overdue tasks are excluded; localized tooltip and accessible text report overdue tasks separately.

## 12.7.0 - 2026-10-30

### Added
- Show a non-interactive toolbar badge for unfinished parent tasks: hidden at zero and capped at 99+. Localized tooltips expose full unfinished/overdue counts; data changes refresh all main windows without polling.
- Preserve the existing colored icons and geometry. Toolbar badge styles and pending startup refreshes clean up with their window.

## 12.6.9 - 2026-10-29

### Changed
- Distinguish workspace actions in soft blue, reading/PDF actions in soft green and note/scheduling actions in soft amber, with matching hover states and dark color-scheme variants.
- Simplify item-pane styling into one scoped stylesheet: quiet task rows, fine separators, wrapped titles, restrained priority accents and lightweight secondary actions. Remove decorative emoji and duplicate card treatments while preserving existing controls and behavior.

## 12.6.8 - 2026-10-29

### Fixed
- Preserve item-pane drafts, temporary priority choices and subtask expansion across data refreshes; reset transient state on item changes and prevent repeated submission during a save.
- Improve host-themed item pane controls, inherited typography, keyboard focus, reduced motion, progress semantics and subtask accessibility.
- Apply the native default priority to workspace forms and quick creation; preserve explicit selections.
- Honor the configured default priority when generating collection reading plans and creating tasks from PDF selections or annotations.

## 12.6.7 - 2026-10-28

### Fixed
- Remove duplicate window-mode quick-open buttons and unsupported controls from preferences; reorganize active settings by task defaults, reminders, literature integration, and data maintenance.

### Verification
- 142 Node.js tests and 5 build-policy tests passed; XPI package, identity, version, and update-feed SHA-256 verified.

## 12.6.6 - 2026-10-28

### Added
- Add an opt-in PDF text-selection and annotation quick action for creating reading tasks; it is off by default.
- Split reader controls into their own preferences subsection; group routine output separately from destructive/reset actions, and make tag-color controls keyboard accessible.

### Verification
- 141 Node.js tests and 5 Python build-policy tests passed; settings XHTML parsed and candidate/production XPI checksums matched.

## 12.6.3 - 2026-10-25

### Fixed
- Revalidate reminder ownership, live task state and daily-summary settings immediately before delivery; use current task titles.

### Verification
- 137 automated tests and isolated Zotero 10.0.6 initial/restart controlled acceptance. No main-profile installation or full visual regression.

## 12.6.1 - 2026-10-22

### Fixed
- Unify the Flow blue accent, remove the sidebar filter surface mismatch, and improve dark-theme filled-control contrast.
- Keep narrow-drawer labels and actions readable without compact desktop style interference.

### Verification
- 128 automated tests and focused isolated Zotero 10.0.6 palette/layout acceptance. Existing data and preferences remain compatible.

## 12.6.0 - 2026-10-22

### Added
- Connect the existing locate-on-click, library drag-and-drop, PDF page navigation, and compact companion settings to their runtime behavior.

### Fixed
- Create reading tasks from the actual dragged Zotero items instead of the current library selection. Handle multiple items, parent attachments, library identity, duplicate tasks, and failed writes.
- Avoid loading duplicate Fluent messages while retaining legacy localization aliases.

### Compatibility
- Existing task data and preference keys remain compatible. This release does not expand the declared Zotero version range.

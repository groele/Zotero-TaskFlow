# Zotero TaskFlow 0.0.13

After a native merge, refresh TaskFlow to reconnect tasks. Only a unique same-library replacement with matching notes and annotations qualifies. The original task, project progress and focus history are preserved. Conflicts stay untouched for review. No DOI or title matching is used.

[Download Zotero TaskFlow 0.0.13](https://github.com/groele/Zotero-TaskFlow/releases/download/v0.0.13/zotero-taskflow-0.0.13.xpi)

Progress notes share a project index within each batch. TaskFlow checks library, item and note identities before writing and reports stale links. [Release notes](docs/releases/v0.0.13.md)

The toolbar and Ctrl+Alt+T open or select the workspace. It starts in a Zotero tab by default. Use Open in window or Move to tab at the top right to switch while keeping the current view, search and focus timer. TaskFlow remembers the last choice. To set the next launch mode, open Workspace and companion in the TaskFlow preferences. The companion stays independent.

**Version numbering restarts at 0.0.1.** If your installed version has a higher number, back up your data and install this XPI manually through the Zotero plugin manager.

Open My Day from the toolbar or press Ctrl+Alt+T. Link a project to collections, choose papers from the inbox and plan reading independently of deadlines. Start focus in any view. Starting another task pauses the previous one.

This edition starts with an empty workspace. It does not import tasks, preferences or timers from 17.x or earlier. Existing files are untouched. The new database and backups live in taskflow-research inside the Zotero data directory. Optional child notes and tag writes are off by default.

Use Node 22.14+ and Python 3.10+. Run `npm ci` and `npm test`. The deterministic installer is written to dist/. The local feed is updated during packaging.

[Local storage specification (Chinese)](docs/local-storage.md) · [JSON Schema](docs/storage.schema.json)

### Free focus

Select Start focus on Today or in the companion to run a stopwatch without a task. Pause and resume as needed. End resets the stopwatch and retains the time in daily and review totals. Starting a task pauses free focus.

### Quick to-dos

Use the blue check mark in the left group of toolbar actions to open the workspace. Choose New to-do in the item pane, Today or All tasks. Press Enter to save for today or choose another date. To-dos are independent of papers and projects. Find them under All tasks → To-dos. They stay off the reading board.

### Batch planning

Select papers in the inbox and set a date on admission. Each project is saved separately. In All tasks or a project, use Schedule tasks to change or clear plan dates in one transaction. Deadlines and ongoing focus sessions stay intact. Drag a card to change stage on the board or reschedule it on the calendar.

### Editing across windows

The companion saves each reading step separately, so you can check several in quick succession. If someone changes the template or completes the task in another window, review the current checklist before trying again.

When edits conflict, the task or project dialog stays open with your unsaved draft. Copy the text you want to keep before closing the dialog, then reopen the record to review the latest changes. Closing the dialog discards the draft.

If a task changes stage or plan date while you are dragging it, TaskFlow keeps the first saved change. Check the updated card and drag it again if needed.

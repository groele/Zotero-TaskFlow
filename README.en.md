# Zotero TaskFlow 0.0.1

[Download Zotero TaskFlow 0.0.1](https://github.com/groele/Zotero-TaskFlow/releases/download/v0.0.1/zotero-taskflow-0.0.1.xpi) · [Release notes](docs/releases/v0.0.1.md)

**Version numbering restarts at 0.0.1.** If your installed version has a higher number, back up your data and install this XPI manually through the Zotero plugin manager.

Open My Day from the toolbar or press Ctrl+Alt+T. Link a project to collections, choose papers from the inbox and plan reading independently of deadlines. Start focus in any view. Starting another task pauses the previous one.

This edition starts with an empty workspace. It does not import tasks, preferences or timers from 17.x or earlier. Existing files are untouched. The new database and backups live in taskflow-research inside the Zotero data directory. Optional child notes and tag writes are off by default.

Use Node 22.14+ and Python 3.10+. Run `npm ci` and `npm test`. The deterministic installer is written to dist/. The local feed is updated during packaging.

### Batch planning

Select papers in the inbox and set a date on admission. Each project is saved separately. In All tasks or a project, use Schedule tasks to change or clear plan dates in one transaction. Deadlines and ongoing focus sessions stay intact. Drag a card to change stage on the board or reschedule it on the calendar.

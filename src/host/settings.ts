import { bindSettingsTabs } from './settings-tabs.js';
import { mountArchive } from './archive-controls'
import type { ArchiveService } from './archives'
import type { State, WorkbenchAPI } from '../research/contract'

type SettingsApp = WorkbenchAPI & {
  archive?: ArchiveService
  version: string
  ready: Promise<void>
  unavailable(): boolean
  backup(): Promise<void>
  restore(): Promise<void>
}
interface SettingsWindow extends Window {
  Zotero: { TaskFlow: SettingsApp }
  TaskFlowSettings: (w: SettingsWindow) => Promise<void>
  AbortController: typeof AbortController
}

const instances = new WeakMap<Element, AbortController>()

async function init(w: SettingsWindow) {
  const doc = w.document
  const app = w.Zotero.TaskFlow
  const root = doc.getElementById('taskflow-research-settings')
  if (!root) return
  instances.get(root)?.abort()
  const controller = new w.AbortController()
  const { signal } = controller
  instances.set(root, controller)
  bindSettingsTabs(root, signal)
  const node = (id: string) => doc.getElementById('tf-' + id) as HTMLElement
  const input = (id: string) => node(id) as HTMLInputElement
  const panel = node('data-panel') as HTMLDetailsElement
  const status = node('status')
  const syncState = node('sync-state')
  const dataState = node('data-state')
  const controls = ['notes', 'tags', 'reset', 'backup', 'restore', 'main', 'companion', 'retry', 'windowed']
  const localize = (element: HTMLElement, key: string, tone: string) => {
    element.dataset.tone = tone
    const id = 'taskflow-' + key
    if (element.getAttribute('data-l10n-id') !== id) element.setAttribute('data-l10n-id', id)
    element.hidden = false
  }
  const report = (key: string, tone = 'ok') => localize(status, key, tone)
  node('build').setAttribute('data-l10n-args', JSON.stringify({version:app.version}))
  for (const key of controls) input(key).disabled = true
  status.hidden = true
  node('warning').hidden = true
  syncState.hidden = true
  localize(dataState, 'loading', 'idle')
  // Zotero dispatches unload on pane children before destroying their script sandbox.
  root.addEventListener('unload', () => {
    controller.abort()
    instances.delete(root)
    if (w.TaskFlowSettings === init) Reflect.deleteProperty(w, 'TaskFlowSettings')
  }, { signal, once: true })

  let busy = false
  let failed = false
  let settings: State['settings'] = { notes: false, tags: false }
  let subscribed = false

  function updateDependencies() {
    if (signal.aborted) return
    const { notes, tags } = settings
    for (const key of controls) {
      input(key).disabled = busy || (key === 'restore' ? !failed : failed)
    }
    input('reset').disabled = busy || failed || (!notes && !tags)
    input('notes').checked = notes
    input('tags').checked = tags
    input('windowed').checked = !!settings.windowed
    syncState.hidden = failed
    if (!failed) {
      const badge = notes && tags ? 'sync-both' : notes ? 'sync-notes' : tags ? 'sync-tags' : 'sync-off'
      localize(syncState, badge, notes || tags ? 'ok' : 'idle')
    }
    localize(dataState, failed ? 'data-failed' : 'data-ready', failed ? 'error' : 'ok')
  }

  function watch() {
    if (subscribed || signal.aborted) return
    settings = app.snapshot().settings
    const unsubscribe = app.subscribe(next => {
      if (signal.aborted) return
      if (settings.notes === next.settings.notes && settings.tags === next.settings.tags && settings.windowed === next.settings.windowed) return
      settings = next.settings
      updateDependencies()
    })
    signal.addEventListener('abort', unsubscribe, { once: true })
    subscribed = true
  }

  function bind(key: string, action: () => Promise<void>, pending: string, success: string, error: string) {
    const event = key === 'notes' || key === 'tags' || key === 'windowed' ? 'change' : 'click'
    input(key).addEventListener(event, async () => {
      if (busy || input(key).disabled) return
      busy = true
      report(pending, 'pending')
      try {
        // Capture the edited checkbox value before restoring the last committed snapshot.
        const saving = action()
        for (const id of controls) input(id).disabled = true
        await saving
        if (signal.aborted) return
        if (key === 'restore') {
          watch()
          failed = false
        }
        if (key === 'retry') node('warning').hidden = true
        report(success)
      } catch {
        if (signal.aborted) return
        report(error, 'error')
      } finally {
        busy = false
        if (!signal.aborted) updateDependencies()
      }
    }, { signal })
  }

  try {
    await app.ready
    if (signal.aborted) return
    const unwatch = app.onLibraryError?.(message => {
      if (!signal.aborted) node('warning').hidden = !message
    })
    if (unwatch) signal.addEventListener('abort', unwatch, { once: true })
    failed = app.unavailable()
    if (!failed) watch()
    else {
      doc.getElementById('taskflow-settings-tab-2')?.click()
      panel.open = true
      report('unavailable', 'error')
    }
  } catch {
    if (!signal.aborted) {
      localize(dataState, 'data-failed', 'error')
      report('init-failed', 'error')
    }
    return
  }
  for (const key of ['notes', 'tags']) {
    bind(key, () => app.dispatch({
      type: 'settings', notes: input('notes').checked, tags: input('tags').checked
    }), 'saving', 'saved', 'save-failed')
  }
  bind('windowed', () => app.dispatch({type:'layout',windowed:input('windowed').checked}), 'saving', 'layout-saved', 'save-failed')
  bind('reset', () => app.dispatch({ type: 'settings', notes: false, tags: false }), 'saving', 'reset-done', 'save-failed')
  const refreshArchive = app.archive ? mountArchive(w, app.archive, signal) : undefined
  bind('backup', async () => { await app.backup(); await refreshArchive?.() }, 'backing', 'backed', 'backup-failed')
  bind('restore', () => app.restore(), 'recovering', 'recovered', 'restore-failed')
  bind('retry', () => app.refresh(), 'retrying', 'refreshed', 'sync-error')
  for (const mode of ['main', 'companion'] as const) {
    input(mode).addEventListener('click', () => {
      try { app.openWindow(mode) } catch { report('window-failed', 'error') }
    }, { signal })
  }
  updateDependencies()
}

;(window as unknown as SettingsWindow).TaskFlowSettings = init

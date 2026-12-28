import type { State, Task } from '../research/contract'
import { lookup, ref } from './records'

interface Receipt {
  creating?: boolean
  note?: { id: string; checksum: string }
  tag?: string
}

function receiptKey(paperId: string) {
  return 'extensions.taskflow.workspace.links.' + paperId.replace(':', '.')
}

function readReceipt(z: any, paperId: string): Receipt {
  const raw = z.Prefs.get(receiptKey(paperId), true)
  if (!raw) return {}
  const receipt = JSON.parse(raw)
  if (!receipt || typeof receipt !== 'object' || Array.isArray(receipt)) throw new Error('Invalid TaskFlow receipt')
  return receipt
}

function record(z: any, paperId: string, receipt: Receipt) {
  z.Prefs.set(receiptKey(paperId), JSON.stringify(receipt), true)
}

export function isManaged(z: any, paperId: string, noteId: string): boolean {
  return readReceipt(z, paperId).note?.id === noteId
}

// A progress note can move with its parent during a native merge. Reuse only
// our exact receipt and only when the note now belongs to the surviving item.
// Never claim an inherited Zotero tag or overwrite an existing target receipt.
export function adoptReceipt(z: any, sources: Set<string>, target: string) {
  const dest = readReceipt(z, target)
  if (dest.note || dest.creating) return
  const moved = []
  for (const source of sources) {
    const old = readReceipt(z, source)
    if (!old.note) continue
    const note = lookup(z.Items, old.note.id)
    if (note?.isNote?.() && !note.deleted && ref(note) === old.note.id &&
        note.topLevelItem && ref(note.topLevelItem) === target) {
      moved.push(old.note)
    }
  }
  if (moved.length === 1) record(z, target, {...dest, note:moved[0]})
}

const labels = {
  todo: ['待阅读', 'To read'], skim: ['泛读', 'Skimming'], deep: ['精读', 'Deep reading'], done: ['已完成', 'Done'],
}

const entities: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
const escape = (s: string) => s.replace(/[&<>"']/g, char => entities[char])

function progress(projectNames: ReadonlyMap<string, string>, tasks: Task[], lang: number) {
  const lines = tasks.map(task => {
    const project = projectNames.get(task.projectId)
    const label = (project ? project + ' · ' : '') + task.title
    const date = task.due ? ' · ' + task.due : ''
    return '<li>' + escape(label) + ' — ' + labels[task.stage][lang] + escape(date) + '</li>'
  })
  return '<h2>Zotero TaskFlow · ' + (lang ? 'Reading progress' : '研读进度') + '</h2><ul>' + lines.join('') + '</ul>'
}

/** Ownership comes only from the exact key returned by our own save, never note text or tags.
 * A content fingerprint detects subsequent manual edits before a generated note can be replaced.
 */
async function writeNote(z: any, item: any, receipt: Receipt, html: string) {
  const paperId = ref(item)
  const checksum = (text: string) => z.Utilities.Internal.md5(text)
  const previous = receipt.note
  let note
  if (receipt.creating) throw new Error('Unconfirmed previous note save. Refusing to duplicate it.')
  if (previous) {
    note = lookup(z.Items, previous.id)
    if (!note || note.deleted || !note.isNote?.() || ref(note) !== previous.id || note.libraryID !== item.libraryID ||
        note.parentItemID !== item.id || !note.isEditable?.() ||
        checksum(note.getNote()) !== previous.checksum) {
      throw new Error('TaskFlow note is missing, edited or read-only')
    }
    if (note.getNote() === html) return
  } else {
    note = new z.Item('note')
    note.libraryID = item.libraryID
    note.parentID = item.id
  }
  const old = previous ? note.getNote() : ''
  note.setNote(html)
  const expected = note.getNote()
  const hash = checksum(expected)
  if (!previous) {
    // Reserve the write before touching Zotero. A failed receipt update must
    // never turn an already-created note into a new note on every refresh.
    receipt.creating = true
    record(z, paperId, receipt)
  }
  try {
    await note.saveTx()
  } catch (error) {
    if (!previous && (!note.key || !lookup(z.Items, ref(note)))) {
      delete receipt.creating
      record(z, paperId, receipt)
    }
    if (previous && note.getNote() === expected) note.setNote(old)
    throw error
  }
  delete receipt.creating
  receipt.note = { id: ref(note), checksum: hash }
  record(z, paperId, receipt)
}

const statuses = ['TaskFlow · To read', 'TaskFlow · Reading', 'TaskFlow · Done']
async function writeTag(z: any, item: any, receipt: Receipt, tasks: Task[]) {
  const tag = statuses[tasks.every(t => t.stage === 'done') ? 2 :
    tasks.some(t => t.stage === 'skim' || t.stage === 'deep' || t.stage === 'done') ? 1 : 0]
  const previous = receipt.tag
  const remove = previous && previous !== tag && statuses.includes(previous) && item.hasTag(previous)
  const add = !item.hasTag(tag)
  if (!remove && !add) return
  if (remove) item.removeTag(previous)
  if (add) item.addTag(tag)
  try {
    await item.saveTx()
  } catch (error) {
    if (remove) item.addTag(previous)
    if (add) item.removeTag(tag)
    throw error
  }
  // A matching tag that already existed is the user's, never claim or remove it.
  receipt.tag = add ? tag : undefined
  record(z, ref(item), receipt)
}

function assertWriteTarget(item: any, paperId: string) {
  if (ref(item) !== paperId || !item.isRegularItem?.()) throw new Error('TaskFlow paper identity changed')
  if (item.deleted || !item.isEditable?.()) throw new Error('Read-only Zotero item')
}

export async function writeProgress(z: any, state: State, ids: Set<string>, active: () => boolean) {
  if (!state.settings.tags && !state.settings.notes) return
  const grouped = new Map<string, Task[]>()
  for (const task of state.tasks) {
    if (!task.paperId || !ids.has(task.paperId)) continue
    const list = grouped.get(task.paperId) || []
    list.push(task)
    grouped.set(task.paperId, list)
  }
  const failures: unknown[] = []
  let projectNames: Map<string, string> | undefined
  for (const [paperId, tasks] of grouped) {
    if (!active()) return
    try {
      const item = lookup(z.Items, paperId)
      if (!item || item.deleted) continue
      assertWriteTarget(item, paperId)
      const receipt = readReceipt(z, paperId)
      if (state.settings.notes) {
        try {
          projectNames ??= new Map(state.projects.map(p => [p.id, p.name]))
          await writeNote(z, item, receipt, progress(projectNames, tasks, z.locale?.startsWith('zh') ? 0 : 1))
        } catch (error) { failures.push(error) }
      }
      if (active() && state.settings.tags) {
        assertWriteTarget(item, paperId)
        await writeTag(z, item, receipt, tasks)
      }
    } catch (error) { failures.push(error) }
  }
  if (failures.length) throw new AggregateError(failures, 'TaskFlow writeback failed. Check permissions and note edits, then refresh.')
}

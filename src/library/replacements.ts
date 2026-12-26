import type { Paper, State, Store } from '../research/contract'
import { lookup, ref, resultLink, serializePaper } from './records'
import { adoptReceipt } from './writeback'

function absent(z: any, id: string) {
  const item = lookup(z.Items, id)
  return !item || item.deleted
}

// A library ID is a local database key, never a user/group ID in a Zotero URI.
// The reverse index covers all collections, including replacement items outside the project.
async function replacements(z: any, source: string) {
  const [library, key] = source.split(':')
  if (!key || source !== library + ':' + key) return []
  const id = Number(library)
  if (!Number.isSafeInteger(id) || id <= 0 || !/^[A-Za-z0-9]+$/.test(key) ||
      !z.URI?.getLibraryURI || !z.Relations?.getByPredicateAndObject) return []
  if (z.Libraries.get && !z.Libraries.get(id)) return []
  const prefix = z.URI.getLibraryURI(id)
  if (!prefix) return []
  const uri = prefix + '/items/' + key
  const predicate = z.Relations.replacedItemPredicate || 'dc:replaces'
  const rows = await z.Relations.getByPredicateAndObject('item', predicate, uri)
  const confirmed = new Map<string, Paper>()
  for (const item of rows) {
    if (!item || item.libraryID !== id || item.key === key || item.deleted || !item.isRegularItem?.()) continue
    const relations = item.getRelationsByPredicate?.(predicate) ?? item.getRelations?.()?.[predicate]
    if (!(Array.isArray(relations) ? relations.includes(uri) : relations === uri)) continue
    confirmed.set(ref(item), serializePaper(item))
  }
  return [...confirmed.values()]
}

// Never choose a winner when two tasks in the same project would collide, or
// a result has not followed the surviving item. Both tasks keep their history.
function conflicts(z: any, state: State, sources: Set<string>, target: string) {
  const projects = new Set<string>()
  for (const task of state.tasks) {
    if (!task.paperId || !(task.paperId === target || sources.has(task.paperId))) continue
    if (projects.has(task.projectId)) return true
    projects.add(task.projectId)
  }
  for (const previous of state.results) {
    if (!sources.has(previous.paperId)) continue
    const child = resultLink(lookup(z.Items, previous.id))
    if (!child || child.kind !== previous.kind || child.paperId !== target) return true
  }
  return false
}

export function mergeResolver(z: any, store: Store, current: () => State, active: () => boolean,
  warn: (count: number) => void) {
  const unresolved = new Set<string>()
  return async function repair(ids: Set<string>) {
    const linked = new Set(current().tasks.map(t => t.paperId))
    const missing = [...ids].filter(id => linked.has(id) && absent(z, id))
    const groups = new Map<string, { target: Paper; sources: Set<string> }>()
    for (const id of ids) unresolved.delete(id)
    for (const source of missing) {
      if (!active()) return
      const matches = await replacements(z, source)
      if (matches.length > 1) unresolved.add(source)
      if (matches.length !== 1) continue
      const target = matches[0]
      const group = groups.get(target.id) || { target, sources: new Set<string>() }
      group.sources.add(source)
      groups.set(target.id, group)
    }
    for (const {target, sources} of groups.values()) {
      if (!active()) return
      const snapshot = current()
      // Recheck after the asynchronous index queries. Undo and editing can occur meanwhile.
      if (absent(z, target.id) || [...sources].some(id => !absent(z, id))) continue
      if (conflicts(z, snapshot, sources, target.id)) {
        for (const source of sources) unresolved.add(source)
        continue
      }
      await store.dispatch({type:'relink', revision:snapshot.revision, sources:[...sources], target})
      if (!active()) return
      ids.add(target.id)
      for (const source of sources) ids.delete(source)
      adoptReceipt(z, sources, target.id)
    }
    if (active()) warn(unresolved.size)
  }
}

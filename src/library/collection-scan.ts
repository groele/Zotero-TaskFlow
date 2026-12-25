import type { State, Store, Paper, Project } from '../research/contract'
import { lookup, ref, serializePaper } from './records'

type Membership = Map<number, Paper>
export type Changes = Map<string, Set<number> | null>

function samePaper(a: Paper | undefined, b: Paper) {
  return !!a && a.title === b.title && a.author === b.author && a.year === b.year && !!a.missing === !!b.missing
}

/** Remember membership by Zotero collection and numeric child ID for the life of a connection.
 * Reopen, manual refresh and ambiguous events always re-read membership from Zotero.
 */
export function collectionScanner(
  z: any, store: Store, itemIDs: Map<number,string>, collectionIDs: Map<number,string>,
  current: () => State, active: () => boolean, prepare: (ids: Iterable<string>) => Promise<void>
) {
  const loaded = new Map<string, Membership>()

  function inspect(members: Membership, child: any, recent: Map<string,Paper>) {
    const paper = child.topLevelItem || child
    if (child.deleted || paper.deleted || !paper.isRegularItem?.()) {
      members.delete(child.id)
      return
    }
    const key = ref(paper)
    const entry = recent.get(key) || serializePaper(paper)
    recent.set(key, entry)
    itemIDs.set(paper.id, entry.id)
    members.set(child.id, entry)
  }

  function read(key: string, recent: Map<string,Paper>, changes?: Changes) {
    const collection = lookup(z.Collections, key)
    if (!collection || collection.deleted) {
      loaded.delete(key)
      return new Map<number,Paper>()
    }
    collectionIDs.set(collection.id, key)
    const previous = loaded.get(key)
    if (previous && changes) {
      if (!changes.has(key)) return previous
      const touched = changes.get(key)
      if (touched && typeof collection.hasItem === 'function') {
        for (const id of touched) {
          if (collection.hasItem(id)) {
            const item = z.Items.get(id)
            if (!item) throw new Error('Zotero collection member unavailable')
            inspect(previous, item, recent)
          } else previous.delete(id)
        }
        return previous
      }
    }
    const members: Membership = new Map()
    for (const child of collection.getChildItems(false)) inspect(members, child, recent)
    loaded.set(key, members)
    return members
  }

  async function scan(projects: Project[], changes?: Changes) {
    if (!active()) return
    const linked = new Set(current().projects.flatMap(p => p.collections))
    for (const key of loaded.keys()) if (!linked.has(key)) loaded.delete(key)
    for (const [cid, key] of collectionIDs) if (!linked.has(key)) collectionIDs.delete(cid)
    const keys = new Set(projects.flatMap(p => p.collections))
    await prepare(keys)
    if (!active()) return
    const snapshot = current()
    const known = new Map(snapshot.papers.map(p => [p.id, p]))
    const recent = new Map<string,Paper>()
    const members = new Map<string,Membership>()
    const failed = new Set<string>()
    const failures: unknown[] = []
    for (const key of keys) {
      try {
        members.set(key, read(key, recent, changes))
      } catch (error) {
        loaded.delete(key)
        failed.add(key)
        failures.push(error)
      }
    }
    // A broken collection must neither clear its project's candidate pool nor
    // block other projects from applying their own independently read changes.
    const candidatesByProject = new Map<string,Set<string>>()
    for (const candidate of snapshot.candidates) {
      const group = candidatesByProject.get(candidate.projectId) || new Set<string>()
      group.add(candidate.paperId)
      candidatesByProject.set(candidate.projectId, group)
    }
    const tasksByProject = new Map<string,Set<string>>()
    for (const task of snapshot.tasks) {
      if (!task.paperId) continue
      const group = tasksByProject.get(task.projectId) || new Set<string>()
      group.add(task.paperId)
      tasksByProject.set(task.projectId, group)
    }
    for (const project of projects) {
      if (!active()) return
      const state = current()
      const latest = state.projects.find(p => p.id === project.id)
      if (!latest || JSON.stringify(latest.collections) !== JSON.stringify(project.collections)) continue
      if (latest.collections.some(key => failed.has(key))) continue
      const pending = new Set(latest.pendingCollections)
      const baseline = new Set<string>()
      const papers = new Map<string,Paper>()
      for (const key of latest.collections) {
        for (const old of members.get(key)!.values()) {
          const paper = recent.get(old.id) || known.get(old.id) || old
          papers.set(paper.id, paper)
          if (pending.has(key)) baseline.add(paper.id)
        }
      }
      if (!pending.size) {
        const assigned = tasksByProject.get(latest.id) || new Set<string>()
        const candidates = candidatesByProject.get(latest.id) || new Set<string>()
        let changed = false
        for (const [id, paper] of papers) {
          if (!samePaper(known.get(id), paper) ||
              (!assigned.has(id) && !paper.missing && !candidates.delete(id))) {
            changed = true
            break
          }
        }
        if (!changed && !candidates.size) continue
      }
      await store.dispatch({type:'scan',projectId:latest.id,initial:!!pending.size,
        expectedCollections:latest.collections,baselineIds:[...baseline],papers:[...papers.values()]})
    }
    if (failures.length) throw new AggregateError(failures, 'Some linked collections are unavailable')
  }
  return {scan, clear:()=>loaded.clear()}
}

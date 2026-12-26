import { mergeResolver } from './replacements'
import { collectionScanner } from './collection-scan'
import type { Changes } from './collection-scan'
import type { Library, State, Store, Project, ResultLink } from '../research/contract'
import { childResults, listCollections, lookup, ref, resultLink, reveal, serializePaper } from './records'
import { isManaged, writeProgress } from './writeback'
export { serializePaper } from './records'

function linked(state: State) {
  const ids = new Set<string>()
  for (const task of state.tasks) if (task.paperId) ids.add(task.paperId)
  return ids
}

function taskIndex(state: State) {
  const names = new Map(state.projects.map(p => [p.id, p.name]))
  return new Map(state.tasks.map(task => [task.id,
    JSON.stringify([task.stage, task.title, task.due, names.get(task.projectId)])]))
}

export function connect(z: any, store: Store, onError?: (error: unknown) => void, onConflict: (count:number)=>void = ()=>{}): Library {
  let current = store.snapshot()
  let papersById = new Map(current.papers.map(p => [p.id, p]))
  let attached = true
  let queue = Promise.resolve()
  function report(error: unknown) {
    z.logError?.(error)
    if (attached && onError) {
      try { onError(error) } catch (err) { z.logError?.(err) }
    }
  }
  function enqueue(callback: () => Promise<void>) {
    const result = queue.then(() => attached ? callback() : undefined)
    queue = result.catch(report)
    return result
  }

  const collectionIDs = new Map<number, string>()
  const itemIDs = new Map<number, string>()
  const resultIDs = new Map<number, string>()
  const attachmentIDs = new Map<number, string>()
  const trashed = new Set<number>()
  async function prepare(ids: Iterable<string>) {
    const libs = new Set(Array.from(ids, id => Number(id.split(':')[0])))
    for (const libraryID of libs) {
      if (!attached) return
      const library = z.Libraries.get?.(libraryID)
      if (library) await library.waitForDataLoad?.('item')
    }
  }

  const {scan, clear} = collectionScanner(z,store,itemIDs,collectionIDs,()=>current,()=>attached,prepare)

  const repair = mergeResolver(z,store,()=>current,()=>attached,onConflict)

  async function update(id: string, taskId?: string) {
    if (!attached) return
    const child = z.Items.get(Number(id))
    if (!child || child.deleted) return
    if (child.isRegularItem?.()) {
      if (!papersById.has(ref(child))) return
      const paper = serializePaper(child)
      const previous = papersById.get(paper.id)
      if (previous) {
        if (!previous.missing && previous.title === paper.title && previous.author === paper.author && previous.year === paper.year) return
        itemIDs.set(child.id, paper.id)
        await store.dispatch({ type: 'paper', paper })
      }
      return
    }
    const result = resultLink(child)
    let old = current.results.find(r => r.id === ref(child))
    if (old && old.paperId !== result?.paperId) {
      const source = lookup(z.Items, old.paperId)
      if (!source || source.deleted) {
        await reconcile(new Set([old.paperId]))
        old = current.results.find(r => r.id === ref(child))
        if (!attached || old && old.paperId !== result?.paperId) return
      }
    }
    if (old && old.paperId !== result?.paperId) {
      await store.dispatch({type:'history',results:[],removeIds:[old.id]})
    }
    if (!attached || !result || !current.tasks.some(t => t.paperId === result.paperId)) return
    resultIDs.set(child.id, result.id)
    if (result.kind === 'annotation') attachmentIDs.set(child.parentItemID, result.paperId)
    if (old?.title === result.title && old.paperId === result.paperId) return
    if (result.kind === 'note' && isManaged(z, result.paperId, result.id)) return
    await store.dispatch({ type: 'result', result: { ...result, taskId }, historical: !taskId })
  }

  async function reconcile(ids: Set<string>) {
    if (!ids.size) return
    await prepare(ids)
    await repair(ids)
    if (!attached) return
    const known = new Map(current.papers.map(p => [p.id, p]))
    const history: ResultLink[] = []
    const remove = new Set<string>()
    const existing = new Map<string, ResultLink[]>()
    for (const result of current.results) {
      if (!ids.has(result.paperId)) continue
      const records = existing.get(result.paperId) || []
      records.push(result)
      existing.set(result.paperId, records)
    }
    const recordsById = new Map(current.results.map(r => [r.id, r]))
    for (const id of ids) {
      if (!attached) return
      const paper = known.get(id)
      if (!paper) continue
      const item = lookup(z.Items, id)
      if (!item || item.deleted) {
        if (!paper.missing) await store.dispatch({ type: 'paper', paper: { ...paper, missing: true } })
        continue
      }
      itemIDs.set(item.id, id)
      const metadata = serializePaper(item)
      if (paper.missing || paper.title !== metadata.title || paper.author !== metadata.author || paper.year !== metadata.year) {
        await store.dispatch({ type: 'paper', paper: metadata })
      }
      // Keep history if an entire paper is missing. For a live paper, confirm
      // removal by key; unloaded/partial child lists alone are not proof.
      for (const previous of existing.get(id) || []) {
        const child = lookup(z.Items, previous.id)
        if (!child || child.deleted || child.parentItem?.deleted ||
            !child.topLevelItem || ref(child.topLevelItem) !== id) remove.add(previous.id)
      }
      for (const child of childResults(z, item, attachmentIDs)) {
        if (!attached) return
        const result = resultLink(child)
        if (!result) continue
        resultIDs.set(child.id, result.id)
        const prior = recordsById.get(result.id)
        if (prior && prior.paperId !== result.paperId) {
          // A conflicting merge must not silently detach the old task's result.
          const parent = lookup(z.Items, prior.paperId)
          if (!parent || parent.deleted) continue
          remove.add(result.id)
        }
        if (prior?.title === result.title && !remove.has(result.id)) continue
        if (result.kind === 'note' && isManaged(z, id, result.id)) continue
        history.push(result)
      }
    }
    if (attached && (history.length || remove.size)) {
      await store.dispatch({ type: 'history', results: history, removeIds: [...remove] })
    }
  }

  async function write(ids: Set<string>) {
    if (!attached || !ids.size) return
    const state = current
    await writeProgress(z, state, ids, () => attached &&
      state.settings.notes === current.settings.notes && state.settings.tags === current.settings.tags)
  }

  async function refresh() {
    const ids = linked(current)
    await reconcile(ids)
    await scan(current.projects)
    await write(ids)
  }

  const unsubscribe = store.subscribe(next => {
    const old = current
    current = next
    papersById = new Map(next.papers.map(p => [p.id, p]))
    if (!attached) return
    const previous = new Map(old.projects.map(p => [p.id, JSON.stringify(p.collections)]))
    const changed = next.projects.filter(p => JSON.stringify(p.collections) !== previous.get(p.id))
    if (changed.length) void enqueue(() => scan(changed))
    const existing = linked(old)
    const incoming = new Set([...linked(next)].filter(id => !existing.has(id)))
    if (incoming.size) void enqueue(() => reconcile(incoming))
    if (!next.settings.notes && !next.settings.tags) return
    const all = old.settings.notes !== next.settings.notes || old.settings.tags !== next.settings.tags
    const before = taskIndex(old)
    const after = taskIndex(next)
    const dirty = new Set<string>()
    for (const t of next.tasks) {
      if (t.paperId && (all || before.get(t.id) !== after.get(t.id))) dirty.add(t.paperId)
    }
    if (dirty.size) void enqueue(() => write(dirty))
  })

  // Batch a burst of collection-item events, without combining distinct task or focus commands.
  const pending = new Set<string>()
  const touches: Changes = new Map()
  let fullRefresh = false
  function requestScan(projects: Project[], force = true, history = false) {
    if (!projects.length && !history) return
    const scheduled = pending.size > 0 || fullRefresh
    fullRefresh ||= history
    for (const project of projects) {
      pending.add(project.id)
      if (force) for (const key of project.collections) touches.set(key,null)
    }
    if (!scheduled) void enqueue(async () => {
      const work = current.projects.filter(p => pending.has(p.id))
      const changes = new Map(touches)
      const includeHistory = fullRefresh
      fullRefresh = false
      pending.clear()
      touches.clear()
      if (includeHistory) await reconcile(linked(current))
      await scan(work, changes)
    })
  }

  function notify(event: string, type: string, ids: (string | number)[] = [], extra: any = {}) {
    if (!attached) return
    ids = ids || []
    // Never await Zotero writes in Notifier. A save can emit another notification.
    if (type === 'collection' || type === 'collection-item') {
      if (!current.projects.length) return
      const keys = new Set<string>()
      for (const id of ids) {
        const [cid, member] = String(id).split('-').map(Number)
        const cached = collectionIDs.get(cid)
        if (cached) {
          keys.add(cached)
          if (type === 'collection' && event === 'delete') collectionIDs.delete(cid)
        }
        else {
          const c = z.Collections.get(cid)
          if (c) {
            const key = ref(c)
            keys.add(key)
            if (current.projects.some(p => p.collections.includes(key))) collectionIDs.set(cid,key)
          }
        }
        const key = cached || collectionIDs.get(cid)
        if (!key || !current.projects.some(p => p.collections.includes(key))) continue
        if (type !== 'collection-item' || !member) touches.set(key,null)
        else if (touches.get(key) !== null) {
          const touched = touches.get(key) || new Set<number>()
          touched.add(member)
          touches.set(key,touched)
        }
      }
      const affected = current.projects.filter(p => !ids.length || p.collections.some(id => keys.has(id)))
      requestScan(affected, !ids.length)
      return
    }
    if (type !== 'item') return
    if (!ids.length || event === 'refresh') {
      requestScan(current.projects,true,true)
      return
    }
    if (!current.papers.length) return
    const focusId = event === 'add' ? current.focus?.taskId ?? undefined : undefined
    void enqueue(async () => {
      const affected = new Set<string>()
      const removeResults = new Set<string>()
      const projectIds = new Set<string>()
      const taskPapers = linked(current)
      const resultKeys = new Set(current.results.map(r => r.id))
      for (const id of ids) {
        if (!attached) return
        const numeric = Number(id)
        if (event === 'delete' || event === 'trash') {
          const metadata = extra?.[id]?.old || extra?.[id]
          const key = metadata?.key && metadata.libraryID ? ref(metadata) :
            itemIDs.get(numeric) || resultIDs.get(numeric)
          const parent = attachmentIDs.get(numeric)
          if (parent) affected.add(parent)
          if (key && resultKeys.has(key)) removeResults.add(key)
          if (key && taskPapers.has(key)) affected.add(key)
          if (key && papersById.has(key)) {
            for (const c of current.candidates) if (c.paperId === key) projectIds.add(c.projectId)
          }
          if (event === 'trash' && key && papersById.has(key)) trashed.add(numeric)
          if (event === 'delete') {
            trashed.delete(numeric)
            itemIDs.delete(numeric)
            resultIDs.delete(numeric)
            attachmentIDs.delete(numeric)
          }
        } else {
          const item = z.Items.get(numeric)
          if (!item || item.deleted) continue
          if (item.isRegularItem?.()) {
            const paper = papersById.get(ref(item))
            if (!paper) continue
            if (trashed.delete(numeric) || paper.missing || !itemIDs.has(numeric)) {
              if (taskPapers.has(paper.id)) affected.add(paper.id)
              for (const cid of item.getCollections?.() || []) {
                const key = collectionIDs.get(cid)
                if (key) for (const p of current.projects) if (p.collections.includes(key)) projectIds.add(p.id)
              }
            }
          }
          if (item.isAttachment?.() && item.topLevelItem?.isRegularItem?.()) {
            const parent = ref(item.topLevelItem)
            if (taskPapers.has(parent)) affected.add(parent)
          }
          await update(String(id), focusId)
        }
      }
      if (attached && removeResults.size) {
        for (const row of current.results) {
          if (!removeResults.has(row.id)) continue
          const parent = lookup(z.Items, row.paperId)
          if (!parent || parent.deleted) removeResults.delete(row.id)
        }
      }
      if (attached && removeResults.size) {
        await store.dispatch({type:'history',results:[],removeIds:[...removeResults]})
      }
      requestScan(current.projects.filter(p => projectIds.has(p.id)))
      await reconcile(affected)
    })
  }

  let observer: unknown
  try {
    observer = z.Notifier.registerObserver({ notify }, ['collection', 'collection-item', 'item'], 'taskflow-research')
  } catch (error) {
    unsubscribe()
    throw error
  }
  return {
    collections: () => listCollections(z),
    refresh: () => enqueue(refresh),
    open(paperId, resultId) {
      if (attached) void reveal(z, paperId, resultId, () => attached).catch(report)
    },
    dispose() {
      if (!attached) return queue
      attached = false
      unsubscribe()
      try { z.Notifier.unregisterObserver(observer) } catch (error) { report(error) }
      pending.clear()
      touches.clear()
      clear()
      collectionIDs.clear()
      itemIDs.clear()
      resultIDs.clear()
      attachmentIDs.clear()
      trashed.clear()
      return queue
    },
  }
}

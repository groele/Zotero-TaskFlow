import type { Command, Paper, State, Task } from './contract'
import { assertDate, assertText, assertState, check } from './validation'

import { defaultSteps } from './checklist'
import { changeStep, verifyFocus, verifyProject, verifyTask } from './task-changes'

export function emptyState(): State {
  return { revision: 0, projects: [], papers: [], tasks: [], candidates: [], sessions: [], results: [],
    focus: null, settings: { notes: false, tags: false } }
}

export function copy<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

function required<T>(entry: T | undefined): T {
  check(entry !== undefined, '记录已失效，请刷新后重试')
  return entry
}

function finishFocus(state: State, at: number) {
  if (!state.focus) return
  const { taskId, since } = state.focus
  if (at > since) {
    state.sessions.push({ taskId, start: since, end: at })
    if (taskId === null) state.freeElapsed = (state.freeElapsed ?? 0) + at - since
    else required(state.tasks.find(t => t.id === taskId)).elapsed += at - since
  }
  state.focus = null
}

function editTask(state: State, command: Extract<Command, { type: 'edit' }>, now: number) {
  const task = required(state.tasks.find(t => t.id === command.id))
  verifyTask(task, command.expected)
  const c = command.changes
  if (c.title !== undefined) task.title = assertText(c.title)
  if (c.planned !== undefined) task.planned = assertDate(c.planned)
  if (c.due !== undefined) task.due = assertDate(c.due)
  if (c.important !== undefined) task.important = c.important
  const changedProfile = c.profile !== undefined && c.profile !== task.profile
  if (c.profile !== undefined) task.profile = c.profile
  if (c.stage !== undefined) {
    if (c.stage === 'done') {
      if (state.focus?.taskId === task.id) finishFocus(state, now)
      task.completedAt ??= now
    } else {
      check(task.kind === 'todo' || c.stage !== 'todo' || state.focus?.taskId !== task.id, '请先停止专注再改为待读')
      delete task.completedAt
    }
    task.stage = c.stage
  }
  if (c.steps !== undefined) {
    task.steps = c.steps.map(step => ({ title: assertText(step.title), done: step.done }))
  } else if ((task.stage === 'deep' && !task.steps.length) || (changedProfile && task.steps.length)) {
    task.profile ??= 'general'
    task.steps = defaultSteps(task.profile)
  }
}

// Share immutable records across revisions. Clone each mutable branch before changing it.
export function transition(before: State, command: Command, now: number): State {
  if (command.type === 'start' && before.focus?.taskId === command.id) return before
  if (command.type === 'stop' && before.focus?.taskId !== command.id) return before
  if (command.type === 'endFree' && before.freeElapsed === undefined) return before
  if (command.type === 'start' || command.type === 'stop' || command.type === 'endFree') verifyFocus(before, command)
  const state = { ...before }
  // Do not bill an interval twice if the system clock moves backwards during a switch.
  now = Math.max(now, before.focus?.since ?? 0, before.sessions.at(-1)?.end ?? 0)
  if (command.type === 'start' || command.type === 'stop' || command.type === 'edit') {
    if (command.id !== null || before.focus?.taskId) {
      state.tasks = before.tasks.map(t => t.id === command.id || t.id === before.focus?.taskId ? { ...t } : t)
    }
    state.sessions = before.sessions.slice()
  }
  let index: Map<string, Paper> | undefined
  let papersChanged = false
  const papers = () => index ??= new Map(before.papers.map(p => [p.id, p]))
  const upsert = (p: Paper) => {
    const old = papers().get(p.id)
    if (old && old.title === p.title && old.author === p.author && old.year === p.year && !!old.missing === !!p.missing) return
    const next: Paper = { id: p.id, title: p.title, author: p.author, year: p.year }
    if (p.missing) next.missing = true
    papers().set(next.id, next)
    papersChanged = true
  }
  const project = (id: string) => required(state.projects.find(p => p.id === id))
  const task = (id: string) => required(state.tasks.find(t => t.id === id))
  const create = (projectId: string, title: string, paperId?: string, planned = '', due = '') => {
    const item: Task = {
      id: 'task-' + (before.revision + 1) + '-' + state.tasks.length, projectId,
      title: assertText(title), stage: 'todo', planned: assertDate(planned), due: assertDate(due),
      createdAt: now, elapsed: 0, important: false, steps: []
    }
    if (paperId) item.paperId = paperId
    if (state.tasks === before.tasks) state.tasks = before.tasks.slice()
    state.tasks.push(item)
    return item
  }
  switch (command.type) {
    case 'project': {
      const name = assertText(command.name)
      let collections = [...new Set(command.collections)]
      state.projects = before.projects.map(p => p.id === command.id ? { ...p } : p)
      if (command.id) {
        const target = project(command.id)
        verifyProject(target, command.expected)
        const old = new Set(target.collections)
        const pending = new Set(target.pendingCollections)
        // A different display order does not change the set of linked collections.
        if (collections.length === old.size && collections.every(id => old.has(id))) collections = target.collections
        const outstanding = collections.filter(id => !old.has(id) || pending.has(id))
        if (outstanding.length) target.pendingCollections = outstanding
        else delete target.pendingCollections
        Object.assign(target, { name, collections })
      } else {
        state.projects.push({ id: 'project-' + (before.revision + 1), name, collections,
          ...(collections.length ? { pendingCollections: [...collections] } : {}) })
      }
      break
    }
    case 'paper':
      upsert(command.paper)
      break
    case 'relink': {
      check(before.revision === command.revision, '任务已变更，请重新刷新文献')
      const sources = new Set(command.sources)
      const target = command.target
      check(sources.size && !sources.has(target.id) && !target.missing)
      const library = target.id.split(':')[0]
      const linked = new Set(state.tasks.map(t => t.paperId))
      for (const id of sources) {
        check(id.split(':')[0] === library && linked.has(id))
      }
      // Update every project and result in the same SQLite transaction. Keep the
      // original task IDs, session ledger, focus checkpoint and all user edits.
      upsert(target)
      for (const id of sources) papers().delete(id)
      papersChanged = true
      state.tasks = state.tasks.map(t => t.paperId && sources.has(t.paperId) ? {...t,paperId:target.id} : t)
      state.results = state.results.map(r => sources.has(r.paperId) ? {...r,paperId:target.id} : r)
      const assigned = new Set(state.tasks.filter(t => t.paperId === target.id).map(t => t.projectId))
      state.candidates = state.candidates.filter(c =>
        !sources.has(c.paperId) && (c.paperId !== target.id || !assigned.has(c.projectId)))
      break
    }
    case 'scan': {
      const { projectId } = command
      const target = project(projectId)
      if (command.expectedCollections) {
        const expected = new Set(command.expectedCollections)
        if (expected.size !== target.collections.length || !target.collections.every(id => expected.has(id))) return before
      }
      const baseline = command.baselineIds && new Set(command.baselineIds)
      if (target.pendingCollections) {
        const initialized = { ...target }
        delete initialized.pendingCollections
        state.projects = state.projects.map(p => p.id === projectId ? initialized : p)
      }
      const assigned = new Set(state.tasks.filter(t => t.projectId === projectId).map(t => t.paperId))
      const incoming = new Set<string>()
      for (const p of command.papers) {
        upsert(p)
        if (!assigned.has(p.id) && !p.missing) incoming.add(p.id)
        else incoming.delete(p.id)
      }
      state.candidates = state.candidates.filter(c => c.projectId !== projectId || incoming.delete(c.paperId))
      if (!target.pendingCollections && !papersChanged && !incoming.size && state.candidates.length === before.candidates.length) return before
      for (const paperId of incoming) {
        state.candidates.push({ projectId, paperId, fresh: baseline ? !baseline.has(paperId) : !command.initial, ignored: false })
      }
      break
    }
    case 'restore':
    case 'ignore':
    case 'admit': {
      project(command.projectId)
      const ids = new Set(command.paperIds)
      const selected = (c: State['candidates'][number]) => c.projectId === command.projectId && ids.has(c.paperId)
      const matches = state.candidates.filter(selected)
      const stale = '所选文献已变更，本项目未处理，请刷新后重新选择'
      check(ids.size && matches.length === ids.size, stale)
      for (const c of matches) {
        check(!required(papers().get(c.paperId)).missing, '文献关联已失效，本项目未处理，请刷新后重新选择')
        if (command.type !== 'admit') check(c.ignored !== (command.type === 'ignore'), stale)
      }
      if (command.type === 'admit') {
        for (const c of matches) create(c.projectId, papers().get(c.paperId)!.title, c.paperId, command.planned)
        state.candidates = state.candidates.filter(c => !selected(c))
      } else {
        const ignored = command.type === 'ignore'
        state.candidates = state.candidates.map(c => selected(c) ? { ...c, ignored } : c)
      }
      break
    }
    case 'schedule': {
      const planned = assertDate(command.planned)
      const expected = new Map(command.items.map(item => [item.id, item.planned]))
      check(expected.size && expected.size === command.items.length, '请选择不重复的任务')
      const stale = '所选任务已完成、移除或改期，本次未排期，请刷新后重新选择'
      state.tasks = state.tasks.map(t => {
        if (!expected.has(t.id)) return t
        check(t.stage !== 'done' && t.planned === expected.get(t.id), stale)
        expected.delete(t.id)
        return t.planned === planned ? t : { ...t, planned }
      })
      check(expected.size === 0, stale)
      break
    }
    case 'todo':
      create('', command.title, undefined, command.planned).kind = 'todo'
      break
    case 'create': {
      const { paper, projectId } = command
      if (projectId) project(projectId)
      if (paper) {
        upsert(paper)
        check(!paper.missing, '文献关联已失效')
        if (state.tasks.some(t => t.paperId === paper.id && t.projectId === projectId)) break
        state.candidates = state.candidates.filter(c => c.projectId !== projectId || c.paperId !== paper.id)
      }
      const created = create(projectId, command.title, paper?.id, command.planned, command.due)
      const { stage, important, profile } = command
      if (stage !== undefined || important !== undefined || profile !== undefined) {
        editTask(state, { type: 'edit', id: created.id, changes: { stage, important, profile } }, now)
      }
      break
    }
    case 'edit':
      editTask(state, command, now)
      break
    case 'step': {
      const current = task(command.id)
      const next = changeStep(current, command)
      if (next === current) return before
      state.tasks = state.tasks.map(t => t === current ? next : t)
      break
    }
    case 'start': {
      if (state.focus?.taskId === command.id) break
      if (command.id === null) {
        finishFocus(state, now)
        state.freeElapsed ??= 0
        state.focus = { taskId: null, since: now, startedRevision: before.revision + 1 }
        break
      }
      const target = task(command.id)
      check(target.stage !== 'done', '已完成任务无法直接开始专注')
      finishFocus(state, now)
      if (target.stage === 'todo' && target.kind !== 'todo') target.stage = 'skim'
      state.focus = { taskId: target.id, since: now, startedRevision: before.revision + 1 }
      break
    }
    case 'stop':
      if (state.focus?.taskId === command.id) finishFocus(state, now)
      break
    case 'endFree':
      if (state.focus?.taskId === null) {
        state.sessions = before.sessions.slice()
        finishFocus(state, now)
      }
      delete state.freeElapsed
      break
    case 'history': {
      const all = new Map(state.results.map(r => [r.id, r]))
      for (const id of command.removeIds ?? []) all.delete(id)
      for (const r of command.results) {
        const old = all.get(r.id)
        if (old) {
          check(old.paperId === r.paperId && old.kind === r.kind, '成果来源不一致')
          if (old.title !== r.title) all.set(r.id, { ...old, title: r.title })
        } else all.set(r.id, { id: r.id, title: r.title, kind: r.kind, paperId: r.paperId, createdAt: r.createdAt })
      }
      // If a source is removed and recreated in one notification, SQLite retains its row order.
      // Keep that order in memory as well, but drop the old association.
      state.results = []
      for (const previous of before.results) {
        const retained = all.get(previous.id)
        if (retained) {
          state.results.push(retained)
          all.delete(previous.id)
        }
      }
      for (const added of all.values()) state.results.push(added)
      break
    }
    case 'result': {
      const r = command.result
      state.results = before.results.map(item => item.id === r.id ? { ...item } : item)
      const existing = state.results.find(item => item.id === r.id)
      if (existing) {
        check(existing.paperId === r.paperId && existing.kind === r.kind, '成果来源不一致')
        existing.title = r.title
      } else {
        const current = state.focus?.taskId ? task(state.focus.taskId) : undefined
        const record = { id: r.id, title: r.title, paperId: r.paperId, kind: r.kind, createdAt: r.createdAt }
        if (!command.historical && current && current.paperId === r.paperId && (!r.taskId || r.taskId === current.id)) {
          state.results.push({ ...record, taskId: current.id })
        } else state.results.push(record)
      }
      break
    }
    case 'assign': {
      state.results = before.results.map(r => r.id === command.resultId ? { ...r } : r)
      const r = required(state.results.find(item => item.id === command.resultId))
      if (command.taskId) {
        check(task(command.taskId).paperId === r.paperId, '成果只能关联同一文献的任务')
        r.taskId = command.taskId
      } else delete r.taskId
      break
    }
    case 'layout':
      state.settings = { ...state.settings, windowed: command.windowed }
      break
    case 'settings':
      state.settings = { ...state.settings, notes: command.notes, tags: command.tags }
      break
    default:
      throw new Error('不支持的工作台操作')
  }
  if (papersChanged) state.papers = Array.from(papers().values())
  const changed = (Object.keys(before) as (keyof State)[]).some(key => {
    const a = state[key], b = before[key]
    if (a === b) return false
    if (Array.isArray(a) && Array.isArray(b)) return a.length !== b.length ||
      a.some((item, i) => item !== b[i] && JSON.stringify(item) !== JSON.stringify(b[i]))
    return JSON.stringify(a) !== JSON.stringify(b)
  })
  if (!changed) return before
  state.revision++
  assertState(state)
  return state
}

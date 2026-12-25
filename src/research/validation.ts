import type { State } from './contract'

export function check(value: unknown, message = '工作台数据校验失败'): asserts value {
  if (!value) throw new Error(message)
}

export function assertText(value: string): string {
  check(typeof value === 'string' && value.trim().length > 0 && !value.includes('\0'), '名称或标识不能为空')
  return value.trim()
}

export function assertDate(value: string): string {
  if (value === '') return value
  check(typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value, '日期无效')
  return value
}

function validTime(n: number) {
  return Number.isSafeInteger(n) && n >= 0 && n <= 8640000000000000
}

function keys(rows: Array<{ id: string }>) {
  const ids = new Set<string>()
  for (const { id } of rows) {
    check(assertText(id) === id && !ids.has(id), '重复或无效的记录标识')
    ids.add(id)
  }
  return ids
}

export function assertState(s: State) {
  check(s && Number.isSafeInteger(s.revision) && s.revision >= 0 && s.revision < Number.MAX_SAFE_INTEGER)
  check([s.projects, s.tasks, s.results, s.papers, s.candidates, s.sessions].every(Array.isArray))
  check(typeof s.settings.notes === 'boolean' && typeof s.settings.tags === 'boolean')
  check(s.settings.windowed === undefined || typeof s.settings.windowed === 'boolean')
  const projectIds = keys(s.projects)
  const paperIds = keys(s.papers)
  keys(s.results)
  keys(s.tasks)
  const tasks = new Map(s.tasks.map(t => [t.id, t]))
  for (const p of s.projects) {
    assertText(p.name)
    check(Array.isArray(p.collections) && p.collections.length === new Set(p.collections).size)
    p.collections.forEach(assertText)
    if (p.pendingCollections !== undefined) {
      const pending = p.pendingCollections
      const linked = new Set(p.collections)
      check(Array.isArray(pending) && pending.length === new Set(pending).size && pending.every(id => linked.has(id)),
        '待扫描分类必须属于当前项目')
    }
  }
  for (const p of s.papers) {
    assertText(p.title)
    check(typeof p.author === 'string' && typeof p.year === 'string')
    check(p.missing === undefined || typeof p.missing === 'boolean')
  }
  const pairs = new Set<string>()
  function reserve(projectId: string, paperId: string) {
    const pair = JSON.stringify([projectId, paperId])
    check(paperIds.has(paperId) && !pairs.has(pair), '项目内文献重复或丢失')
    pairs.add(pair)
  }
  for (const c of s.candidates) {
    check(projectIds.has(c.projectId) && typeof c.fresh === 'boolean' && typeof c.ignored === 'boolean')
    reserve(c.projectId, c.paperId)
  }
  const elapsed = new Map<string | null, number>()
  let end = 0
  for (const session of s.sessions) {
    check(session.start >= end, '专注记录时间重叠')
    end = session.end
    check((session.taskId === null || tasks.has(session.taskId)) && validTime(session.start) && validTime(session.end) && session.end > session.start)
    elapsed.set(session.taskId, (elapsed.get(session.taskId) ?? 0) + session.end - session.start)
  }
  for (const task of s.tasks) {
    check(task.projectId === '' || projectIds.has(task.projectId), '项目不存在')
    if (task.paperId !== undefined) reserve(task.projectId, task.paperId)
    assertText(task.title)
    assertDate(task.planned)
    assertDate(task.due)
    check(['todo', 'skim', 'deep', 'done'].includes(task.stage))
    check(task.profile === undefined || ['general', 'theory', 'experiment', 'review', 'algorithm'].includes(task.profile))
    check(task.stage === 'done' ? validTime(task.completedAt!) : task.completedAt === undefined)
    check(validTime(task.createdAt) && typeof task.important === 'boolean' && Array.isArray(task.steps))
    check(task.kind === undefined || (task.kind === 'todo' && task.projectId === '' && task.paperId === undefined &&
      task.profile === undefined && !task.steps.length && (task.stage === 'todo' || task.stage === 'done')))
    check(validTime(task.elapsed) && task.elapsed === (elapsed.get(task.id) ?? 0), '任务时长与专注记录不一致')
    for (const step of task.steps) {
      assertText(step.title)
      check(typeof step.done === 'boolean')
    }
  }
  if (s.freeElapsed !== undefined) {
    check(validTime(s.freeElapsed) && s.freeElapsed <= (elapsed.get(null) ?? 0))
    let subtotal = 0
    for (let i = s.sessions.length-1; i >= 0 && subtotal < s.freeElapsed; i--) {
      const entry = s.sessions[i]
      if (entry.taskId === null) subtotal += entry.end-entry.start
    }
    check(subtotal === s.freeElapsed, '自由专注时长与记录不一致')
  }
  if (s.focus !== null) {
    check(validTime(s.focus.since) && s.focus.since >= end)
    const revision = s.focus.startedRevision
    if (revision !== undefined) check(Number.isSafeInteger(revision) && revision > 0 && revision <= s.revision)
    if (s.focus.taskId === null) check(s.freeElapsed !== undefined)
    else {
      const active = tasks.get(s.focus.taskId)
      check(active && (active.kind === 'todo' ? active.stage === 'todo' : ['skim', 'deep'].includes(active.stage)))
    }
  }
  for (const r of s.results) {
    assertText(r.title)
    check(['annotation', 'note'].includes(r.kind) && validTime(r.createdAt))
    check(paperIds.has(r.paperId) && (r.taskId === undefined || tasks.get(r.taskId)?.paperId === r.paperId))
  }
}

import type { Command, State, Store } from './contract'
import { fields, focusCache, recoveryTime, storageSchema, validateSnapshot, workspaceName } from './local-format'
import type { LocalBackup, FocusCache } from './local-format'
import { commit, initialize, readState } from './database'
import type { Connection } from './database'
import { copy, emptyState, transition } from './domain'
import { assertState, check } from './validation'

interface Environment {
  ChromeUtils: { importESModule(path: string): { Sqlite: { openConnection(options: {path: string}): Promise<Connection> } } }
  IOUtils: {
    exists(path: string): Promise<boolean>
    makeDirectory(path: string, options?: { ignoreExisting: boolean }): Promise<unknown>
    getChildren(path: string): Promise<string[]>
    readUTF8(path: string): Promise<string>
    writeUTF8(path: string, value: string, options: { tmpPath: string; flush: boolean }): Promise<unknown>
    remove(path: string, options: { ignoreAbsent: boolean }): Promise<unknown>
    stat(path: string): Promise<{ size: number; lastModified?: number }>
  }
  PathUtils: { join(...parts: string[]): string }
  dir: string
  schedule?(callback: () => void, delay: number): () => void
  reportCacheError?(error: unknown): void
}

function paths(env: Environment) {
  check(env.dir && env.dir.trim(), 'Zotero 数据目录不可用')
  const { PathUtils: path, IOUtils: io } = env
  const root = path.join(env.dir, 'taskflow-research')
  const marker = path.join(env.dir, 'taskflow-research.active.json')
  const manual = path.join(root, 'backup.json')
  const automatic = path.join(root, 'last-close.json')
  const cache = path.join(root, 'focus-cache.json')
  const save = (file: string, payload: LocalBackup | FocusCache | {schema: number; file: string}) =>
    io.writeUTF8(file, JSON.stringify(payload, null, 2) + '\n', { tmpPath: file + '.tmp', flush: true })
  const read = async (file: string) => JSON.parse(await io.readUTF8(file))
  const connect = (file: string): Promise<Connection> => {
    const { Sqlite } = env.ChromeUtils.importESModule('resource://gre/modules/Sqlite.sys.mjs')
    return Sqlite.openConnection({ path: path.join(root, file) })
  }
  const location = async () => {
    const entry = await read(marker)
    fields('marker',entry)
    check(entry.schema === storageSchema && typeof entry.file === 'string' &&
      workspaceName.test(entry.file), '工作台初始化记录损坏')
    const file = path.join(root, entry.file)
    check(await io.exists(file) && (await io.stat(file)).size > 0, '工作台数据库缺失或为空，请恢复备份')
    return entry.file as string
  }
  const create = async (state: State) => {
    const file = 'workspace-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2) + '.sqlite'
    check(!await io.exists(path.join(root, file)), '数据库文件已存在')
    const db = await connect(file)
    try {
      await initialize(db, state)
      await readState(db)
    } finally {
      await db.close()
    }
    // Publish a new generation only after the database is complete and closed.
    await save(marker, { schema: storageSchema, file })
    return file
  }
  return { io, root, marker, manual, automatic, cache, save, read, connect, create, location }
}

export async function restoreStore(env: Environment): Promise<void> {
  const p = paths(env)
  let latest: { savedAt: number; state: State } | undefined
  for (const file of [p.automatic, p.manual]) {
    try {
      if (!await p.io.exists(file)) continue
      const backup = await p.read(file)
      // Older schema-1 backups lacked savedAt. Normalize only that documented exception.
      fields('backup',{ savedAt: 0, ...backup })
      check(backup?.format === 'taskflow-research' && backup.schema === storageSchema, '备份格式不受支持')
      const state: State = backup.state
      validateSnapshot(state)
      assertState(state)
      // Early schema-1 backups have no timestamp. Use their filesystem modification time.
      const savedAt = backup.savedAt === undefined ? (await p.io.stat(file)).lastModified ?? 0 : backup.savedAt
      check(Number.isSafeInteger(savedAt) && savedAt >= 0 && savedAt <= 8640000000000000)
      if (!latest || savedAt > latest.savedAt || (savedAt === latest.savedAt && state.revision > latest.state.revision)) {
        latest = { savedAt, state }
      }
    } catch {
      // A damaged or unreadable snapshot must not prevent validation of its sibling.
    }
  }
  check(latest, '未找到通过校验的新版工作台备份')
  const state = latest.state
  state.focus = null
  state.revision++
  // Never modify the original file, including its WAL or journal.
  await p.create(state)
}

// Resolve and validate the previous generation immediately before switching.
// The old files remain untouched and can be selected again on startup failure.
export async function switchGeneration(env: Environment, incoming: State, before: State | null) {
  const p = paths(env)
  validateSnapshot(incoming)
  assertState(incoming)
  check(!incoming.focus)
  const next = copy(incoming)
  next.settings.notes = false
  next.settings.tags = false
  next.revision = Math.max(before?.revision ?? 0, next.revision) + 1
  assertState(next)
  if (!await p.io.exists(p.root)) await p.io.makeDirectory(p.root, { ignoreExisting: false })
  const marker = await p.io.exists(p.marker) ? await p.io.readUTF8(p.marker) : null
  if (before) {
    const file = await p.location()
    const db = await p.connect(file)
    try {
      check(!before.focus && JSON.stringify(await readState(db)) === JSON.stringify(before), 'Workspace changed')
    } finally { await db.close() }
  } else {
    // A request made while unavailable cannot replace a now-readable database.
    let readable = false
    try {
      const db = await p.connect(await p.location())
      try { await readState(db); readable = true } finally { await db.close() }
    } catch { /* The existing failed generation is retained. */ }
    check(!readable, 'Workspace is readable again')
  }
  check((await p.io.exists(p.marker) ? await p.io.readUTF8(p.marker) : null) === marker)
  await p.create(next)
  return async () => {
    if (marker === null) await p.io.remove(p.marker, { ignoreAbsent: true })
    else await p.io.writeUTF8(p.marker, marker, { tmpPath: p.marker + '.tmp', flush: true })
  }
}

export type ResearchStore = Store & {
  backup(): Promise<void>
  capture(): Promise<LocalBackup>
}
export async function openStore(env: Environment): Promise<ResearchStore> {
  const p = paths(env)
  if (!await p.io.exists(p.marker)) {
    if (await p.io.exists(p.root)) {
      check((await p.io.getChildren(p.root)).length === 0, '工作台初始化记录缺失，请恢复备份')
    } else await p.io.makeDirectory(p.root, { ignoreExisting: false })
    await p.create(emptyState())
  }
  const file = await p.location()
  const db = await p.connect(file)
  let state: State
  async function clearCache(){
    try { await p.io.remove(p.cache, { ignoreAbsent: true }) }
    catch (error) { env.reportCacheError?.(error) }
  }
  try {
    state = await readState(db)
    if (state.focus) {
      // Recover only a confirmed interval. Never charge downtime or trust foreign cache data.
      let through: number | undefined
      try {
        if (await p.io.exists(p.cache) && (await p.io.stat(p.cache)).size <= 4096) {
          through = recoveryTime(await p.read(p.cache), state, file, Date.now())
        }
      } catch (error) { env.reportCacheError?.(error) }
      const next = transition(state, { type: 'stop', id: state.focus.taskId }, through ?? state.focus.since)
      await commit(db, state, next)
      state = next
      await clearCache()
    }
  } catch (error) {
    await db.close()
    throw error
  }
  const listeners = new Set<(state: State) => void>()
  let snapshotText: string | undefined
  const snapshot = (): State => JSON.parse(snapshotText ??= JSON.stringify(state))
  let tail: Promise<void> = Promise.resolve()
  let closing: Promise<void> | undefined
  function enqueue(action: () => Promise<void>) {
    if (closing) return Promise.reject(new Error('工作台已关闭'))
    const result = tail.then(action)
    tail = result.catch(() => {})
    return result
  }
  async function verifyLocation() {
    check(await p.location() === file, '工作台数据库已更换，请重新打开')
  }
  let cancelCheckpoint: (() => void) | undefined
  function scheduleCheckpoint(){
    if (closing || !state.focus || cancelCheckpoint || !env.schedule) return
    cancelCheckpoint = env.schedule(() => {
      if (closing) return
      void enqueue(async () => {
        const record = focusCache(state, file, Date.now())
        if (!record) return
        await verifyLocation()
        const rows = await db.execute('SELECT revision FROM workspace WHERE singleton = 1')
        check(rows[0]?.getResultByName('revision') === state.revision, '数据库版本已变化，停止本次缓存写入')
        await p.save(p.cache, record)
      }).catch(error => env.reportCacheError?.(error)).finally(() => {
        cancelCheckpoint = undefined
        scheduleCheckpoint()
      })
    }, 15000)
  }
  async function apply(command: Command, at: number) {
    const next = transition(state, command, at)
    if (next === state) return
    await verifyLocation()
    await commit(db, state, next)
    const wasActive = !!state.focus
    state = next
    snapshotText = undefined
    if (state.focus) scheduleCheckpoint()
    else if (wasActive) {
      cancelCheckpoint?.()
      cancelCheckpoint = undefined
      await clearCache()
    }
    for (const listener of [...listeners]) {
      try { listener(snapshot()) } catch { /* A closed view must not invalidate a committed command. */ }
    }
  }
  async function capture(): Promise<LocalBackup> {
    await verifyLocation()
    // A stale window must not overwrite a newer backup after a conflicting write or record loss.
    const persisted = await readState(db)
    check(JSON.stringify(persisted) === JSON.stringify(state), '工作台数据已更改，保留原备份')
    // A manual backup includes the current interval, without stopping the live timer.
    const saved = state.focus ? transition(state, { type: 'stop', id: state.focus.taskId }, Date.now()) : state
    return { format: 'taskflow-research', schema: storageSchema, savedAt: Date.now(), state: copy(saved) }
  }
  async function backup(target: string) {
    await p.save(target, await capture())
  }
  return {
    snapshot,
    subscribe(listener) {
      check(!closing, '工作台已关闭')
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    dispatch(command) {
      const queued = copy(command)
      const at = Date.now()
      return enqueue(() => apply(queued, at))
    },
    async capture() {
      let result: LocalBackup | undefined
      await enqueue(async () => { result = await capture() })
      check(result)
      return result
    },
    backup: () => enqueue(() => backup(p.manual)),
    close() {
      if (!closing) {
        cancelCheckpoint?.()
        cancelCheckpoint = undefined
        const at = Date.now()
        closing = tail.then(async () => {
          try {
            if (state.focus) await apply({ type: 'stop', id: state.focus.taskId }, at)
            await backup(p.automatic)
          } finally {
            listeners.clear()
            await db.close()
          }
        })
      }
      return closing
    }
  }
}

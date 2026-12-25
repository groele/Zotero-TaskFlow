import type { Command, State, Store } from './contract'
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
    writeUTF8(path: string, value: string, options: { tmpPath: string }): Promise<unknown>
    stat(path: string): Promise<{ size: number; lastModified?: number }>
  }
  PathUtils: { join(...parts: string[]): string }
  dir: string
}

function paths(env: Environment) {
  check(env.dir && env.dir.trim(), 'Zotero 数据目录不可用')
  const { PathUtils: path, IOUtils: io } = env
  const root = path.join(env.dir, 'taskflow-research')
  const marker = path.join(env.dir, 'taskflow-research.active.json')
  const manual = path.join(root, 'backup.json')
  const automatic = path.join(root, 'last-close.json')
  const save = (file: string, payload: unknown) =>
    io.writeUTF8(file, JSON.stringify(payload), { tmpPath: file + '.tmp' })
  const read = async (file: string) => JSON.parse(await io.readUTF8(file))
  const connect = (file: string): Promise<Connection> => {
    const { Sqlite } = env.ChromeUtils.importESModule('resource://gre/modules/Sqlite.sys.mjs')
    return Sqlite.openConnection({ path: path.join(root, file) })
  }
  const location = async () => {
    const entry = await read(marker)
    check(entry?.schema === 1 && typeof entry.file === 'string' &&
      /^workspace-[a-z0-9-]+\.sqlite$/.test(entry.file), '工作台初始化记录损坏')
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
    await save(marker, { schema: 1, file })
    return file
  }
  return { io, root, marker, manual, automatic, save, read, connect, create, location }
}

export async function restoreStore(env: Environment): Promise<void> {
  const p = paths(env)
  let latest: { savedAt: number; state: State } | undefined
  for (const file of [p.automatic, p.manual]) {
    try {
      if (!await p.io.exists(file)) continue
      const backup = await p.read(file)
      check(backup?.format === 'taskflow-research' && backup.schema === 1, '备份格式不受支持')
      const state: State = backup.state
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

export async function openStore(env: Environment): Promise<Store & { backup(): Promise<void> }> {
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
  try {
    state = await readState(db)
    if (state.focus) {
      // Crash recovery: never attribute offline time to a paper.
      const next = { ...state, focus: null, revision: state.revision + 1 }
      await commit(db, state, next)
      state = next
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
  async function apply(command: Command, at: number) {
    const next = transition(state, command, at)
    if (next === state) return
    await verifyLocation()
    await commit(db, state, next)
    state = next
    snapshotText = undefined
    for (const listener of [...listeners]) {
      try { listener(snapshot()) } catch { /* A closed view must not invalidate a committed command. */ }
    }
  }
  async function backup(target: string) {
    await verifyLocation()
    // A stale window must not overwrite a newer backup after a conflicting write or record loss.
    const persisted = await readState(db)
    check(JSON.stringify(persisted) === JSON.stringify(state), '工作台数据已更改，保留原备份')
    // A manual backup includes the current interval, without stopping the live timer.
    const saved = state.focus ? transition(state, { type: 'stop', id: state.focus.taskId }, Date.now()) : state
    await p.save(target, { format: 'taskflow-research', schema: 1, savedAt: Date.now(), state: saved })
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
    backup: () => enqueue(() => backup(p.manual)),
    close() {
      if (!closing) {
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

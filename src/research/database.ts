import type { State } from './contract'
import { fields, storageSchema as schema, validateSnapshot } from './local-format'
import { emptyState } from './domain'
import { assertState, check } from './validation'

interface Row {
  getResultByName(key: string): unknown
}
export interface Connection {
  execute(sql: string, params?: Array<string | number | null>): Promise<Row[]>
  executeTransaction<T>(fn: () => Promise<T>): Promise<T>
  close(): Promise<void>
}
const kinds = ['projects', 'papers', 'tasks', 'candidates', 'results', 'sessions'] as const
type Kind = typeof kinds[number]

function rowsOf(s: State, compare?: State) {
  const rows = new Map<string, [Kind, string, string | null]>()
  for (const kind of kinds) {
    if (s[kind] === compare?.[kind]) continue
    // Removing a project's candidates shifts the offsets of every later project. Their
    // immutable records keep their identity and do not need serialization or SQL updates.
    const retained = compare && kind === 'candidates' && compare.candidates.length !== s.candidates.length
      ? new Set<unknown>(compare.candidates) : undefined
    s[kind].forEach((record, index) => {
      if (record === compare?.[kind][index] || retained?.has(record)) return
      const identity = 'id' in record ? record.id : 'paperId' in record ? [record.projectId, record.paperId] : index
      const pair = 'projectId' in record && record.paperId ? JSON.stringify([record.projectId, record.paperId]) : null
      rows.set(JSON.stringify([kind, identity]), [kind, JSON.stringify(record), pair])
    })
  }
  return rows
}

async function verifyBase(db: Connection, before: State) {
  const rows = await db.execute('SELECT revision, (SELECT count(*) FROM records) AS records_count FROM workspace WHERE singleton = 1')
  check(rows[0]?.getResultByName('revision') === before.revision, '工作台数据已由其他实例修改，请重新打开')
  check(rows[0].getResultByName('records_count') === kinds.reduce((n, k) => n + before[k].length, 0), '工作台记录缺失，停止写入')
}

// Only changed entities cross the SQLite bridge. Grouping keeps large collection scans inexpensive.
async function write(db: Connection, before: State | null, next: State) {
  const prev = rowsOf(before ?? emptyState(), next)
  const data = rowsOf(next, before ?? undefined)
  const removed = [...prev.keys()].filter(k => !data.has(k))
  for (let i = 0; i < removed.length; i += 200) {
    const keys = removed.slice(i, i + 200)
    await db.execute('DELETE FROM records WHERE id IN (' + keys.map(() => '?').join(',') + ')', keys)
  }
  const changes = [...data].filter(([k, entry]) => prev.get(k)?.[1] !== entry[1])
  for (let i = 0; i < changes.length; i += 100) {
    const entries = changes.slice(i, i + 100)
    await db.execute('INSERT INTO records (id,kind,body,project_paper) VALUES ' +
      entries.map(() => '(?,?,?,?)').join(',') +
      ' ON CONFLICT(id) DO UPDATE SET body=excluded.body, project_paper=excluded.project_paper',
      entries.flatMap(([k, row]) => [k, ...row]))
  }
  const meta = JSON.stringify({ focus: next.focus, freeElapsed: next.freeElapsed, settings: next.settings, counts: kinds.map(k => next[k].length) })
  await db.execute('INSERT INTO workspace (singleton,revision,meta) VALUES (1,?,?) ' +
    'ON CONFLICT(singleton) DO UPDATE SET revision=excluded.revision, meta=excluded.meta', [next.revision, meta])
}

export async function initialize(db: Connection, state: State) {
  assertState(state)
  await db.executeTransaction(async () => {
    await db.execute('CREATE TABLE workspace (singleton INTEGER PRIMARY KEY CHECK (singleton=1), revision INTEGER NOT NULL, meta TEXT NOT NULL)')
    await db.execute('CREATE TABLE records (id TEXT NOT NULL PRIMARY KEY, kind TEXT NOT NULL, body TEXT NOT NULL, project_paper TEXT UNIQUE)')
    await db.execute('PRAGMA user_version = ' + schema)
    await write(db, null, state)
  })
}

export async function commit(db: Connection, before: State, next: State) {
  await db.executeTransaction(async () => {
    await verifyBase(db, before)
    await write(db, before, next)
  })
}

export async function readState(db: Connection): Promise<State> {
  const integrity = await db.execute('PRAGMA quick_check')
  check(integrity.length === 1 && integrity[0].getResultByName('quick_check') === 'ok', '数据库完整性校验失败')
  const version = await db.execute('PRAGMA user_version')
  check(version[0]?.getResultByName('user_version') === schema, '不支持的工作台数据库版本')
  const header = await db.execute('SELECT revision,meta FROM workspace WHERE singleton = 1')
  check(header.length === 1, '工作台数据头缺失')
  const meta = JSON.parse(String(header[0].getResultByName('meta')))
  fields('meta',meta)
  check(Array.isArray(meta.counts) && meta.counts.length === kinds.length)
  const state = emptyState()
  state.revision = Number(header[0].getResultByName('revision'))
  state.focus = meta.focus
  state.settings = meta.settings
  if (meta.freeElapsed !== undefined) state.freeElapsed = meta.freeElapsed
  const records = await db.execute('SELECT id,kind,body,project_paper FROM records ORDER BY rowid')
  for (const row of records) {
    const kind = row.getResultByName('kind') as Kind
    check(kinds.includes(kind))
    state[kind].push(JSON.parse(String(row.getResultByName('body'))))
  }
  check(kinds.every((key, i) => state[key].length === meta.counts[i]), '工作台记录缺失')
  validateSnapshot(state)
  assertState(state)
  const expected = rowsOf(state)
  for (const row of records) {
    const entry = expected.get(String(row.getResultByName('id')))
    check(entry && entry[0] === row.getResultByName('kind') && entry[2] === row.getResultByName('project_paper') &&
      entry[1] === row.getResultByName('body'), '工作台数据索引不一致')
  }
  return state
}

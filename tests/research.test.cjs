const { test } = require('node:test')
const assert = require('node:assert/strict')
const { DatabaseSync } = require('node:sqlite')
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const esbuild = require('esbuild')

function bundle(file) {
  const code = esbuild.buildSync({
    entryPoints: [path.join(__dirname, '../src/research', file + '.ts')],
    bundle: true, platform: 'node', format: 'cjs', write: false
  }).outputFiles[0].text
  const mod = { exports: {} }
  new Function('module', 'exports', code)(mod, mod.exports)
  return mod.exports
}

const { openStore, restoreStore } = bundle('store')
const { transition, emptyState } = bundle('domain')
const paper = { id: '1:K', title: 'A study', year: '2025', author: 'Zhao' }
const other = { ...paper, id: '2:K', title: 'Group copy' }
const result = { id: '1:NOTE', kind: 'note', title: 'Key finding', paperId: paper.id, createdAt: 150 }
const project = { type: 'project', name: 'Review', collections: ['1:C','1:D'] }
const create = { type: 'create', title: 'Read', projectId: '' }
function commands() {
  let state = emptyState()
  return (cmd, at = 100) => (state = transition(state, cmd, at))
}

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'taskflow-research-'))
  const marker = path.join(dir, 'taskflow-research.active.json')
  const root = path.join(dir, 'taskflow-research')
  const filename = () => path.join(root, JSON.parse(fs.readFileSync(marker, 'utf8')).file)
  const connections = new Set()
  t.after(() => {
    for (const db of connections) db.close()
    fs.rmSync(dir, { recursive: true, force: true })
  })
  const faults = { commit: false, marker: false }
  const Sqlite = {
    async openConnection({ path: file }) {
      const db = new DatabaseSync(file)
      connections.add(db)
      return {
        async execute(sql, args = []) {
          return db.prepare(sql).all(...args).map(row => ({ getResultByName: key => row[key] }))
        },
        async executeTransaction(run) {
          db.exec('BEGIN')
          try {
            const value = await run()
            if (faults.commit) throw Error('write failed')
            db.exec('COMMIT')
            return value
          } catch (e) { db.exec('ROLLBACK'); throw e }
        },
        async close() { db.close(); connections.delete(db) }
      }
    }
  }
  const env = {
    dir, PathUtils: path,
    ChromeUtils: { importESModule(name) { assert.equal(name, 'resource://gre/modules/Sqlite.sys.mjs'); return { Sqlite } } },
    IOUtils: {
      remove: p => fs.rmSync(p,{force:true}),
      exists: fs.existsSync, stat(file) {
        const { size, mtimeMs } = fs.statSync(file)
        return { size, lastModified: Math.trunc(mtimeMs) }
      },
      getChildren: fs.readdirSync, makeDirectory: p => fs.mkdirSync(p),
      readUTF8: p => fs.readFileSync(p, 'utf8'),
      writeUTF8(p, value, { tmpPath }) {
        if (p === marker && faults.marker) throw Error('marker failed')
        fs.writeFileSync(tmpPath, value)
        fs.renameSync(tmpPath, p)
      }
    }
  }
  return { env, root, filename, marker, faults, connections }
}

test('SQLite queue merges individual checks, rejects stale edits and preserves completion after reopening',async t=>{
 const {env}=fixture(t)
 const store=await openStore(env)
 await store.dispatch({...create,stage:'deep'})
 const task=store.snapshot().tasks[0]
 const step=index=>({type:'step',id:task.id,profile:task.profile,index,title:task.steps[index].title,done:true})
 await Promise.all([store.dispatch(step(1)),store.dispatch(step(0))])
 const afterChecks=store.snapshot()
 assert.deepEqual(afterChecks.tasks[0].steps.map(s=>s.done),[true,true,false])
 await store.dispatch(step(0))
 assert.deepEqual(store.snapshot(),afterChecks)
 const stale=afterChecks.tasks[0]
 const results=await Promise.allSettled([
  store.dispatch({type:'edit',id:task.id,changes:{stage:'done'}}),
  store.dispatch({type:'edit',id:task.id,expected:{task:stale},changes:{title:'late',stage:'deep'}}),
  store.dispatch({type:'edit',id:task.id,expected:{stage:'deep',planned:''},changes:{planned:'2031-05-04'}}),
  store.dispatch(step(2))
 ])
 assert.deepEqual(results.map(x=>x.status),['fulfilled','rejected','rejected','rejected'])
 assert.deepEqual(results.slice(1).map(x=>x.reason.taskFlowConflict),['editor','action','step'])
 const saved=store.snapshot()
 assert.equal(saved.revision,afterChecks.revision+1)
 assert.equal(saved.tasks[0].stage,'done')
 assert.equal(saved.tasks[0].title,task.title)
 assert.equal(saved.tasks[0].planned,'')
 assert.deepEqual(saved.tasks[0].steps,stale.steps)
 await store.close()
 const reopened=await openStore(env)
 assert.deepEqual(reopened.snapshot(),saved)
 await reopened.close()
})

test('edit guards allow unrelated changes and reject concurrent project edits without losing links',()=>{
 const apply=commands()
 const p=apply(project).projects[0]
 const task=apply({...create,projectId:p.id,stage:'deep'}).tasks[0]
 apply({type:'scan',projectId:p.id,papers:[paper],initial:true})
 const renamed=apply({type:'project',id:p.id,expected:p,collections:p.collections,name:'Updated'})
 assert.equal(renamed.projects[0].pendingCollections,undefined)
 assert.throws(()=>apply({type:'project',id:p.id,expected:p,collections:[],name:'Old draft'}),/项目已更改/)
 apply({type:'start',id:task.id},120)
 apply({type:'stop',id:task.id},350)
 const result=apply({type:'edit',id:task.id,expected:{task},changes:{title:'Title saved'}},365)
 assert.equal(result.tasks[0].elapsed,230)
 assert.equal(result.tasks[0].title,'Title saved')
 assert.deepEqual(result.projects[0].collections,p.collections)
 assert.equal(result.projects[0].name,'Updated')
})

test('candidate union, fresh vs baseline, cross-project independence, removals and re-entry', () => {
  const apply = commands()
  const a = apply(project).projects[0].id
  const b = apply({ ...project, name: 'Experiment' }).projects[1].id
  const scan = (projectId, papers, initial = false) => apply({ type: 'scan', projectId, papers, initial })
  const first = scan(a, [paper, paper], true)
  assert.equal(first.tasks.length, 0)
  assert.equal(first.candidates.length, 1)
  assert.equal(scan(a, [paper]), first)
  assert.deepEqual(scan(a, [paper, other]).candidates.map(c => c.fresh), [false, true])
  apply({ type: 'ignore', projectId: a, paperIds: [other.id] })
  assert.ok(scan(a, [paper, other]).candidates[1].ignored)
  scan(b, [paper], true)
  assert.equal(scan(a, [paper]).candidates.length, 2)
  const admit = projectId => apply({ type: 'admit', projectId, paperIds: [paper.id, paper.id] })
  assert.equal(admit(a).tasks.length, 1)
  assert.throws(() => admit(a), /本项目未处理/)
  const both = admit(b)
  assert.equal(both.papers.length, 2)
  assert.equal(both.tasks.length, 2)
  assert.notEqual(both.tasks[0].id, both.tasks[1].id)
  apply({ type: 'edit', id: both.tasks[0].id, changes: { stage: 'done' } })
  scan(a, [])
  assert.equal(scan(a, [paper]).candidates.length, 0)
  const missing = apply({ type: 'paper', paper: { ...paper, missing: true } })
  assert.deepEqual(missing.tasks.map(t => t.stage), ['done', 'todo'])
  assert.ok(missing.papers[0].missing)
})

test('focus switching is exclusive and idempotent; finishing settles exactly once', () => {
  const apply = commands()
  const a = apply(create).tasks[0].id
  const b = apply(create).tasks[1].id
  const one = apply({ type: 'start', id: a }, 1000)
  assert.equal(one.tasks[0].stage, 'skim')
  assert.equal(apply({ type: 'start', id: a }, 2000), one)
  const switched = apply({ type: 'start', id: b }, 1201000)
  assert.equal(switched.tasks[0].elapsed, 1200000)
  assert.equal(apply({ type: 'stop', id: a }, 1202000), switched)
  const complete = { type: 'edit', id: b, changes: { stage: 'done' } }
  const done = apply(complete, 1203000)
  assert.equal(done.focus, null)
  assert.equal(done.tasks[1].elapsed, 2000)
  assert.equal(done.sessions.length, 2)
  assert.equal(apply(complete, 1204000), done)
  assert.throws(() => apply({ type: 'start', id: b }))
  assert.equal(apply({ type: 'edit', id: b, changes: { stage: 'skim' } }).tasks[1].completedAt, undefined)
})

test('scheduling never moves the deadline or duplicates records, and templates stay optional', () => {
  const apply = commands()
  const id = apply({ ...create, planned: '2024-02-29', due: '2024-03-01' }).tasks[0].id
  const edit = changes => apply({ type: 'edit', id, changes })
  assert.throws(() => edit({ planned: '2025-02-29' }))
  assert.throws(() => edit({ title: '   ' }))
  assert.throws(() => edit({ stage: 'blocked' }))
  assert.equal(edit({ planned: '' }).tasks[0].due, '2024-03-01')
  for (const profile of ['general', 'theory', 'experiment', 'review', 'algorithm']) {
    assert.ok(edit({ stage: 'deep', profile }).tasks[0].steps.length >= 3)
  }
  const s = edit({ stage: 'done', planned: '2026-01-01' })
  assert.equal(s.tasks.length, 1)
  assert.equal(s.tasks[0].steps[0].done, false)
})

test('shared result history, explicit reassignment and delayed events do not count twice', () => {
  const apply = commands()
  const a = apply({ ...create, paper }).tasks[0].id
  const pid = apply(project).projects[0].id
  const b = apply({ ...create, projectId: pid, paper }).tasks[1].id
  const c = apply({ ...create, paper: other }).tasks[2].id
  apply({ type: 'start', id: a })
  assert.equal(apply({ type: 'result', result }).results[0].taskId, a)
  apply({ type: 'assign', resultId: result.id, taskId: b })
  assert.throws(() => apply({ type: 'assign', resultId: result.id, taskId: c }))
  const history = apply({ type: 'history', results: [result, { ...result, id: 'hist', taskId: a }] })
  assert.deepEqual(history.results.map(r => r.taskId), [b, undefined])
  assert.equal(apply({ type: 'result', result: { ...result, id: 'late', taskId: b } }).results[2].taskId, undefined)
  assert.equal(apply({ type: 'assign', resultId: result.id }).results[0].taskId, undefined)
  assert.equal(apply({ type: 'result', result }).results[0].taskId, undefined)
  assert.equal(apply({ type: 'result', result: { ...result, id: 'past' }, historical: true }).results[3].taskId, undefined)
})

test('real SQLite, isolated fresh install, serialized detached notifications, rollback and reopen', async t => {
  const { env, filename, faults, connections } = fixture(t)
  const legacy = path.join(env.dir, 'taskflow-data.json')
  fs.writeFileSync(legacy, 'legacy untouched')
  const store = await openStore(env)
  assert.deepEqual(store.snapshot(), emptyState())
  const seen = []
  store.subscribe(() => { throw Error('detached view') })
  const unsubscribe = store.subscribe(s => { seen.push(s.revision); s.tasks.length = 0 })
  const payload = { ...create, title: 'First' }
  const first = store.dispatch(payload)
  payload.title = 'changed outside'
  await Promise.all([first, store.dispatch(create)])
  assert.equal(store.snapshot().tasks[0].title, 'First')
  assert.deepEqual(seen, [1, 2])
  unsubscribe()
  const [a,b] = store.snapshot().tasks
  await store.dispatch({ type: 'start', id: a.id })
  const before = store.snapshot()
  faults.commit = true
  await assert.rejects(store.dispatch({ type: 'start', id: b.id }), /write failed/)
  assert.deepEqual(store.snapshot(), before)
  faults.commit = false
  await store.dispatch({ type: 'settings', notes: true, tags: false })
  await Promise.all([store.close(), store.close()])
  assert.equal(connections.size, 0)
  await assert.rejects(store.dispatch(create))
  assert.equal(fs.readFileSync(legacy, 'utf8'), 'legacy untouched')
  assert.ok(fs.statSync(filename()).size > 0)
  const reopened = await openStore(env)
  assert.deepEqual(reopened.snapshot(), store.snapshot())
  assert.deepEqual(seen, [1,2])
  assert.equal(reopened.snapshot().focus, null)
  await reopened.close()
})

test('bulk collection persistence uses unique project/paper rows and stable associations', async t => {
  const { env } = fixture(t)
  const s = await openStore(env)
  await s.dispatch(project)
  const projectId = s.snapshot().projects[0].id
  const papers = Array.from({ length: 350 }, (_, i) => ({ ...paper, id: '1:' + i }))
  await s.dispatch({ type: 'scan', initial: true, projectId, papers })
  await s.dispatch({ type: 'admit', projectId, paperIds: papers.slice(0,250).map(p => p.id) })
  await s.dispatch({ type: 'scan', initial: false, projectId, papers })
  assert.equal(s.snapshot().revision, 3)
  assert.equal(s.snapshot().candidates.length, 100)
  await s.close()
  const next = await openStore(env)
  assert.deepEqual(next.snapshot(), s.snapshot())
  await next.close()
})

test('corruption and invalid backups fail closed; restore retains corrupt file and atomic pointer', async t => {
  const { env, filename, root, faults, connections } = fixture(t)
  const s = await openStore(env)
  await s.dispatch(create)
  await s.backup()
  await s.dispatch(create)
  await s.close()
  const original = filename()
  fs.writeFileSync(original, 'broken')
  await assert.rejects(openStore(env))
  assert.equal(connections.size, 0)
  const backup = path.join(root, 'backup.json')
  const good = fs.readFileSync(backup, 'utf8')
  const invalid = JSON.parse(good)
  invalid.state.tasks[0].elapsed = 500
  fs.writeFileSync(backup, JSON.stringify(invalid))
  fs.writeFileSync(path.join(root, 'last-close.json'), '{')
  await assert.rejects(restoreStore(env))
  assert.equal(filename(), original)
  fs.writeFileSync(backup, good)
  faults.marker = true
  await assert.rejects(restoreStore(env))
  assert.equal(filename(), original)
  faults.marker = false
  await restoreStore(env)
  assert.notEqual(filename(), original)
  assert.equal(fs.readFileSync(original, 'utf8'), 'broken')
  const restored = await openStore(env)
  assert.equal(restored.snapshot().tasks.length, 1)
  await restored.close()
})

test('latest valid snapshot wins by save time, with revision as a tie breaker', async t => {
  const { env, root } = fixture(t)
  const clock = t.mock.method(Date, 'now', () => 1000)
  const store = await openStore(env)
  await store.dispatch(create)
  await store.backup()
  await store.dispatch(create)
  clock.mock.mockImplementation(() => 2000)
  await store.close()
  const manual = path.join(root, 'backup.json')
  const automatic = path.join(root, 'last-close.json')
  const first = JSON.parse(fs.readFileSync(manual, 'utf8'))
  const last = JSON.parse(fs.readFileSync(automatic, 'utf8'))
  assert.equal(first.savedAt, 1000)
  assert.equal(last.savedAt, 2000)
  async function verify(count) {
    await restoreStore(env)
    const restored = await openStore(env)
    assert.equal(restored.snapshot().tasks.length, count)
    await restored.close()
  }
  await verify(2)
  fs.writeFileSync(automatic, JSON.stringify(last))
  fs.writeFileSync(manual, JSON.stringify({ ...first, savedAt: 2000 }))
  await verify(2)
  fs.writeFileSync(automatic, JSON.stringify(last))
  fs.writeFileSync(manual, JSON.stringify({ ...first, savedAt: 3000 }))
  await verify(1)
  first.savedAt = 4000
  first.state.tasks[0].stage = 'invalid'
  fs.writeFileSync(manual, JSON.stringify(first))
  fs.writeFileSync(automatic, JSON.stringify(last))
  await verify(2)
})

test('schema-1 backups without savedAt use file modification time', async t => {
  const { env, root } = fixture(t)
  const s = await openStore(env)
  await s.dispatch(create)
  await s.backup()
  await s.dispatch(create)
  await s.close()
  for (const [name, seconds] of [['backup.json', 1700000000], ['last-close.json', 1700000123]]) {
    const file = path.join(root, name)
    const backup = JSON.parse(fs.readFileSync(file, 'utf8'))
    delete backup.savedAt
    fs.writeFileSync(file, JSON.stringify(backup))
    fs.utimesSync(file, seconds, seconds)
  }
  await restoreStore(env)
  const recovered = await openStore(env)
  assert.equal(recovered.snapshot().tasks.length, 2)
  await recovered.close()
})

test('missing marker or database, automatic recovery, and disappearing root are not a new install', async t => {
  const { env, marker, root, filename } = fixture(t)
  const s = await openStore(env)
  await s.dispatch(create)
  await s.close()
  fs.unlinkSync(filename())
  await assert.rejects(openStore(env))
  fs.unlinkSync(marker)
  await assert.rejects(openStore(env))
  await restoreStore(env)
  const restored = await openStore(env)
  assert.equal(restored.snapshot().tasks.length, 1)
  await restored.close()
  fs.renameSync(root, root + '-hidden')
  await assert.rejects(openStore(env))
  assert.equal(fs.existsSync(root), false)
})

test('normal shutdown settles once, while interrupted focus is not charged as offline time', async t => {
  const { env, connections } = fixture(t)
  const clock = t.mock.method(Date, 'now', () => 1000)
  const first = await openStore(env)
  await first.dispatch(create)
  const id = first.snapshot().tasks[0].id
  await first.dispatch({ type: 'start', id })
  clock.mock.mockImplementation(() => 61000)
  await Promise.all([first.close(), first.close()])
  const second = await openStore(env)
  assert.equal(second.snapshot().tasks[0].elapsed, 60000)
  assert.equal(second.snapshot().sessions.length, 1)
  await second.dispatch({ type: 'start', id })
  for (const db of connections) db.close()
  connections.clear()
  clock.mock.mockImplementation(() => 86400000)
  const third = await openStore(env)
  assert.equal(third.snapshot().focus, null)
  assert.equal(third.snapshot().tasks[0].elapsed, 60000)
  await third.close()
})

test('metadata loss or row loss blocks startup instead of rebuilding an empty database', async t => {
  const { env, filename } = fixture(t)
  const store = await openStore(env)
  await store.dispatch(create)
  await store.close()
  const db = new DatabaseSync(filename())
  db.exec("DELETE FROM records WHERE kind='tasks'")
  db.close()
  await assert.rejects(openStore(env), /记录缺失/)
  await restoreStore(env)
  const recovered = await openStore(env)
  assert.equal(recovered.snapshot().tasks.length, 1)
  await recovered.close()
})

test('1000 linked papers: scan, admit, repeated unchanged refresh and single task edits', async t => {
  const { env } = fixture(t)
  const store = await openStore(env)
  await store.dispatch(project)
  const projectId = store.snapshot().projects[0].id
  const papers = Array.from({ length: 1000 }, (_, i) => ({ ...paper, id: '1:KEY' + i, title: 'Optical response of layered semiconductors – sample ' + i }))
  const scan = { type: 'scan', projectId, initial: true, papers }
  const revisions = []
  for (let i = 0; i < 3; i++) store.subscribe(s => { if (i === 0) revisions.push(s.revision) })
  const start = performance.now()
  await store.dispatch(scan)
  const scanned = performance.now()
  await store.dispatch({ type: 'admit', projectId, paperIds: papers.map(p => p.id) })
  const admitted = performance.now()
  for (let i = 0; i < 10; i++) await store.dispatch(scan)
  const refreshed = performance.now()
  const { tasks } = store.snapshot()
  assert.equal(tasks.length, 1000)
  for (let i = 0; i < 10; i++) await store.dispatch({ type: 'edit', id: tasks[i].id, changes: { important: true } })
  const edited = performance.now()
  assert.equal(revisions.length, 12)
  t.diagnostic(JSON.stringify({ scanMs: scanned-start, admitMs: admitted-scanned, meanRefreshMs: (refreshed-admitted)/10, meanEditMs: (edited-refreshed)/10 }))
  await store.close()
})

test('candidate restore and admission preserve the old revision and plan one task for today', async t => {
  const { env } = fixture(t)
  const store = await openStore(env)
  await store.dispatch(project)
  const projectId = store.snapshot().projects[0].id
  const selected = { projectId, paperIds: [paper.id] }
  await store.dispatch({ type: 'scan', projectId, papers: [paper, other], initial: false })
  await store.dispatch({ type: 'ignore', ...selected })
  const ignored = store.snapshot()
  const restored = transition(ignored, { type: 'restore', ...selected }, 1234)
  assert.equal(ignored.candidates[0].ignored, true)
  assert.equal(restored.candidates[0].ignored, false)
  await store.dispatch({ type: 'restore', ...selected })
  await assert.rejects(store.dispatch({ type: 'admit', ...selected, planned: '2026-02-30' }))
  assert.deepEqual(store.snapshot(), restored)
  await store.dispatch({ type: 'admit', ...selected, planned: '2026-02-28' })
  const admitted = store.snapshot()
  assert.equal(admitted.tasks[0].planned, '2026-02-28')
  assert.equal(admitted.tasks[0].due, '')
  assert.deepEqual(admitted.candidates.map(c => c.paperId), [other.id])
  await store.dispatch({ type: 'history', results: [result, { ...result, id: 'second' }] })
  await store.dispatch({ type: 'assign', resultId: 'second', taskId: admitted.tasks[0].id })
  await store.dispatch({ type: 'assign', resultId: result.id, taskId: admitted.tasks[0].id })
  await store.dispatch({ type: 'history', removeIds: [result.id], results: [result] })
  assert.equal(store.snapshot().results[0].taskId, undefined)
  await store.backup()
  await store.dispatch({ type: 'history', removeIds: [result.id], results: [{ ...result, id: 'second', title: 'Updated' }] })
  await store.close()
  const next = await openStore(env)
  const state = next.snapshot()
  assert.deepEqual(state.results, [{ ...result, id: 'second', title: 'Updated', taskId: admitted.tasks[0].id }])
  assert.deepEqual(state.candidates, admitted.candidates)
  await next.close()
})

test('a failed write leaves every shared branch intact and a retry persists cleanly', async t => {
  const { env, faults } = fixture(t)
  const store = await openStore(env)
  await store.dispatch(project)
  const projectId = store.snapshot().projects[0].id
  await store.dispatch({ type: 'scan', projectId, initial: true, papers: [paper, other] })
  await store.dispatch({ type: 'admit', projectId, paperIds: [paper.id] })
  await store.dispatch({ type: 'history', results: [result] })
  const before = store.snapshot()
  const id = before.tasks[0].id
  faults.commit = true
  for (const cmd of [
    { type: 'ignore', projectId, paperIds: [other.id] },
    { type: 'project', id: projectId, name: 'Changed', collections: [] },
    { type: 'assign', resultId: result.id, taskId: id },
    { type: 'start', id },
    { type: 'history', results: [{ ...result, title: 'Changed' }] },
    { type: 'edit', id, changes: { stage: 'deep' } }
  ]) {
    await assert.rejects(store.dispatch(cmd), /write failed/)
    assert.deepEqual(store.snapshot(), before)
  }
  faults.commit = false
  await store.dispatch({ type: 'settings', notes: false, tags: true })
  assert.deepEqual(store.snapshot(), { ...before, revision: before.revision + 1, settings: { notes: false, tags: true } })
  await store.close()
})

test('stale writers cannot replace the latest automatic or manual backup', async t => {
  const { env, root } = fixture(t)
  const stale = await openStore(env)
  const latest = await openStore(env)
  await latest.dispatch(create)
  await latest.backup()
  await latest.close()
  const snapshots = () => ['backup.json', 'last-close.json'].map(name => fs.readFileSync(path.join(root, name), 'utf8'))
  const good = snapshots()
  await assert.rejects(stale.dispatch(create), /其他实例/)
  await assert.rejects(stale.backup(), /保留原备份/)
  await assert.rejects(stale.close(), /保留原备份/)
  assert.deepEqual(snapshots(), good)
})

test('record loss while the store is active blocks subsequent writes and backups', async t => {
  const { env, filename } = fixture(t)
  const store = await openStore(env)
  await store.dispatch(create)
  await store.backup()
  const db = new DatabaseSync(filename())
  db.exec('DELETE FROM records')
  db.close()
  await assert.rejects(store.dispatch(create), /记录缺失/)
  await assert.rejects(store.close(), /记录缺失/)
  await restoreStore(env)
  const restored = await openStore(env)
  assert.equal(restored.snapshot().tasks.length, 1)
  await restored.close()
})

test('a backward clock adjustment during a focus switch never charges overlapping time', () => {
  const apply = commands()
  const a = apply(create).tasks[0].id
  const b = apply(create).tasks[1].id
  apply({ type: 'start', id: a }, 1000)
  apply({ type: 'stop', id: a }, 3000)
  apply({ type: 'start', id: a }, 3100)
  apply({ type: 'start', id: b }, 2000)
  const after = apply({ type: 'stop', id: b }, 4100)
  assert.deepEqual(after.tasks.map(t => t.elapsed), [2000, 1000])
  assert.deepEqual(after.sessions.map(s => [s.start, s.end]), [[1000, 3000], [3100, 4100]])
})

test('pending baselines survive interrupted scans; outdated collection snapshots are ignored', async t => {
  const { env, faults } = fixture(t)
  const first = await openStore(env)
  await first.dispatch(project)
  const id = first.snapshot().projects[0].id
  assert.deepEqual(first.snapshot().projects[0].pendingCollections, project.collections)
  await first.dispatch({ ...project, id, collections: ['1:D', '1:E'] })
  await first.dispatch({ ...project, id, name: 'Renamed', collections: ['1:E', '1:D'] })
  const pending = first.snapshot()
  assert.deepEqual(pending.projects[0].pendingCollections, ['1:D', '1:E'])
  const scan = { type: 'scan', projectId: id, papers: [paper, other], initial: false,
    expectedCollections: ['1:E', '1:D'], baselineIds: [other.id] }
  await first.dispatch({ ...scan, expectedCollections: project.collections })
  assert.deepEqual(first.snapshot(), pending)
  faults.commit = true
  await assert.rejects(first.dispatch(scan), /write failed/)
  faults.commit = false
  await first.close()
  const second = await openStore(env)
  assert.deepEqual(second.snapshot(), pending)
  await second.dispatch(scan)
  const scanned = second.snapshot()
  assert.deepEqual(scanned.candidates.map(c => c.fresh), [true, false])
  assert.equal(scanned.projects[0].pendingCollections, undefined)
  await second.dispatch({ ...project, id, name: 'Again', collections: ['1:E', '1:D'] })
  assert.equal(second.snapshot().projects[0].pendingCollections, undefined)
  await second.dispatch({ ...project, id, collections: ['1:D', '1:E', '1:F'] })
  assert.deepEqual(second.snapshot().projects[0].pendingCollections, ['1:F'])
  await second.dispatch({ ...scan, expectedCollections: ['1:D', '1:E', '1:F'], baselineIds: [] })
  assert.equal(second.snapshot().projects[0].pendingCollections, undefined)
  assert.deepEqual(second.snapshot().candidates, scanned.candidates)
  await second.close()
  const third = await openStore(env)
  assert.deepEqual(third.snapshot(), second.snapshot())
  await third.close()
})

test('empty initial scan clears pending; historical projects without pending stay initialized', () => {
  const apply = commands()
  const projectId = apply(project).projects[0].id
  const empty = apply({ type: 'scan', projectId, initial: true, papers: [], baselineIds: [] })
  assert.equal(empty.projects[0].pendingCollections, undefined)
  assert.equal(apply({ ...project, id: projectId }), empty)
  const added = apply({ type: 'scan', projectId, papers: [paper], initial: true, baselineIds: [] })
  assert.ok(added.candidates[0].fresh)
})

test('mixed stale candidate selections reject the whole project instead of reporting partial success', async t => {
  const { env } = fixture(t)
  const s = await openStore(env)
  await s.dispatch(project)
  const projectId = s.snapshot().projects[0].id
  await s.dispatch({ type: 'scan', projectId, initial: true, papers: [paper, other] })
  const batch = { projectId, paperIds: [paper.id, other.id] }
  let notifications = 0
  s.subscribe(() => { notifications++ })
  for (const type of ['admit', 'ignore', 'restore']) {
    await assert.rejects(s.dispatch({ type, projectId, paperIds: [paper.id, 'missing'] }), /未处理/)
  }
  assert.equal(notifications, 0)
  await s.dispatch({ type: 'ignore', projectId, paperIds: [paper.id] })
  for (const type of ['ignore', 'restore']) await assert.rejects(s.dispatch({ type, ...batch }), /未处理/)
  assert.deepEqual(s.snapshot().candidates.map(c => c.ignored), [true, false])
  await s.dispatch({ type: 'paper', paper: { ...other, missing: true } })
  await assert.rejects(s.dispatch({ type: 'admit', ...batch }), /失效/)
  assert.equal(s.snapshot().tasks.length, 0)
  await s.dispatch({ type: 'paper', paper: other })
  const first = s.dispatch({ type: 'admit', projectId, paperIds: [paper.id, paper.id] })
  const stale = s.dispatch({ type: 'admit', ...batch })
  await first
  await assert.rejects(stale, /未处理/)
  assert.deepEqual(s.snapshot().tasks.map(t => t.paperId), [paper.id])
  assert.deepEqual(s.snapshot().candidates.map(c => c.paperId), [other.id])
  assert.equal(notifications, 4)
  await s.close()
})

test('atomic scheduling validates every original plan date, preserves focus and can clear dates', async t => {
  const { env, faults } = fixture(t)
  const s = await openStore(env)
  await s.dispatch(project)
  const projectId = s.snapshot().projects[0].id
  await s.dispatch({ ...create, stage: 'deep', important: true, profile: 'experiment', due: '2026-12-31' })
  await s.dispatch({ ...create, projectId, planned: '2026-12-01', stage: 'skim' })
  await s.dispatch({ ...create, stage: 'done' })
  const [a,b,c] = s.snapshot().tasks
  assert.equal(a.steps.length, 4)
  assert.ok(a.important)
  await s.dispatch({ type: 'start', id: a.id })
  const before = s.snapshot()
  const item = ({ id, planned }) => ({ id, planned })
  const cmd = { type: 'schedule', items: [item(a), item(b)], planned: '2026-12-28' }
  for (const extra of [item(a), item(c), { id: b.id, planned: '' }, { id: 'gone', planned: '' }]) {
    await assert.rejects(s.dispatch({ ...cmd, items: [item(a), extra] }))
  }
  await assert.rejects(s.dispatch({ ...cmd, planned: '2026-02-30' }))
  faults.commit = true
  await assert.rejects(s.dispatch(cmd), /write failed/)
  faults.commit = false
  assert.deepEqual(s.snapshot(), before)
  const ok = s.dispatch(cmd)
  const stale = s.dispatch({ ...cmd, planned: '' })
  await ok
  await assert.rejects(stale, /未排期/)
  const scheduled = s.snapshot()
  assert.deepEqual(scheduled.focus, before.focus)
  assert.deepEqual(scheduled.tasks, [{ ...a, planned: cmd.planned }, { ...b, planned: cmd.planned }, c])
  await s.dispatch({ ...cmd, items: scheduled.tasks.slice(0, 2).map(item), planned: '' })
  assert.deepEqual(s.snapshot().tasks, [a, { ...b, planned: '' }, c])
  await s.close()
  const reopened = await openStore(env)
  assert.deepEqual(reopened.snapshot(), s.snapshot())
  await reopened.close()
})

test('three projects share 1000 papers; a failed middle admission can be retried without duplication', async t => {
  const { env, faults } = fixture(t)
  const s = await openStore(env)
  const papers = Array.from({ length: 1000 }, (_, i) => ({ ...paper, id: '1:KEY' + i }))
  const paperIds = papers.map(p => p.id)
  for (const name of ['A','B','C']) await s.dispatch({ ...project, name })
  const ids = s.snapshot().projects.map(p => p.id)
  const start = performance.now()
  for (const projectId of ids) await s.dispatch({ type: 'scan', projectId, initial: true, papers })
  const scanned = performance.now()
  const admit = projectId => s.dispatch({ type: 'admit', projectId, paperIds })
  await admit(ids[0])
  faults.commit = true
  await assert.rejects(admit(ids[1]), /write failed/)
  faults.commit = false
  const partial = s.snapshot()
  assert.equal(partial.tasks.length, 1000)
  assert.equal(partial.candidates.length, 2000)
  assert.ok(partial.tasks.every(t => t.projectId === ids[0]))
  await admit(ids[1])
  await admit(ids[2])
  const admitted = performance.now()
  const state = s.snapshot()
  assert.equal(state.papers.length, 1000)
  assert.equal(state.tasks.length, 3000)
  assert.equal(new Set(state.tasks.map(t => t.id)).size, 3000)
  assert.equal(state.candidates.length, 0)
  const items = state.tasks.map(({id, planned}) => ({id, planned}))
  const schedule = performance.now()
  await s.dispatch({ type: 'schedule', items, planned: '2026-12-28' })
  t.diagnostic(JSON.stringify({ threeScansMs: scanned-start, admissionsWithRollbackMs: admitted-scanned, schedule3000Ms: performance.now()-schedule }))
  await s.close()
  const reopened = await openStore(env)
  assert.deepEqual(reopened.snapshot(), s.snapshot())
  await reopened.close()
})

test('window choice is optional on older workspaces and independent of library writeback',()=>{
 const apply=commands()
 assert.deepEqual(apply({type:'layout',windowed:true}).settings,{notes:false,tags:false,windowed:true})
 assert.deepEqual(apply({type:'settings',notes:true,tags:true}).settings,{notes:true,tags:true,windowed:true})
 assert.deepEqual(apply({type:'layout',windowed:false}).settings,{notes:true,tags:true,windowed:false})
 assert.throws(()=>apply({type:'layout',windowed:'true'}))
})

test('free focus pauses on task switch, excludes breaks and never assigns paper results',()=>{
 const send=commands()
 const id=send({...create,paper},100).tasks[0].id
 const start={type:'start',id:null}
 const active=send(start,200)
 assert.equal(send(start,220),active)
 const linked=send({type:'result',result},250)
 assert.equal(linked.results[0].taskId,undefined)
 assert.equal(send({type:'start',id},500).freeElapsed,300)
 assert.equal(send({type:'stop',id:null},650).focus.taskId,id)
 const resumed=send(start,800)
 assert.equal(resumed.tasks[0].elapsed,300)
 const paused=send({type:'stop',id:null},1300)
 assert.equal(paused.freeElapsed,800)
 const ended=send({type:'endFree'},1500)
 assert.equal(ended.freeElapsed,undefined)
 assert.equal(ended.focus,null)
 assert.deepEqual(ended.sessions.map(s=>[s.taskId,s.start,s.end]),[[null,200,500],[id,500,800],[null,800,1300]])
 assert.equal(send(start,2000).freeElapsed,0)
 assert.equal(send({type:'endFree'},2100).sessions.at(-1).end,2100)
 assert.equal(active.sessions.length,0)
})

test('free focus persists in SQLite and manual backups without billing offline time',async t=>{
 const {env}=fixture(t)
 const clock=t.mock.method(Date,'now',()=>1000)
 const store=await openStore(env)
 await store.dispatch({type:'start',id:null})
 clock.mock.mockImplementation(()=>4000)
 await store.backup()
 assert.equal(store.snapshot().focus.since,1000)
 await store.close()
 clock.mock.mockImplementation(()=>20000)
 const reopened=await openStore(env)
 assert.equal(reopened.snapshot().focus,null)
 assert.equal(reopened.snapshot().freeElapsed,3000)
 await reopened.dispatch({type:'start',id:null})
 clock.mock.mockImplementation(()=>22000)
 await reopened.dispatch({type:'endFree'})
 await reopened.close()
 const last=await openStore(env)
 assert.equal(last.snapshot().freeElapsed,undefined)
 assert.equal(last.snapshot().tasks.length,0)
 assert.deepEqual(last.snapshot().sessions.map(s=>s.end-s.start),[3000,2000])
 await last.close()
})

function localTimer(t){
 const f=fixture(t)
 const clock=t.mock.method(Date,'now',()=>1000)
 const cache=path.join(f.root,'focus-cache.json')
 const scheduled=new Set(), errors=[]
 f.env.reportCacheError=error=>errors.push(error)
 f.env.schedule=(action,delay)=>{
  assert.equal(delay,15000)
  scheduled.add(action)
  return ()=>scheduled.delete(action)
 }
 const tick=async time=>{
  clock.mock.mockImplementation(()=>time)
  assert.equal(scheduled.size,1)
  const [action]=scheduled
  scheduled.delete(action)
  action()
  await new Promise(resolve=>setImmediate(resolve))
 }
 const crash=()=>{
  scheduled.clear()
  for(const db of f.connections)db.close()
  f.connections.clear()
  clock.mock.mockImplementation(()=>80000)
 }
 return {...f,cache,tick,crash,scheduled,errors}
}
test('a small checkpoint recovers only confirmed local time and cannot replay after restart',async t=>{
 const {env,cache,tick,crash,scheduled,filename}=localTimer(t)
 const store=await openStore(env)
 assert.equal(scheduled.size,0)
 await store.dispatch({type:'start',id:null})
 const before=store.snapshot()
 await tick(16000)
 assert.deepEqual(store.snapshot(),before)
 const text=fs.readFileSync(cache,'utf8')
 assert.deepEqual(JSON.parse(text),{format:'taskflow-focus-cache',schema:1,database:path.basename(filename()),startedRevision:1,taskId:null,since:1000,through:16000})
 await store.dispatch({...create,title:'confidential'})
 assert.doesNotMatch(text,/confidential|title|notes/)
 crash()
 const next=await openStore(env)
 assert.equal(next.snapshot().freeElapsed,15000)
 assert.equal(next.snapshot().focus,null)
 assert.equal(next.snapshot().sessions.length,1)
 assert.equal(fs.existsSync(cache),false)
 await next.close()
 fs.writeFileSync(cache,text)
 const final=await openStore(env)
 assert.equal(final.snapshot().sessions.length,1)
 await final.close()
})

test('checkpoint updates for task focus serialize after failed writes and never double-bill',async t=>{
 const {env,cache,tick,crash,errors}=localTimer(t)
 const store=await openStore(env)
 await store.dispatch(create)
 const id=store.snapshot().tasks[0].id
 await store.dispatch({type:'start',id})
 const write=env.IOUtils.writeUTF8
 env.IOUtils.writeUTF8=()=>{throw Error('full')}
 await tick(16000)
 assert.equal(errors.length,1)
 assert.equal(fs.existsSync(cache),false)
 env.IOUtils.writeUTF8=write
 await tick(31000)
 crash()
 const next=await openStore(env)
 assert.equal(next.snapshot().tasks[0].elapsed,30000)
 assert.deepEqual(next.snapshot().sessions,[{taskId:id,start:1000,end:31000}])
 await next.close()
})

test('foreign, invalid, future or mismatched cache records never affect stored time',async t=>{
 const clock=t.mock.method(Date,'now',()=>1000)
 for(const mutate of [
  ()=>'{',()=> 'x'.repeat(4100),
  ...[{database:'other'},{startedRevision:100},{taskId:'unknown'},{through:90000},{since:900},{schema:2},{title:'extra'}]
   .map(fields=>c=>JSON.stringify({...c,...fields}))
 ]){
  const f=fixture(t)
  clock.mock.mockImplementation(()=>1000)
  const store=await openStore(f.env)
  await store.dispatch({type:'start',id:null})
  const cache=path.join(f.root,'focus-cache.json')
  const focus=store.snapshot().focus
  const record={format:'taskflow-focus-cache',schema:1,database:path.basename(f.filename()),...focus,through:16000}
  clock.mock.mockImplementation(()=>80000)
  fs.writeFileSync(cache,mutate(record))
  for(const db of f.connections)db.close()
  f.connections.clear()
  const next=await openStore(f.env)
  assert.equal(next.snapshot().sessions.length,0)
  assert.equal(next.snapshot().freeElapsed,0)
  await next.close()
 }
})

test('unknown fields and overlapping session records are rejected before restore',async t=>{
 const {env,root,filename}=fixture(t)
 const store=await openStore(env)
 await store.dispatch(create)
 await store.close()
 const previous=filename()
 const auto=path.join(root,'last-close.json')
 const data=JSON.parse(fs.readFileSync(auto,'utf8'))
 data.state.tasks[0].badKey='unexpected'
 fs.writeFileSync(auto,JSON.stringify(data))
 await assert.rejects(restoreStore(env))
 delete data.state.tasks[0].badKey
 data.state.sessions=[{taskId:null,start:10,end:20},{taskId:null,start:19,end:30}]
 fs.writeFileSync(auto,JSON.stringify(data))
 await assert.rejects(restoreStore(env))
 assert.equal(filename(),previous)
})

test('independent backup capture uses committed state, includes focus only in the copy',async t=>{
  const f=fixture(t)
  const s=await openStore(f.env)
  await s.dispatch({type:'todo',title:'Sample',planned:''})
  const id=s.snapshot().tasks[0].id
  await s.dispatch({type:'start',id})
  const b=await s.capture()
  assert.equal(b.state.focus,null)
  assert.equal(s.snapshot().focus.taskId,id)
  b.state.tasks[0].title='edited'
  assert.equal(s.snapshot().tasks[0].title,'Sample')
  await s.close()
})

test('independent restore refuses changed data, verifies new generation, preserves old files and rolls back',async t=>{
  const {switchGeneration}=bundle('store')
  const f=fixture(t)
  let s=await openStore(f.env)
  await s.dispatch({type:'todo',title:'Before',planned:''})
  const original=await s.capture()
  const old=f.filename()
  await s.dispatch({type:'todo',title:'After',planned:''})
  const latest=await s.capture()
  await s.close()
  await assert.rejects(switchGeneration(f.env,original.state,original.state),/changed/)
  await assert.rejects(switchGeneration(f.env,original.state,null),/readable/)
  assert.equal(f.filename(),old)
  f.faults.marker=true
  await assert.rejects(switchGeneration(f.env,original.state,latest.state),/marker/)
  f.faults.marker=false
  assert.equal(f.filename(),old)
  original.state.settings.tags=true
  original.state.settings.notes=true
  const undo=await switchGeneration(f.env,original.state,latest.state)
  assert.notEqual(f.filename(),old)
  assert.ok(fs.existsSync(old))
  s=await openStore(f.env)
  assert.equal(s.snapshot().tasks.length,1)
  assert.equal(s.snapshot().settings.notes,false)
  assert.equal(s.snapshot().settings.tags,false)
  assert.ok(s.snapshot().revision>latest.state.revision)
  await s.close()
  await undo()
  assert.equal(f.filename(),old)
  s=await openStore(f.env)
  assert.equal(s.snapshot().tasks.length,2)
  await s.close()
})

test('relink replaces conflicting candidate atomically, rolls back on failure, survives SQLite reload and verifies exports',async t=>{
 const {env,faults}=fixture(t)
 const s=await openStore(env)
 const master={...paper,id:'1:TARGET'}
 await s.dispatch(project)
 const projectId=s.snapshot().projects[0].id
 await s.dispatch({type:'create',title:'User title',paper,projectId})
 await s.dispatch({type:'scan',projectId,papers:[master],initial:false})
 const id=s.snapshot().tasks[0].id
 await s.dispatch({type:'start',id})
 await s.dispatch({type:'result',result})
 await s.dispatch({type:'stop',id})
 const state=s.snapshot()
 const cmd={type:'relink',sources:[paper.id],target:master,revision:state.revision}
 await assert.rejects(s.dispatch({...cmd,revision:0}),/已变更/)
 await assert.rejects(s.dispatch({...cmd,target:other}))
 faults.commit=true
 await assert.rejects(s.dispatch(cmd),/write failed/)
 faults.commit=false
 assert.deepEqual(s.snapshot(),state)
 assert.deepEqual((await s.capture()).state,state)
 await s.dispatch(cmd)
 const after=(await s.capture()).state
 assert.deepEqual(after.tasks,[{...state.tasks[0],paperId:master.id}])
 assert.deepEqual(after.sessions,state.sessions)
 assert.deepEqual(after.results,[{...result,paperId:master.id,taskId:id}])
 assert.deepEqual(after.candidates,[])
 await s.close()
 const reopened=await openStore(env)
 assert.deepEqual(reopened.snapshot(),after)
 await reopened.close()
})

test('a delayed pause cannot stop a new interval for the same task, even within the same millisecond', () => {
 const send=commands(),id=send(create,10).tasks[0].id
 const first=send({type:'start',id},20)
 send({type:'stop',id},20)
 const current=send({type:'start',id},20)
 assert.throws(()=>send({type:'stop',id,expected:{focus:first.focus}},30),e=>e.taskFlowConflict==='focus')
 assert.equal(send({type:'stop',id,expected:{focus:current.focus}},50).tasks[0].elapsed,30)
})

test('outdated free focus controls do not erase a resumed timer or interrupt a different task', () => {
 const send=commands(),id=send(create,10).tasks[0].id
 const initial=send({type:'start',id:null},20)
 const oldEnd={type:'endFree',expected:{focus:initial.focus,freeElapsed:initial.freeElapsed}}
 const interrupted=send({type:'start',id},80)
 assert.throws(()=>send({type:'start',id:null,expected:{focus:initial.focus,freeElapsed:0}},90),e=>e.taskFlowConflict==='focus')
 const resumed=send({type:'start',id:null,expected:{focus:interrupted.focus,freeElapsed:60}},100)
 assert.throws(()=>send(oldEnd,110),e=>e.taskFlowConflict==='focus')
 send({type:'layout',windowed:true},120)
 const result=send({type:'endFree',expected:{focus:resumed.focus,freeElapsed:60}},130)
 assert.equal(result.tasks[0].elapsed,20)
 assert.equal(result.sessions.length,3)
 assert.equal(result.sessions.at(-1).end,130)
 assert.equal(result.freeElapsed,undefined)
 assert.equal(send({type:'endFree'},140),result)
})

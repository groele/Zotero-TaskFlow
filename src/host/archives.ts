import { createBackup } from '../backup/snapshots'
import { backupPaths } from '../backup/location'
import type { BackupOptions } from '../backup/location'
import { fields, validateSnapshot, storageSchema } from '../research/local-format'
import type { LocalBackup } from '../research/local-format'
import { assertState, check } from '../research/validation'
import { switchGeneration } from '../research/store'
import type { ResearchStore } from '../research/store'

type Environment = Parameters<typeof switchGeneration>[0]
export type ArchiveService = ReturnType<typeof archives>
export interface Policy { root: string; auto: boolean; hours: number; keep: number }
export function parseArchive(files: Record<string,string>): LocalBackup {
  check(Object.keys(files).length === 1 && Object.hasOwn(files, 'backup.json'))
  const b: LocalBackup = JSON.parse(files['backup.json'])
  fields('backup', b)
  check(b.format === 'taskflow-research' && b.schema === storageSchema &&
    Number.isSafeInteger(b.savedAt) && b.savedAt >= 0 && b.savedAt <= 8640000000000000)
  validateSnapshot(b.state)
  assertState(b.state)
  check(b.state.focus === null)
  return b
}
export function archives(host: BackupOptions['host'], version: string, db: () => ResearchStore, failed: () => boolean) {
  const z = host.Zotero
  const options = { plugin:'TaskFlow', addonId:'taskflow@groele.org', version, host, sources:()=>[] }
  const core = createBackup(options)
  const { digest } = backupPaths(options)
  const prefix = 'extensions.taskflow.backup.'
  const get = (key:string) => z.Prefs.get(prefix + key, true)
  const set = (key:string, value:string) => z.Prefs.set(prefix + key, value, true)
  const settings = (): Policy => {
    const p = JSON.parse(get('policy') || '{}')
    return {
      root: typeof p.root === 'string' ? p.root : '',
      auto: p.auto !== false,
      hours: Number.isInteger(p.hours) && p.hours >= 1 && p.hours <= 168 ? p.hours : 24,
      keep: Number.isInteger(p.keep) && p.keep >= 2 && p.keep <= 100 ? p.keep : 11
    }
  }
  const payload = (b:LocalBackup) => ({'backup.json': JSON.stringify(b,null,2) + '\n'})
  async function configure(p:Policy) {
    check(!get('pending'))
    check(Number.isInteger(p.hours) && p.hours >= 1 && p.hours <= 168)
    check(Number.isInteger(p.keep) && p.keep >= 2 && p.keep <= 100)
    const old = settings()
    if (p.root !== old.root) await core.validateRoot(p.root)
    set('policy',JSON.stringify(p))
    if (old.root !== p.root) set('last','')
  }
  let busy: Promise<unknown> | undefined
  let stopped = false
  let timer: ReturnType<typeof setTimeout> | undefined
  async function run<T>(work:()=>Promise<T>) {
    check(!busy && !stopped)
    try { busy = work(); return await busy as T }
    finally { busy = undefined }
  }
  async function save(auto = false) {
    return run(async () => {
      const p = settings()
      const last = JSON.parse(get('last') || '{}')
      const now = Date.now()
      if (auto && (!p.auto || get('pending') || (now >= last.time && now-last.time < p.hours*3600000))) return
      const b = await db().capture()
      if (auto && !b.state.revision && !b.state.tasks.length) return
      const hash = (await digest(JSON.stringify(b.state))).sha256
      if (auto && last.hash === hash && last.id) {
        const old = await core.read(p.root, last.id).then(parseArchive).catch(()=>undefined)
        if (old && JSON.stringify(old.state) === JSON.stringify(b.state)) {
          set('last', JSON.stringify({...last,time:now}))
          return
        }
      }
      const folder = await core.save(p.root,payload(b),auto?'auto':'manual',p.keep)
      set('last', JSON.stringify({time:now,id:host.PathUtils.filename(folder),hash}))
      if (!auto || !['restored','rejected'].includes(get('status'))) set('status','saved')
    })
  }
  async function schedule() {
    if (stopped) return
    try { if (!busy && !failed()) await save(true) }
    catch (error) { z.logError(error); set('status','error') }
    finally { if (!stopped) timer = setTimeout(schedule, 15*60*1000) }
  }
  async function request(id:string, confirm:(b:LocalBackup)=>boolean) {
    return run(async () => {
      const p = settings()
      const files = await core.read(p.root,id)
      const incoming = parseArchive(files)
      if (!confirm(incoming)) return false
      let previous = ''
      if (!failed()) {
        check(!db().snapshot().focus)
        const current = await db().capture()
        check(!db().snapshot().focus && current.state.revision === db().snapshot().revision)
        const dir = await core.save(p.root,payload(current),'pre-restore',p.keep)
        previous = host.PathUtils.filename(dir)
      }
      set('pending',JSON.stringify({id,previous,root:p.root,hash:(await digest(files['backup.json'])).sha256}))
      return true
    })
  }
  async function pending(env:Environment) {
    const raw = get('pending')
    if (!raw) return
    set('pending','')
    try {
      const {id,previous,root,hash} = JSON.parse(raw)
      check(root === settings().root && typeof previous === 'string')
      const files = await core.read(root,id)
      const b = parseArchive(files)
      check((await digest(files['backup.json'])).sha256 === hash)
      const before = previous ? parseArchive(await core.read(root,previous)).state : null
      return await switchGeneration(env,b.state,before)
    } catch (e) { z.logError(e); set('status','rejected') }
  }
  return {
    settings, configure, request, pending,
    directory:()=>core.directory(settings().root),
    async reveal(){
      const root = await core.validateRoot(settings().root)
      await z.launchFile(core.directory(root))
    },
    list:()=>core.list(settings().root),
    verify:async (id:string)=>parseArchive(await core.read(settings().root,id)),
    save:()=>save(false), cancel:()=>set('pending',''),
    status:()=>get('pending')?'pending':get('status')||'',
    outcome:(ok:boolean)=>set('status',ok?'restored':'rejected'),
    start(){ if (!stopped && timer === undefined) timer=setTimeout(schedule,15000) },
    async stop(){ stopped=true;clearTimeout(timer);await busy?.catch(()=>{}) }
  }
}

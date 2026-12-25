import format from '../../docs/storage.schema.json'
import type {State} from './contract'

export const storageSchema=1
export const workspaceName=/^workspace-[a-z0-9-]+\.sqlite$/
export interface LocalBackup {
 format:'taskflow-research'
 schema:typeof storageSchema
 savedAt:number
 state:State
}
export interface FocusCache {
 format:'taskflow-focus-cache'
 schema:typeof storageSchema
 database:string
 startedRevision:number
 taskId:string|null
 since:number
 through:number
}

// Use the published schema for object shape. The domain validates values and links.
type RecordType=Exclude<keyof typeof format.$defs,'text'|'milliseconds'|'revision'|'date'>
export function fields(kind:RecordType,value:unknown){
 const rule=format.$defs[kind]
 if(!value||typeof value!=='object'||Array.isArray(value)||
   !rule.required.every(k=>Object.hasOwn(value,k))||
   Object.keys(value).some(k=>!Object.hasOwn(rule.properties,k))){
  throw Error('本地数据字段不符合规范 · '+kind)
 }
}

export function validateSnapshot(s:State){
 fields('state',s)
 fields('settings',s.settings)
 if(s.focus!==null)fields('focus',s.focus)
 for(const row of s.projects)fields('project',row)
 for(const row of s.papers)fields('paper',row)
 for(const row of s.candidates)fields('candidate',row)
 for(const row of s.tasks){
  fields('task',row)
  for(const step of row.steps)fields('step',step)
 }
 for(const row of s.results)fields('result',row)
 for(const row of s.sessions)fields('session',row)
}

export function focusCache(s:State,database:string,now:number):FocusCache|undefined{
 const f=s.focus
 if(!f?.startedRevision||now<=f.since)return
 return {format:'taskflow-focus-cache',schema:storageSchema,database,
  startedRevision:f.startedRevision,taskId:f.taskId,since:f.since,through:now}
}

export function recoveryTime(cache:FocusCache,s:State,database:string,now:number){
 fields('cache',cache)
 const f=s.focus
 if(!f?.startedRevision||cache.format!=='taskflow-focus-cache'||cache.schema!==storageSchema||
    cache.database!==database||cache.startedRevision!==f.startedRevision||cache.taskId!==f.taskId||
    cache.since!==f.since||!Number.isSafeInteger(cache.through)||cache.through<=f.since||cache.through>now)return
 return cache.through
}

import {UI,day} from './ui'
import {placeholder} from './tasks'
import {projectEditor} from './editors'
import type {Candidate} from '../research/contract'

export function projects(ui:UI) {
 const {el,button,tr,state}=ui
 const panel=el('div','projects')
 const totals=new Map(state.projects.map(p=>[p.id,{tasks:0,complete:0,waiting:0}]))
 for(const t of state.tasks){
  const count=totals.get(t.projectId)
  if(count){count.tasks++;if(t.stage==='done')count.complete++}
 }
 for(const c of state.candidates){
  const count=totals.get(c.projectId)
  if(count&&!c.ignored)count.waiting++
 }
 for(const p of state.projects.filter(p=>ui.matches(p.name))) {
  const {tasks,complete,waiting}=totals.get(p.id)!
  const progress=el('progress')
  progress.setAttribute('aria-label',p.name+' · '+tr('完成进度','Completion'))
  progress.max=tasks||1;progress.value=complete
  const card=el('section','summary',el('header','',button(p.name,()=>ui.go('project',p.id),'projects','title'),
   button(tr('编辑项目','Edit project'),()=>projectEditor(ui,p),'edit','icon',true)),
   el('div','meta',el('span','',tr('关联分类 ','Collections ')+p.collections.length),
    !!p.pendingCollections?.length&&el('span','inbox-wait',tr('等待首次同步','Initial sync pending')),
    el('span','',tr('已完成 ','Completed ')+complete+' / '+tasks)),
   progress,el('div','toolbar',button(tr('待筛选 ','Inbox ')+waiting,()=>ui.go('pool',p.id),'pool','link'),
    button(tr('项目任务','Project tasks'),()=>ui.go('project',p.id),'next','link')))
  panel.append(card)
 }
 if(!panel.childElementCount)return placeholder(ui,ui.query?tr('没有匹配的项目','No matching projects'):
  tr('建立科研项目，关联 Zotero 分类后即可筛选文献。','Create a project and connect a collection to screen papers.'),
  button(tr('新建项目','New project'),()=>projectEditor(ui),'plus','primary'))
 return panel
}

type Action='admit'|'ignore'|'restore'
const pendingPools=new WeakSet<UI>()
const schedules=new WeakMap<UI,string>()
const keyOf=(row:{projectId:string;paperId?:string})=>JSON.stringify([row.projectId,row.paperId])

// Selection identities always include the project. A paper can be admitted once per project.
async function processRows(ui:UI,type:Action,rows:Candidate[],planned?:string) {
 if(!ui.active||pendingPools.has(ui)||!rows.length)return
 const {tr}=ui
 const batches=new Map<string,Set<string>>()
 const completed=new Set<string>()
 for(const row of rows){
  if(!batches.has(row.projectId))batches.set(row.projectId,new Set())
  batches.get(row.projectId)!.add(row.paperId)
 }
 pendingPools.add(ui)
 try {
  ui.render()
  for(const [projectId,ids] of batches){
   // Reconcile with the latest revision before each transaction. A collection refresh
   // or another window may have removed or processed rows during the previous batch.
   const eligible=ui.state.candidates.filter(c=>c.projectId===projectId&&ids.has(c.paperId)&&
    (type!=='admit'||!ui.papers.get(c.paperId)?.missing)&&
    (type==='admit'||c.ignored===(type==='restore')))
   if(!eligible.length)continue
   const requested=new Set(eligible.map(keyOf))
   const before=type==='admit'?new Set(ui.state.tasks.map(t=>t.id)):null
   await ui.dispatch({type,projectId,paperIds:eligible.map(c=>c.paperId),...(planned?{planned}:{})})
   if(before){
    for(const task of ui.state.tasks){
     if(task.projectId===projectId&&!before.has(task.id)&&requested.has(keyOf(task))&&task.planned===(planned||'')){
      completed.add(keyOf(task))
     }
    }
   }else{
    for(const row of ui.state.candidates){
     if(row.projectId===projectId&&requested.has(keyOf(row))&&row.ignored===(type==='ignore'))completed.add(keyOf(row))
    }
   }
  }
  const label=type==='ignore'?tr('已忽略','Ignored'):type==='restore'?tr('已恢复至待筛选','Returned to inbox'):
   planned?tr('已排期 ','Scheduled ')+planned:tr('已加入全部任务','Added to all tasks')
  const skipped=rows.length-completed.size
  ui.notice(label+' · '+completed.size+(skipped?tr('，未处理 ',' · Skipped ')+skipped:''),!!skipped)
 }catch(err){
  throw new Error(tr('已处理 ','Processed ')+completed.size+' / '+rows.length+' · '+String(err))
 }finally{
  for(const id of completed)ui.selected.delete(id)
  if(!ui.selected.size)schedules.delete(ui)
  pendingPools.delete(ui)
  if(ui.active)ui.render()
 }
}

function projectLinks(ui:UI){
 const map=new Map<string,Set<string>>()
 const include=(paperId:string,projectId:string)=>{
  if(!map.has(paperId))map.set(paperId,new Set())
  map.get(paperId)!.add(projectId)
 }
 for(const c of ui.state.candidates)include(c.paperId,c.projectId)
 for(const t of ui.state.tasks)if(t.paperId&&t.projectId)include(t.paperId,t.projectId)
 return map
}

export function pool(ui:UI){
 const {tr,el,button,state}=ui
 const busy=pendingPools.has(ui)
 const project=ui.select([['',tr('全部项目','All projects')],...ui.projectNames.entries()],ui.poolProject,tr('项目','Project'))
 function reset(){ui.limit=60;ui.render()}
 project.onchange=()=>{ui.poolProject=project.value;reset()}
 const tabs=el('div','inbox-tabs')
 tabs.setAttribute('role','group')
 tabs.setAttribute('aria-label',tr('筛选文献','Filter papers'))
 const filters={all:tr('全部','All'),fresh:tr('新增','New'),initial:tr('存量','Existing'),ignored:tr('已忽略','Ignored')}
 const links=projectLinks(ui)
 const valid=new Set<string>()
 const source=state.candidates.filter(c=>{
  const p=ui.papers.get(c.paperId)
  if(!p)return false
  if(ui.selected.size)valid.add(keyOf(c))
  return (!ui.poolProject||ui.poolProject===c.projectId)&&ui.matches([p.author,p.title,p.year,ui.projectName(c.projectId)].join(' '))
 })
 for(const k of ui.selected)if(!valid.has(k))ui.selected.delete(k)
 if(!ui.selected.size&&!busy)schedules.delete(ui)
 const subset=(key:keyof typeof filters)=>source.filter(c=>c.ignored?key==='ignored':key==='all'||key===(c.fresh?'fresh':'initial'))
 for(const key of Object.keys(filters) as (keyof typeof filters)[]){
  const count=subset(key).length
  const tab=button(filters[key]+' '+count,()=>{ui.filter=key;reset()})
  tab.replaceChildren(filters[key],el('small','',String(count)))
  tab.setAttribute('aria-pressed',String(ui.filter===key))
  tabs.append(tab)
 }
 const entries=subset(ui.filter).sort((a,b)=>Number(b.fresh)-Number(a.fresh))
 const visible=entries.slice(0,ui.limit)
 const body=el('div','inbox',el('div','inbox-head',tabs,project))
 const bar=el('div','toolbar bulk')
 bar.setAttribute('role','region')
 bar.setAttribute('aria-label',tr('批量操作','Batch actions'))
 const checks=new Map<string,HTMLInputElement>()
 const all=ui.input('checkbox','',tr('选择已显示的文献','Select visible items'))
 all.disabled=busy||!visible.length
 all.onchange=()=>{
  for(const [k,check] of checks){
   check.checked=all.checked
   if(check.checked)ui.selected.add(k)
   else ui.selected.delete(k)
  }
  updateBar()
 }
 function updateBar(){
  const selected=entries.filter(c=>ui.selected.has(keyOf(c)))
  const hidden=ui.selected.size-selected.length
  all.checked=visible.length>0&&visible.every(c=>ui.selected.has(keyOf(c)))
  all.indeterminate=!all.checked&&visible.some(c=>ui.selected.has(keyOf(c)))
  const total=tr('已选 ','Selected ')+selected.length+' / '+entries.length
  const summary=el('span','',total)
  summary.setAttribute('aria-live','polite')
  bar.replaceChildren(el('label','check',all,summary))
  if(busy){bar.append(el('small','',tr('正在处理…','Saving…')));return}
  if(hidden)bar.append(el('small','inbox-hidden',tr('筛选外另有 ','Excluding ')+hidden+tr(' 项，不参与本次操作',' hidden selections')))
  if(entries.length>visible.length&&selected.length<entries.length)bar.append(button(
   tr('全选筛选结果','Select all matches'),()=>{for(const c of entries)ui.selected.add(keyOf(c));ui.render()},undefined,'link'))
  if(ui.selected.size)bar.append(button(tr('清空选择','Clear selection'),()=>{ui.selected.clear();ui.render()},undefined,'link'))
  else schedules.delete(ui)
  if(!selected.length)return
  const date=ui.input('date',schedules.get(ui)||'',tr('计划日期','Plan date'))
  const schedule=button(tr('按日期加入','Schedule'),()=>{
   if(!date.value||!date.checkValidity()){date.reportValidity();return}
   return processRows(ui,'admit',selected,date.value)
  },undefined,'inbox-button')
  date.required=true
  date.oninput=date.onchange=()=>{
   schedules.set(ui,date.value)
   schedule.disabled=!date.value||!date.checkValidity()
  }
  schedule.disabled=!date.value
  const commands=el('div','inbox-commands',
   button(tr('加入今天','Plan today'),()=>processRows(ui,'admit',selected,day()),'calendar','primary'),
   button(tr('加入计划','Add tasks'),()=>processRows(ui,'admit',selected),'plus','inbox-button'),
   el('div','inbox-date',date,schedule),
   ui.filter==='ignored'
    ?button(tr('恢复待筛选','Restore to inbox'),()=>processRows(ui,'restore',selected),undefined,'inbox-button')
    :button(tr('忽略','Ignore'),()=>processRows(ui,'ignore',selected),undefined,'inbox-button'))
  bar.append(commands)
 }
 if(entries.length||ui.selected.size)body.append(bar)
 if(!entries.length)body.append(placeholder(ui,state.projects.length?tr('当前筛选下没有文献。','No papers match this filter.'):tr('先建立项目并关联 Zotero 分类。','Create a project and link a collection first.'),
  ui.poolProject||ui.filter!=='all'||ui.query?button(tr('重置筛选','Reset filters'),()=>{ui.poolProject='';ui.filter='all';ui.query='';reset()},'refresh'):
   button(tr('管理项目','Manage projects'),()=>ui.go('projects'),'projects')))
 for(const c of visible){
  const p=ui.papers.get(c.paperId)!,k=keyOf(c)
  const check=ui.input('checkbox',k,p.title+' · '+ui.projectName(c.projectId))
  checks.set(k,check)
  check.checked=ui.selected.has(k)
  check.disabled=busy
  check.onchange=()=>{check.checked?ui.selected.add(k):ui.selected.delete(k);updateBar()}
  const projects=links.get(p.id)!
  const shared=el('span','inbox-cross',tr('跨 ','Across ')+projects.size+tr(' 个项目',' projects'))
  if(projects.size>1){
   shared.title=Array.from(projects,id=>ui.projectName(id)).join(' · ')+tr('。各项目独立排期。','. Scheduled separately per project.')
  }
  const sourceLabel=c.fresh?filters.fresh:filters.initial
  const title=button(p.title,()=>ui.api.open(p.id),undefined,'title')
  title.disabled=!!p.missing
  body.append(el('div','task',check,el('div','copy',title,
   el('div','meta',el('span',c.fresh?'inbox-fresh':'',sourceLabel),el('span','',ui.projectName(c.projectId)),projects.size>1&&shared,
    !!(p.author||p.year)&&el('span','inbox-author',[p.author,p.year].filter(Boolean).join(' · ')),
    !!p.missing&&el('span','warning',tr('原文献不可用','Source unavailable')))),
   !busy&&el('div','actions',
    c.ignored?button(tr('恢复待筛选','Restore to inbox'),()=>processRows(ui,'restore',[c]),'refresh','icon',true)
     :button(tr('忽略','Ignore'),()=>processRows(ui,'ignore',[c]),'close','icon',true),
    !p.missing&&button(tr('加入今天','Plan today'),()=>processRows(ui,'admit',[c],day()),'calendar','icon',true),
    !p.missing&&button(tr('加入计划','Add task'),()=>processRows(ui,'admit',[c]),'plus','inbox-button'))))
 }
 updateBar()
 if(entries.length>ui.limit)body.append(button(tr('显示更多','Show more')+' · '+visible.length+' / '+entries.length,()=>{ui.limit+=60;ui.render()},undefined,'link'))
 return body
}

export { review } from './review'

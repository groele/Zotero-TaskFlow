import {stepLabel} from '../research/checklist'
import {UI,day,clock,onToday} from './ui'
import {freeFocus} from './free-focus'
import {daySummary,updateTotal,issueBanner} from './overview'
import type {Page} from './ui'
import {list,calendar,columns,focusBanner,placeholder,group} from './tasks'
import {pool,projects,review} from './library'
import {taskEditor,projectEditor,todoEditor} from './editors'
import type {WorkbenchAPI} from '../research/contract'

function sidebar(ui:UI){
 const {el,tr,labels,button,go,state,page}=ui
 const mark=el('img');mark.src='icons/taskflow.svg';mark.alt=''
 const logo=el('div','brand',mark,el('span','','Zotero TaskFlow'))
 const side=el('nav','rail',logo)
 const counts={today:state.tasks.filter(t=>onToday(t,ui.today)||t.id===state.focus?.taskId).length,
  pool:state.candidates.filter(c=>!c.ignored).length}
 function link(key:Exclude<Page,'project'>){
  const btn=button(labels[key],()=>go(key),key,key===page?'selected':'')
  if(key===page)btn.setAttribute('aria-current','page')
  if((key==='today'||key==='pool')&&counts[key])btn.append(el('small','count',String(counts[key])))
  side.append(btn)
 }
 link('today');link('pool');link('tasks')
 side.append(el('small','caption',tr('研读视图','Views')))
 link('board');link('calendar');link('matrix');link('review')
 side.append(el('div','caption',tr('科研项目','Research'),button(tr('新建项目','New project'),()=>projectEditor(ui),'plus','icon',true)))
 link('projects')
 const names=el('div','project-links')
 for(const [index,p] of state.projects.entries()){
  const btn=button(p.name,()=>go('project',p.id),undefined,ui.project===p.id&&page==='project'?'selected':'')
  const dot=el('i','project-dot')
  if(p.pendingCollections?.length){
   const waiting=el('span','pending-scan')
   waiting.title=tr('等待首次同步','Waiting for the initial sync')
   waiting.setAttribute('aria-label',waiting.title)
   btn.append(waiting)
  }
  dot.style.setProperty('--tone',String([169,212,36,266,348,120][index%6]))
  btn.prepend(dot)
  names.append(btn)
 }
 side.append(names,button(tr('伴读窗口','Companion'),()=>ui.api.openWindow('companion'),'companion','companion-launch'))
 return side
}

function companion(ui:UI){
 const {el,state,button,tr}=ui
 const task=state.focus?.taskId?ui.taskMap.get(state.focus.taskId):undefined
 const main=el('main','small',el('header','',el('h3','',tr('伴读','Companion')),
  button(tr('打开工作台','Workbench'),()=>ui.api.openWindow('main'),'companion','link')))
 if(ui.issue)main.append(issueBanner(ui))
 if(task){
  main.append(focusBanner(ui,task))
  if(task.stage==='deep'&&task.steps.length){
   main.append(el('h3','step-title',tr('精读清单','Reading checklist'),el('small','count',task.steps.filter(x=>x.done).length+' / '+task.steps.length)))
  }
  if(task.stage==='deep')task.steps.forEach((s,i)=>{
   const title=stepLabel(s.title,ui.zh)
   const check=ui.input('checkbox','',title);check.checked=s.done
   check.onchange=()=>ui.run(async()=>{
    try {await ui.dispatch({type:'edit',id:task.id,changes:{steps:task.steps.map((v,j)=>i===j?{...v,done:check.checked}:v)}})}
    catch(e){check.checked=s.done;throw e}
   })
   main.append(el('label','check step',check,title))
  })
 }else{
  main.append(freeFocus(ui))
  const open=state.tasks.filter(t=>t.stage!=='done').sort((a,b)=>Number(onToday(b,ui.today))-Number(onToday(a,ui.today)))
  if(open.length||state.freeElapsed===undefined)main.append(open.length?group(ui,tr('选择专注任务','Choose a task'),open,true):
   placeholder(ui,tr('没有待办任务','No open tasks'),button(tr('新建任务','New task'),()=>taskEditor(ui,undefined,ui.today),'plus','primary')))
 }
 return main
}

function mainPage(ui:UI){
 const {tr,el,button,page,labels}=ui
 const toolbar=el('div','toolbar')
 const main=el('main','')
 if(ui.api.switchWorkspace){
  const tab=ui.win.parent!==ui.win
  const move=button(tab?tr('独立窗口','Open in window'):tr('移回标签页','Move to tab'),()=>{
   if(ui.scheduling||ui.modal.open)return
   const {page,project,poolProject,query,month,limit,filter,taskFilter,selected,collapsed,expandedDays,planning,planDate,schedule}=ui
   ui.api.switchWorkspace?.(ui.win,{page,project,poolProject,query,month:+month,limit,filter,taskFilter,
    selected:[...selected],collapsed:[...collapsed],expandedDays:[...expandedDays],scroll:main.scrollTop,
    planning,planDate,schedule:[...schedule],reviewDays:ui.reviewDays})
  },tab?'popout':'dock','view-switch')
  toolbar.append(move)
 }
 const search=ui.input('search',ui.query,tr('搜索','Search'))
 search.placeholder=page==='pool'?tr('搜索文献、作者、年份','Title, author or year'):page==='projects'?tr('搜索项目','Find projects'):tr('搜索任务或项目','Find tasks or projects')
 search.oninput=()=>{ui.query=search.value;if(page!=='pool')ui.selected.clear();ui.schedule.clear();ui.limit=60;content()}
 const refresh=button(tr('刷新分类','Refresh collections'),async()=>{
  refresh.disabled=true
  try {await ui.api.refresh();ui.refresh();ui.notice(tr('已刷新分类','Collections refreshed'))}finally{refresh.disabled=false}
 },'refresh','icon',true)
 if(page==='project'){
  const p=ui.state.projects.find(p=>p.id===ui.project)
  if(p)toolbar.append(button(tr('编辑项目','Edit project'),()=>projectEditor(ui,p),'edit','icon',true),
    button(labels.pool,()=>ui.go('pool',p.id),'pool'))
 }
 if(page==='today'||page==='tasks')toolbar.append(button(tr('新建待办','New to-do'),()=>todoEditor(ui),'plus'))
 if(page==='pool'||page==='projects')toolbar.append(refresh,button(tr('新建项目','New project'),()=>projectEditor(ui),'plus','primary'))
 else toolbar.append(button(tr('新建任务','New task'),()=>taskEditor(ui,undefined,page==='today'?ui.today:''),'plus','primary'))
 const toggle=button(tr('导航','Navigation'),()=>ui.root.classList.toggle('expanded'),'menu','icon menu',true)
 const top=el('header','top',toggle,page!=='review'&&el('div','search',ui.icon('search'),search,el('kbd','','Ctrl K')),toolbar)
 const date=new Date().toLocaleDateString(ui.zh?'zh-CN':'en',{month:'long',day:'numeric',weekday:'long'})
 const panel=el('div','page')
 const head=el('div','page-title',el('h1','',labels[page]),page==='today'&&el('small','date-label',date))
 if(page==='today'){
  if(!ui.state.focus&&ui.state.freeElapsed===undefined)head.append(freeFocus(ui))
  if(ui.state.tasks.length||ui.state.sessions.length||ui.state.focus)head.append(daySummary(ui))
 }
 if(page!=='today'&&ui.state.focus?.taskId===null){
  const live=button(tr('返回自由专注','Return to free focus'),()=>ui.go('today'),'time','live-clock',true)
  const value=el('time','',clock((ui.state.freeElapsed??0)+Math.max(0,Date.now()-ui.state.focus.since)))
  value.dataset.timer='free'
  live.append(value)
  head.append(live)
 }
 if(page==='board')head.append(el('small','hint',tr('拖动卡片切换研读阶段','Drag a task to change its stage')))
 if(page==='calendar')head.append(el('small','hint',tr('拖动调整计划日，截止日不变','Drag to reschedule without moving deadlines')))
 main.append(top,head)
 if(ui.issue)main.append(issueBanner(ui))
 main.append(panel)
 function content(){
  const all=page==='pool'||page==='projects'||page==='review'?[]:ui.state.tasks.filter(t=>(page!=='project'||t.projectId===ui.project)&&ui.matches(ui.title(t)))
   .sort((a,b)=>(a.due||'z').localeCompare(b.due||'z')||Number(b.important)-Number(a.important)||b.createdAt-a.createdAt)
  panel.replaceChildren(page==='pool'?pool(ui):page==='projects'?projects(ui):page==='review'?review(ui):page==='calendar'?calendar(ui,all):
   page==='board'||page==='matrix'?columns(ui,all):list(ui,all))
 }
 content()
 return main
}

export function mount(root:HTMLElement,api:WorkbenchAPI,mode:'main'|'companion'):()=>void {
 const ui=new UI(root,api,mode==='companion')
 const {body,win,abort}=ui
 const signal=abort.signal
 ui.render=()=>{
  if(!ui.active)return
  const scroll=body.querySelector('main')?.scrollTop||0
  const nav=body.querySelector('.project-links')?.scrollTop||0
  const active=ui.doc.activeElement,search=active?.matches('.search input')?active as HTMLInputElement:null
  const pos=search?.selectionStart
  if(ui.compact)body.replaceChildren(companion(ui))
  else body.replaceChildren(sidebar(ui),mainPage(ui))
  body.querySelector('main')!.scrollTop=scroll
  const names=body.querySelector('.project-links')
  if(names)names.scrollTop=nav
  if(search){
   const f=body.querySelector<HTMLInputElement>('.search input')
   f?.focus();if(pos!=null)f?.setSelectionRange(pos,pos)
  }
 }
 const stop=api.subscribe(state=>{
  if(!ui.active||state.revision<=ui.state.revision)return
  ui.sync(state);ui.render()
 })
 const stopErrors=api.onLibraryError?.(message=>{
  if(ui.active&&ui.issue!==message){ui.issue=message;ui.render()}
 })
 const cleanup=()=>{if(ui.active){stopErrors?.();stop();win.clearInterval(tick);ui.cleanup()}}
 let minute=Math.floor(Date.now()/60000)
 const tick=win.setInterval(()=>{
  const current=day()
  const now=Math.floor(Date.now()/60000)
  if(now!==minute&&ui.page==='review'&&ui.state.focus&&!ui.modal.open)ui.render()
  minute=now
  if(current!==ui.today){ui.today=current;ui.render()}
  const total=body.querySelector<HTMLElement>('.duration')
  if(total)updateTotal(total,ui)
  const focus=ui.state.focus
  if(focus)for(const node of body.querySelectorAll('time[data-timer]')){
   const base=focus.taskId===null?ui.state.freeElapsed:ui.taskMap.get(focus.taskId)?.elapsed
   node.textContent=clock((base??0)+Math.max(0,Date.now()-focus.since))
  }
 },1000)
 win.addEventListener('unload',cleanup,{signal})
 win.addEventListener('keydown',e=>{
  if(e.key==='Escape')root.classList.remove('expanded')
  if(!ui.modal.open&&(e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){
   const input=body.querySelector<HTMLInputElement>('.search input')
   if(input){e.preventDefault();input.focus();input.select()}
  }
 },{signal})
 body.addEventListener('click',e=>{
  if(e.target instanceof win.Element&&e.target.closest('main')&&!e.target.closest('.menu'))root.classList.remove('expanded')
 },{signal})
 const saved=ui.compact?undefined:api.navigation?.(win)
 if(saved){
  const {month,scroll,selected,collapsed,expandedDays,schedule,...fields}=saved
  Object.assign(ui,fields,{month:new Date(month),selected:new Set(selected),collapsed:new Set(collapsed),
   expandedDays:new Set(expandedDays),schedule:new Map(schedule)})
 }
 ui.sync(ui.state);ui.render()
 if(saved)body.querySelector('main')!.scrollTop=saved.scroll
 return cleanup
}

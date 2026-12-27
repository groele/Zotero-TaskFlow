import {UI,clock,day,dueNow,onToday,stages} from './ui'
import {planningBar,selectTask} from './planning'
import {draggable,acceptDrop} from './drag'
import {freeFocus} from './free-focus'
import {contours} from './overview'
import {taskEditor,projectEditor} from './editors'
import type { Task } from '../research/contract'
import { focusAction, taskAction } from '../research/task-changes'

export function placeholder(ui:UI,text:string,...buttons:HTMLElement[]) {
 return ui.el('div','empty',ui.icon('book'),ui.el('p','',text),...buttons)
}

function timer(ui:UI,t:Task) {
 const active=ui.state.focus?.taskId===t.id
 const node=ui.el('time','timer',clock(t.elapsed+(active?Math.max(0,Date.now()-ui.state.focus!.since):0)))
 if(active)node.dataset.timer=t.id
 return node
}

export function controls(ui:UI,t:Task,wide=false) {
 const {el,button,tr,dispatch}=ui
 const active=t.id===ui.state.focus?.taskId
 const result=el('div','actions')
 if(t.paperId&&!ui.papers.get(t.paperId)?.missing)
  result.append(button(tr('打开文献','Open paper'),()=>ui.api.open(t.paperId!),'book','icon',true))
 if(t.stage!=='done'){
  if(wide&&!ui.compact)result.append(button(tr('完成任务','Complete task'),()=>dispatch(taskAction(t,{stage:'done'})),'done','icon',true))
  if(!wide&&(!t.planned||t.planned>ui.today))
   result.append(button(tr('加入今天','Plan today'),()=>dispatch(taskAction(t,{planned:ui.today})),'calendar','icon',true))
  const request=focusAction(ui.state,{type:active?'stop':'start',id:t.id})
  result.append(button(active?tr('暂停','Pause'):tr('开始专注','Focus'),()=>dispatch(request),active?'pause':'play',wide?'primary':'icon play',!wide))
 }
 return result
}

export function taskRow(ui:UI,t:Task,compact=false) {
 const {el,button,tr,today,dispatch}=ui
 const done=t.stage==='done',active=ui.state.focus?.taskId===t.id
 const toggle=button(done?tr('重新打开任务','Reopen task'):tr('完成任务','Complete'),
  ()=>dispatch(taskAction(t,{stage:done?t.kind==='todo'?'todo':t.steps.length?'deep':'skim':'done'})),done?'done':undefined,'circle',true)
 const name=button(t.title,()=>taskEditor(ui,t),t.important?'flag':undefined,'title')
 const meta=el('div','meta',t.kind==='todo'?tr('日常待办','To-do'):ui.projectName(t.projectId),
  (t.kind!=='todo'||done)&&el('span','stage '+t.stage,ui.labels[t.stage]))
 if(t.paperId&&ui.papers.get(t.paperId)?.missing)meta.append(el('span','warning',tr('关联失效','Unavailable')))
 if(t.planned&&!done)meta.append(el('span','',t.planned<today?tr('延续自 ','Carried from ')+t.planned:t.planned===today?tr('今天','Today'):tr('计划 ','Plan ')+t.planned))
 if(t.due&&!done)meta.append(el('span',t.due<today?'warning':'',t.due<today?tr('已逾期 ','Overdue ')+t.due:t.due===today?tr('今天截止','Due today'):tr('截止 ','Due ')+t.due))
 if(t.steps.length)meta.append(el('span','',t.steps.filter(s=>s.done).length+'/'+t.steps.length))
 if(t.elapsed||active)meta.append(timer(ui,t))
 const card=el('div','task'+(compact?' compact':'')+(done?' finished':'')+(active?' live':''),ui.planning&&!done?selectTask(ui,t):toggle,
  el('div','copy',name,meta),!ui.planning&&controls(ui,t))
 if(ui.page==='board')draggable(ui,card,t)
 return card
}

export function focusBanner(ui:UI,t:Task) {
 const {tr,el,button,dispatch}=ui
 return el('section','focus',contours(ui),el('div','copy',el('strong','signal',tr('正在专注','Focusing')),button(t.title,()=>taskEditor(ui,t),undefined,'title'),
  el('div','meta',t.kind==='todo'?tr('日常待办','To-do'):ui.projectName(t.projectId),t.kind!=='todo'&&el('span','stage',ui.labels[t.stage]),
   !!t.planned&&t.planned<ui.today&&el('span','',tr('延续自 ','Carried from ')+t.planned),
   !!t.due&&el('span',t.due<ui.today?'warning':'',t.due<ui.today?tr('已逾期 ','Overdue ')+t.due:tr('截止 ','Due ')+t.due))),
  timer(ui,t),controls(ui,t,true),
  ui.compact&&el('div','toolbar',t.kind!=='todo'&&t.stage!=='deep'&&button(tr('进入精读','Deep reading'),()=>dispatch(taskAction(t,{stage:'deep'})),'book'),
   button(tr('完成任务','Complete'),()=>dispatch(taskAction(t,{stage:'done'})),'done')))
}

export function group(ui:UI,title:string,tasks:Task[],compact=false) {
 const {el,tr}=ui
 const key=[ui.page,ui.project,title].join('/')
 const closed=ui.collapsed.has(key)&&!ui.query&&!ui.planning
 const fold=ui.button(title,()=>{
  if(ui.collapsed.has(key))ui.collapsed.delete(key);else ui.collapsed.add(key)
  ui.render()
 },'chevron','fold')
 fold.setAttribute('aria-expanded',String(!closed))
 const count=el('small','count',String(tasks.length))
 const section=el('section','group',el('h3','',ui.query||ui.planning||!tasks.length?title:fold,count))
 if(closed)return section
 for(const t of tasks.slice(0,ui.limit))section.append(taskRow(ui,t,compact))
 if(tasks.length>ui.limit)section.append(ui.button(tr('显示更多','Show more'),()=>{ui.limit+=60;ui.render()},undefined,'link'))
 return section
}

export function list(ui:UI,all:Task[]) {
 const {el,tr,today}=ui
 const home=ui.page==='today',active=ui.state.focus?.taskId
 const block=el('div','stack')
 if(!home)all=planningBar(ui,all,block)
 const free=home&&active==null&&ui.state.freeElapsed!==undefined
 if(free)block.append(freeFocus(ui))
 const activeTask=ui.planning?undefined:home&&active?ui.taskMap.get(active):all.find(t=>t.id===active)
 if(activeTask)block.append(focusBanner(ui,activeTask))
 const available=activeTask?all.filter(t=>t.id!==active):all
 if(home){
  const completed=available.filter(t=>t.completedAt&&day(new Date(t.completedAt))===today&&t.stage==='done')
  const todayTasks=available.filter(t=>onToday(t,today))
  const overdue=todayTasks.filter(t=>t.due&&t.due<today)
  const next=todayTasks.filter(t=>!t.due||t.due>=today)
  const suggested=available.filter(t=>!onToday(t,today)&&t.stage!=='done'&&!t.planned)
  if(overdue.length)block.append(group(ui,tr('已逾期','Overdue'),overdue))
  if(next.length)block.append(group(ui,tr('今日计划','Today’s plan'),next))
  if(!free&&!ui.state.projects.length&&!ui.state.tasks.length&&!ui.query){
   const entry=el('section','welcome',contours(ui),el('div','mark',ui.icon('book')),
    el('h2','',tr('从一组文献开始','Start your reading project')),
    el('p','',tr('关联 Zotero 分类，筛选值得研读的论文，再安排到今天。','Link a collection, choose papers and plan your day.')),
    el('div','toolbar',ui.button(tr('建立科研项目','Create project'),()=>projectEditor(ui),'projects','primary'),
     ui.button(tr('直接安排任务','Plan a task'),()=>taskEditor(ui,undefined,today),'plus','link')))
   block.append(entry)
  }else if(!free&&!todayTasks.length&&!activeTask)block.append(placeholder(ui,ui.query?tr('没有匹配的任务','No matching tasks'):
   tr('今天暂无待办，可安排下一篇文献。','Your schedule is clear. Choose your next read.'),
   ui.button(tr('安排任务','Plan task'),()=>taskEditor(ui,undefined,today),'plus','primary'),
   ui.button(tr('浏览待筛选文献','Open inbox'),()=>ui.go('pool'),'pool')))
  if(suggested.length)block.append(group(ui,tr('待安排','Unscheduled'),suggested.slice(0,4)))
  if(completed.length)block.append(group(ui,tr('今天完成','Completed today'),completed))
 }else{
  const open=available.filter(t=>t.stage!=='done'),done=available.filter(t=>t.stage==='done')
  if(open.length)block.append(group(ui,tr('未完成','Open'),open))
  if(done.length)block.append(group(ui,ui.labels.done,done))
  if(!all.length)block.append(placeholder(ui,tr('当前没有匹配的任务','No matching tasks'),
   ui.taskFilter!=='all'?ui.button(tr('查看全部','Show all'),()=>{ui.taskFilter='all';ui.render()},'tasks'):
    ui.button(tr('新建任务','New task'),()=>taskEditor(ui),'plus')))
 }
 return block
}

export function columns(ui:UI,all:Task[]){
 const {tr,today,el}=ui
 const board=ui.page==='board'
 const node=el('div',board?'board':'matrix')
 const names=board?stages.map(s=>ui.labels[s]):[tr('重要且紧急','Do first'),tr('重要不紧急','Schedule'),tr('紧急不重要','Delegate'),tr('不紧急不重要','Later')]
 const groups=names.map(()=>[] as Task[])
 for(const t of all){
  if(board?t.kind==='todo':t.stage==='done')continue
  groups[board?stages.indexOf(t.stage):(t.important?0:2)+(dueNow(t,today)?0:1)].push(t)
 }
 groups.forEach((a,i)=>{
  const lane=group(ui,names[i],a,true)
  if(board){
   acceptDrop(ui,lane,{stage:stages[i]})
   if(!a.length)lane.append(el('div','drop-hint',tr('拖动任务至此','Drop a task here')))
  }
  node.append(lane)
 })
 return node
}

export function calendar(ui:UI,all:Task[]){
 const {el,tr,button}=ui
 const d=ui.month,y=d.getFullYear(),m=d.getMonth()
 function shift(n:number){ui.month=new Date(y,m+n,1);ui.render()}
 const grid=el('div','calendar')
 const toolbar=el('div','toolbar',button(tr('上个月','Previous month'),()=>shift(-1),'prev','icon',true),
  el('h3','',d.toLocaleDateString(ui.zh?'zh-CN':'en',{year:'numeric',month:'long'})),button(tr('下个月','Next month'),()=>shift(1),'next','icon',true),
  button(tr('本月','Current month'),()=>{ui.month=new Date();ui.render()}))
 for(const n of (ui.zh?'一 二 三 四 五 六 日':'Mon Tue Wed Thu Fri Sat Sun').split(' '))grid.append(el('small','weekday',n))
 const first=(new Date(y,m,1).getDay()+6)%7
 const days=new Map<string,Task[]>()
 for(const t of all)for(const key of new Set([t.planned,t.due])){
  if(!key)continue
  if(!days.has(key))days.set(key,[])
  days.get(key)!.push(t)
 }
 for(let i=0;i<first;i++)grid.append(el('div','blank'))
 for(let i=1;i<=new Date(y,m+1,0).getDate();i++){
  const key=day(new Date(y,m,i))
  const box=el('div','day'+(key===ui.today?' current':''),button(String(i),()=>taskEditor(ui,undefined,key),undefined,'date'))
  const items=days.get(key)||[]
  const expanded=ui.expandedDays.has(key)
  acceptDrop(ui,box,{planned:key})
  for(const t of expanded?items:items.slice(0,3)){
   const entry=button((t.due===key?tr('截止 · ','Due · '):'')+t.title,()=>taskEditor(ui,t),undefined,t.stage==='done'?'finished':t.due===key?'deadline':'')
   if(t.stage!=='done')draggable(ui,entry,t)
   box.append(entry)
  }
  if(items.length>3){
   const more=button(expanded?tr('收起','Less'):'＋ '+(items.length-3),()=>{
    if(expanded)ui.expandedDays.delete(key);else ui.expandedDays.add(key)
    ui.render()
   },undefined,'link more')
   more.setAttribute('aria-expanded',String(expanded))
   box.append(more)
  }
  grid.append(box)
 }
 return el('div','calendar-wrap',toolbar,grid)
}

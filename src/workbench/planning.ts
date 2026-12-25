import {day,dueNow,type UI} from './ui'
import type {Task} from '../research/contract'

// Keep the focused checkbox and scroll position stable as a batch is assembled.
const selectionUpdates=new WeakMap<UI,()=>void>()

export function selectTask(ui:UI,task:Task){
 const check=ui.input('checkbox',task.id,ui.tr('选择 ','Select ')+task.title)
 check.checked=ui.schedule.has(task.id)
 check.disabled=ui.scheduling
 check.onchange=()=>{
  if(check.checked)ui.schedule.set(task.id,task.planned)
  else ui.schedule.delete(task.id)
  selectionUpdates.get(ui)?.()
 }
 return check
}

export function planningBar(ui:UI,tasks:Task[],parent:HTMLElement){
 selectionUpdates.delete(ui)
 const {el,button,tr}=ui
 const open=tasks.filter(t=>t.stage!=='done')
 const subsets={
  all:tasks,
  daily:tasks.filter(t=>t.kind==='todo'),
  unscheduled:open.filter(t=>!t.planned),
  important:open.filter(t=>t.important),
  due:open.filter(t=>dueNow(t,ui.today)),
  done:tasks.filter(t=>t.stage==='done')
 }
 const labels={all:tr('全部','All'),daily:tr('日常待办','To-dos'),unscheduled:tr('未排期','Unscheduled'),important:tr('重要','Important'),
  due:tr('到期','Due'),done:tr('已完成','Completed')}
 const tabs=el('div','task-tabs')
 const strip=el('div','filter-strip',tabs)
 for(const key of Object.keys(labels) as (keyof typeof subsets)[]){
  if(key==='daily'&&ui.page==='project')continue
  const tab=button(labels[key],()=>{
   if(ui.taskFilter===key)return
   ui.taskFilter=key
   ui.limit=60
   ui.planning=false
   ui.schedule.clear()
   ui.render()
  })
  tab.disabled=ui.scheduling
  tab.setAttribute('aria-pressed',String(ui.taskFilter===key))
  tab.append(el('span','',String(subsets[key].length)))
  tabs.append(tab)
 }
 const rows=subsets[ui.taskFilter]
 const available=rows.filter(t=>t.stage!=='done')
 const toggle=button(ui.planning?tr('取消排期','Cancel scheduling'):tr('批量排期','Schedule tasks'),()=>{
  ui.planning=!ui.planning
  ui.planDate=day()
  ui.schedule.clear()
  ui.render()
 },ui.planning?'close':'calendar','plan-toggle')
 toggle.disabled=ui.scheduling
 toggle.setAttribute('aria-pressed',String(ui.planning))
 if(available.length||ui.planning)strip.append(toggle)
 parent.append(strip)
 if(!ui.planning)return rows
 const visible=available.slice(0,ui.limit)
 const select=ui.input('checkbox','',tr('选择显示的任务','Select visible tasks'))
 select.disabled=ui.scheduling||!visible.length
 select.onchange=()=>{
  ui.schedule.clear()
  if(select.checked)for(const t of visible)ui.schedule.set(t.id,t.planned)
  for(const item of parent.querySelectorAll<HTMLInputElement>('.group input[type=checkbox]'))item.checked=select.checked
  update()
 }
 const when=ui.input('date',ui.planDate,tr('计划日','Scheduled date'))
 when.disabled=ui.scheduling
 const submit=button(tr('应用日期','Apply date'),()=>apply(when.value),'done','primary')
 const today=button(tr('今天','Today'),()=>apply(day()))
 const clear=button(tr('移除计划日','Clear plan date'),()=>apply(''))
 const count=el('span')
 count.setAttribute('aria-live','polite')
 function update(){
  select.checked=visible.length>0&&visible.every(t=>ui.schedule.has(t.id))
  select.indeterminate=!select.checked&&visible.some(t=>ui.schedule.has(t.id))
  count.textContent=tr('已选 ','Selected ')+ui.schedule.size
  const disabled=ui.scheduling||!ui.schedule.size
  today.disabled=clear.disabled=disabled
  submit.disabled=disabled||!when.value||!when.checkValidity()
 }
 when.oninput=()=>{ui.planDate=when.value;update()}
 selectionUpdates.set(ui,update)
 update()
 const bar=el('div','toolbar schedule-bar',
  el('label','check',select,count),when,submit,today,clear,
  el('small','',tr('截止日不变','Deadlines stay unchanged')))
 parent.append(bar)
 async function apply(planned:string){
  if(ui.scheduling||!ui.schedule.size)return
  const items=Array.from(ui.schedule,([id,planned])=>({id,planned}))
  const selected=new Set(visible.map(t=>t.id))
  if(items.some(item=>!selected.has(item.id)||ui.taskMap.get(item.id)?.planned!==item.planned)){
   ui.schedule.clear()
   ui.render()
   throw Error(tr('任务列表已更新，请重新选择。','Task list updated. Select tasks again.'))
  }
  ui.scheduling=true
  ui.render()
  try{
   await ui.dispatch({type:'schedule',items,planned})
   ui.schedule.clear()
   ui.planning=false
   ui.notice((planned?tr('已安排到 ','Scheduled for ')+planned:tr('已移除计划日','Plan dates cleared'))+' · '+items.length)
  }finally{
   ui.scheduling=false
   ui.render()
  }
 }
 return available
}

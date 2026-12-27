import type { UI } from './ui'
import type { Task } from '../research/contract'
import { taskAction } from '../research/task-changes'

const sessions=new WeakMap<UI,Task>()
const format='application/x-taskflow-task'

/** Only accept a task started in this view, never infer an ID from text, files or URLs. */
export function draggable(ui:UI,card:HTMLElement,t:Task){
 card.draggable=true
 card.ondragstart=e=>{
  if(!e.dataTransfer)return
  e.dataTransfer.setData(format,t.id)
  e.dataTransfer.effectAllowed='move'
  sessions.set(ui,t)
  card.classList.add('dragging')
 }
 card.ondragend=()=>{
  sessions.delete(ui)
  card.classList.remove('dragging')
  for(const n of ui.body.querySelectorAll('.drag-over'))n.classList.remove('drag-over')
 }
}

export function acceptDrop(ui:UI,target:HTMLElement,changes:Partial<Pick<Task,'stage'|'planned'>>){
 const valid=(e:DragEvent)=>sessions.has(ui)&&e.dataTransfer?.types.includes(format)
 target.ondragover=e=>{
  if(!valid(e))return
  e.preventDefault()
  e.dataTransfer!.dropEffect='move'
  target.classList.add('drag-over')
 }
 target.ondragleave=e=>{
  if(e.relatedTarget instanceof ui.win.Node&&target.contains(e.relatedTarget))return
  target.classList.remove('drag-over')
 }
 target.ondrop=e=>{
  target.classList.remove('drag-over')
  if(!valid(e))return
  e.preventDefault()
  const original=sessions.get(ui)!
  sessions.delete(ui)
  if(e.dataTransfer?.getData(format)!==original.id)return
  const current=ui.taskMap.get(original.id)
  if(!current||current.stage!==original.stage||current.planned!==original.planned){
   ui.notice(ui.tr('任务已更新，请重新拖动。','Task updated. Drag it again.'),true)
   return
  }
  if(changes.stage===current.stage||changes.planned===current.planned)return
  if(changes.planned&&current.stage==='done'){
   ui.notice(ui.tr('请先重新打开已完成的任务。','Reopen completed tasks before scheduling.'),true)
   return
  }
  void ui.run(async()=>{
   await ui.dispatch(taskAction(current,changes,true))
   if(changes.planned)ui.notice(ui.tr('已调整计划日期，截止日期不变。','Rescheduled. Deadline unchanged.'))
  })
 }
}

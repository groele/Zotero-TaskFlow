import {clock,type UI} from './ui'
import {contours} from './overview'
import {focusAction} from '../research/task-changes'

/** A stopwatch shares the global timer with tasks, without creating a task. */
export function freeFocus(ui:UI){
 const {el,tr,state}=ui
 const running=state.focus?.taskId===null
 const started=state.freeElapsed!==undefined
 const row=el('div','free-focus'+(started?' stopwatch'+(running?' running':' paused'):''))
 const actions=el('div','clock-actions')
 row.setAttribute('role','group')
 row.setAttribute('aria-label',tr('自由专注','Free focus'))
 const action=(text:string,icon:'play'|'pause'|'stop',command:Parameters<typeof focusAction>[1],style:string)=>{
  const request=focusAction(state,command)
  const button=ui.button(text,async()=>{
   if(!row.isConnected||row.hasAttribute('aria-busy'))return
   row.setAttribute('aria-busy','true')
   try{
    await ui.dispatch(request)
   }finally{
    row.removeAttribute('aria-busy')
   }
  },icon,style)
  actions.append(button)
  return button
 }
 if(started){
  const value=state.freeElapsed!+(running?Math.max(0,Date.now()-state.focus!.since):0)
  const timer=el('time','free-clock',clock(value))
  timer.setAttribute('role','timer')
  timer.setAttribute('aria-label',tr('本次自由专注','Current free focus session'))
  if(running)timer.dataset.timer='free'
  const status=el('strong','signal',running?tr('自由专注中','Free focus in progress'):tr('专注已暂停','Focus paused'))
  status.setAttribute('role','status')
  row.append(contours(ui),status,timer)
 }
 if(running)action(tr('暂停','Pause'),'pause',{type:'stop',id:null},'focus-action')
 else{
  const label=started?tr('继续专注','Resume focus'):tr('开始专注','Start focus')
  const start=action(label,'play',{type:'start',id:null},'focus-action')
  start.title=tr('直接计时，无需关联文献或任务','Start a timer without a paper or task')
 }
 if(started)action(tr('结束','End'),'stop',{type:'endFree'},'end-focus')
 row.append(actions)
 return row
}

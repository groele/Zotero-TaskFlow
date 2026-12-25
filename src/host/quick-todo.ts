import type {WorkbenchAPI} from '../research/contract'
import {day} from '../workbench/ui'

type Translate=(zh:string,en:string)=>string

export const quickStyle=`
.tf-reading .tf-quick {display:grid;gap:8px}
.tf-reading .tf-quick .tf-launch {color:var(--accent);background:var(--wash);border-color:transparent;font-weight:500}
.tf-reading .tf-quick form {margin:0;display:grid;gap:9px}
.tf-reading .tf-quick label {display:grid;gap:5px;font-weight:600}
.tf-reading .tf-quick input {width:100%;font-weight:400;background:color-mix(in srgb,Canvas 50%,transparent)}
.tf-reading .tf-quick input[type=date] {flex:1 1 132px;width:0;min-width:124px}
.tf-reading .tf-quick .tf-row {justify-content:flex-end}
.tf-reading .tf-quick .tf-sub:empty {display:none}
`

export function quickTodo(doc:Document,api:WorkbenchAPI,tr:Translate,signal:AbortSignal){
 function make<K extends keyof HTMLElementTagNameMap>(tag:K,cls='',text=''){
  const node=doc.createElementNS('http://www.w3.org/1999/xhtml',tag) as HTMLElementTagNameMap[K]
  node.className=cls
  node.textContent=text
  return node
 }
 const box=make('div','tf-quick')
 const launch=make('button','tf-launch',tr('＋ 新建待办','＋ New to-do'))
 launch.type='button'
 const status=make('div','tf-sub')
 status.setAttribute('role','status')
 box.append(launch,status)
 launch.addEventListener('click',()=>{
  if(launch.hidden)return
  launch.hidden=true
  status.textContent=''
  const form=make('form')
  const label=make('label','',tr('新建待办','New to-do'))
  const name=make('input')
  name.type='text'
  name.placeholder=tr('记下要做的事…','What needs doing?')
  name.dataset.tfControl='todo-title'
  label.append(name)
  const actions=make('div','tf-row')
  const date=make('input')
  date.type='date'
  date.value=day()
  date.dataset.tfControl='todo-date'
  date.setAttribute('aria-label',tr('计划日期','Plan date'))
  const cancel=make('button','tf-quiet',tr('取消','Cancel'))
  cancel.type='button'
  const save=make('button','tf-primary',tr('保存','Save'))
  save.type='submit'
  const finish=(message='')=>{
   form.remove()
   launch.hidden=false
   launch.focus({preventScroll:true})
   status.className='tf-sub'
   status.textContent=message
  }
  const submit=async()=>{
   if(save.disabled||signal.aborted||!form.isConnected)return
   const title=name.value.trim(),planned=date.value
   status.className='tf-risk'
   if(!title){
    status.textContent=tr('请输入待办事项','Enter a to-do')
    name.focus()
    return
   }
   if(!date.reportValidity())return
   status.textContent=''
   name.disabled=date.disabled=cancel.disabled=save.disabled=true
   try{
    await api.dispatch({type:'todo',title,planned})
    if(!signal.aborted)finish(!planned?tr('已添加到全部任务','Added to All tasks'):
     planned===day()?tr('已添加到今日工作','Added to Today'):tr('已安排至 ','Planned for ')+planned)
   }catch(error){
    if(signal.aborted)return
    name.disabled=date.disabled=cancel.disabled=save.disabled=false
    status.textContent=String(error)
    name.focus()
   }
  }
  cancel.onclick=()=>finish()
  form.onsubmit=e=>{e.preventDefault();void submit()}
  form.onkeydown=e=>{
   e.stopPropagation()
   if(e.isComposing||e.keyCode===229)return
   if(e.key==='Escape'){e.preventDefault();if(!save.disabled)finish()}
   if(e.key==='Enter'&&e.target===name){e.preventDefault();if(!e.repeat)void submit()}
  }
  actions.append(date,cancel,save)
  form.append(label,actions)
  box.insertBefore(form,status)
  name.focus()
 },{signal})
 return box
}

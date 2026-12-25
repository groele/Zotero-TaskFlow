import {stepLabel} from '../research/checklist'
import {UI,stages} from './ui'
import type { Project, Task, Profile, Stage } from '../research/contract'

function editor(ui:UI,title:string,save:()=>Promise<void>) {
 const {el,modal,button,tr}=ui
 const body=el('div','fields')
 const submit=el('button','primary',tr('保存','Save'));submit.type='submit'
 const form=el('form','',el('header','',el('h2','',title),button(tr('关闭','Close'),()=>modal.close(),'close','icon',true)),
  body,el('div','message'),el('footer','',button(tr('取消','Cancel'),()=>modal.close()),submit))
 modal.setAttribute('aria-label',title)
 modal.oncancel=e=>{if(submit.disabled)e.preventDefault()}
 form.onsubmit=e=>{
  e.preventDefault()
  if(submit.disabled)return
  if(!modal.open||!modal.contains(form))return
  submit.disabled=true
  form.inert=true
  form.setAttribute('aria-busy','true')
  void ui.run(async()=>{
   try {await save();if(modal.contains(form))modal.close()}
   finally {submit.disabled=false;form.inert=false;form.removeAttribute('aria-busy')}
  })
 }
 modal.replaceChildren(form)
 if(!modal.open)modal.showModal()
 return body
}

export function projectEditor(ui:UI,project?:Project){
 const {tr,el,input}=ui
 const name=input('text',project?.name||'',tr('项目名称','Project name'))
 name.required=true;name.maxLength=120
 const collections=ui.api.collections()
 const picked=new Set(project?.collections||[])
 const body=editor(ui,project?tr('编辑项目','Edit project'):tr('新建项目','New project'),async()=>{
  if(!name.value.trim())throw new Error(tr('请输入项目名称','Enter a project name'))
  const latest=ui.state.projects.find(p=>p.id===project?.id)
  if(project&&JSON.stringify(project)!==JSON.stringify(latest))throw new Error(tr('项目已更改，请重新打开','Project updated. Reopen this editor.'))
  await ui.dispatch({type:'project',id:project?.id,name:name.value.trim(),collections:Array.from(picked)})
  if(!project)ui.go('projects')
  // The library subscriber scans just the changed project on commit.
  // A second full refresh here would also trigger writeback for unrelated papers.
 })
 const list=el('div','checklist'),search=input('search','',tr('搜索分类','Find a collection'))
 search.placeholder=tr('搜索 Zotero 分类','Find a Zotero collection')
 const entries=collections.slice()
 const counter=el('small')
 const updateCount=()=>{counter.textContent=tr('已选分类 ','Linked collections ')+picked.size}
 updateCount()
 search.onkeydown=e=>{if(e.key==='Enter')e.preventDefault()}
 for(const id of picked)if(!entries.some(c=>c.id===id))entries.push({id,name:tr('分类不可用 · ','Unavailable · ')+id})
 let collectionLimit=80
 function rebuild(){
  const q=search.value.trim().toLowerCase()
  const available=entries.filter(c=>c.name.toLowerCase().includes(q))
  list.replaceChildren()
  for(const c of available.slice(0,collectionLimit)){
   const check=input('checkbox',c.id,c.name);check.checked=picked.has(c.id)
   check.onchange=()=>{
    if(check.checked)picked.add(c.id)
    else picked.delete(c.id)
    updateCount()
   }
   list.append(el('label','check',check,c.name))
  }
  if(available.length>collectionLimit)list.append(ui.button(tr('显示更多分类','More collections'),()=>{collectionLimit+=80;rebuild()},undefined,'link'))
  if(!list.childElementCount)list.append(el('p','muted',q?tr('没有匹配的分类','No matching collections'):tr('暂无可选分类，可先创建独立项目。','No collections. You can create a standalone project.')))
 }
 search.oninput=()=>{collectionLimit=80;rebuild();list.scrollTop=0};rebuild()
 body.append(el('label','field',tr('项目名称','Project name'),name),el('h3','',tr('关联 Zotero 分类','Linked Zotero collections'),counter),search,list,
  el('small','',tr('分类中的文献会进入待筛选池，不会自动创建任务。','Linked items appear in the inbox without creating tasks.')))
 name.focus()
}

export function todoEditor(ui:UI){
 const {tr,input,el}=ui
 const name=input('text','',tr('待办事项','To-do'))
 name.required=true
 name.placeholder=tr('记下要做的事…','What needs doing?')
 const planned=input('date',ui.today,tr('计划日期','Plan date'))
 const body=editor(ui,tr('新建待办','New to-do'),async()=>{
  if(!name.value.trim())throw new Error(tr('请输入待办事项','Enter a to-do'))
  await ui.dispatch({type:'todo',title:name.value.trim(),planned:planned.value})
  if(!ui.compact)ui.go(planned.value&&planned.value<=ui.today?'today':'tasks')
 })
 body.append(el('label','field',tr('待办事项','To-do'),name),el('label','field',tr('计划日期','Plan date'),planned))
 name.focus()
}

export function taskEditor(ui:UI,t?:Task,plannedDate=''){
 const {tr,el,input,select,button,labels}=ui
 const name=input('text',t?.title||'',tr('任务名称','Task name'))
 name.required=true;name.placeholder=tr('下一步要做什么？','What is the next step?')
 const project=select([['',tr('未分组','Unassigned')],...ui.projectNames.entries()],t?.projectId??ui.project,tr('科研项目','Project'))
 project.disabled=!!t
 const planned=input('date',t?.planned??plannedDate,tr('计划日期','Plan date'))
 const due=input('date',t?.due||'',tr('截止日期','Deadline'))
 const stage=select(stages.map(s=>[s,labels[s]]),t?.stage||'todo',tr('研读阶段','Stage'))
 const important=input('checkbox','1',tr('重要任务','Important'));important.checked=!!t?.important
 const templates:[Profile,string][]=[['general',tr('通用研读','General')],['theory',tr('理论论文','Theory')],['experiment',tr('实验论文','Experiment')],
  ['review',tr('综述论文','Review')],['algorithm',tr('算法与复现','Reproduction')]]
 const profile=select(templates,t?.profile||'general',tr('精读模板','Template'))
 const fields=el('div','fields'),stepChecks:HTMLInputElement[]=[]
 const profileBlock=()=>{
  fields.replaceChildren()
  if(stage.value!=='deep')return
  fields.append(el('label','field',tr('精读模板','Template'),profile))
  if(!t?.steps.length||profile.value!==(t.profile||'general')){
   fields.append(el('small','',t?.steps.length?tr('更换模板会重建精读清单。','Changing template resets the checklist.'):tr('保存后生成专业精读清单。','Save to create the checklist.')))
  }else{
   t.steps.forEach((s,i)=>{
    const title=stepLabel(s.title,ui.zh)
    if(!stepChecks[i]){stepChecks[i]=input('checkbox','1',title);stepChecks[i].checked=s.done}
    fields.append(el('label','check',stepChecks[i],title))
   })
  }
 }
 stage.onchange=profileBlock;profile.onchange=profileBlock;profileBlock()
 const body=editor(ui,t?.kind==='todo'?tr('待办详情','To-do details'):t?tr('任务详情','Task details'):tr('新建任务','New task'),async()=>{
  if(!name.value.trim())throw new Error(tr('请输入任务名称','Enter a title'))
  const values={title:name.value.trim(),planned:planned.value,due:due.value,important:important.checked,stage:stage.value as Stage,
   ...(stage.value==='deep'?{profile:profile.value as Profile}:{})}
  if(!t){
   await ui.dispatch({type:'create',projectId:project.value,...values})
   if(ui.page==='project'&&ui.project===project.value)ui.go('project',project.value)
   else if(ui.page!=='calendar')ui.go(values.planned===ui.today||values.due===ui.today?'today':'tasks')
  }else{
   const latest=ui.taskMap.get(t.id)
   if(!latest||JSON.stringify(t)!==JSON.stringify(latest))throw new Error(tr('该任务已更新，请重新打开。','Task updated elsewhere. Reopen this editor.'))
   const changes={...values,
    ...(stepChecks.length&&profile.value===(t.profile||'general')?{steps:t.steps.map((s,i)=>({...s,done:stepChecks[i].checked}))}:{})}
   await ui.dispatch({type:'edit',id:t.id,changes})
  }
 })
 body.append(el('label','field',tr('任务名称','Task name'),name))
 if(t?.kind!=='todo')body.append(el('label','field',tr('项目','Project'),project))
 body.append(
  el('div','pair',el('label','field',tr('计划日期','Plan date'),planned),el('label','field',tr('截止日期','Deadline'),due)))
 body.append(el('label','check',important,tr('重要任务','Important')))
 if(t?.kind!=='todo')body.append(el('label','field',tr('研读阶段','Stage'),stage),fields)
 if(t){
  if(t.paperId) {
   const paper=ui.papers.get(t.paperId)
   if(paper?.missing)body.append(el('p','warning',tr('原文献不可用','Source unavailable')))
   else body.append(button(paper?.title||tr('打开文献','Open paper'),()=>ui.api.open(t.paperId!),'book','link'))
   renderResults(ui,body,t.paperId,!!paper?.missing)
  }
 }
 name.focus()
}

function renderResults(ui:UI,body:HTMLElement,paperId:string,missing:boolean){
 const {el,tr,input,button,select}=ui
 const links=ui.state.results.filter(r=>r.paperId===paperId).sort((a,b)=>b.createdAt-a.createdAt)
 const options:[string,string][]=[['',tr('仅文献共享','Shared only')]]
 for(const task of ui.state.tasks)if(task.paperId===paperId){
  options.push([task.id,ui.projectName(task.projectId)+' · '+task.title])
 }
 body.append(el('h3','',tr('文献共享成果','Shared notes & annotations')+' · '+links.length))
 if(!links.length)return
 const search=input('search','',tr('搜索批注和笔记','Search results'))
 search.placeholder=search.getAttribute('aria-label')!
 search.onkeydown=e=>{if(e.key==='Enter')e.preventDefault()}
 const items=el('div','fields')
 const pageSize=12
 let offset=0
 function show(){
  const q=search.value.trim().toLowerCase()
  const rows=links.filter(r=>r.title.toLowerCase().includes(q))
  const visible=rows.slice(offset,offset+pageSize)
  items.replaceChildren()
  if(!rows.length)items.append(el('small','',tr('没有匹配的成果','No matching results')))
  if(rows.length>pageSize){
   const prev=button(tr('上一页','Previous page'),()=>{offset-=pageSize;show()},'prev','icon',true)
   const next=button(tr('下一页','Next page'),()=>{offset+=pageSize;show()},'next','icon',true)
   prev.disabled=offset===0;next.disabled=offset+pageSize>=rows.length
   items.append(el('div','toolbar',prev,el('small','',(offset+1)+'–'+(offset+visible.length)+' / '+rows.length),next))
  }
  const latest=new Map(ui.state.results.map(r=>[r.id,r]))
  for(const link of visible){
   const r=latest.get(link.id)
   if(!r)continue
   const target=select(options,r.taskId||'',tr('成果归属','Assign to'))
   target.onchange=()=>ui.run(async()=>{
    if(target.disabled)return
    target.disabled=true
    try {await ui.dispatch({type:'assign',resultId:r.id,taskId:target.value||undefined})}
    finally {target.value=ui.state.results.find(x=>x.id===r.id)?.taskId||'';target.disabled=false}
   })
   const open=button(r.title,()=>ui.api.open(paperId,r.id),'book','link')
   open.disabled=missing
   items.append(el('div','fields',open,target))
  }
 }
 search.oninput=()=>{offset=0;show()}
 body.append(el('small','',tr('更改成果归属立即生效。','Assignment changes are saved immediately.')))
 if(links.length>pageSize)body.append(search)
 body.append(items)
 show()
}

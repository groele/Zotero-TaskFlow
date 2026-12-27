import type { WorkbenchAPI, Stage, State } from '../research/contract'
import { quickTodo,quickStyle } from './quick-todo'
import { serializePaper } from '../library/connect'
import { focusAction, taskAction, taskError } from '../research/task-changes'

interface Pane {body:HTMLElement; item:any; setEnabled?:(v:boolean)=>void; setSectionSummary?:(s:string)=>void}
interface ViewState {paperId:string; selected:string; query:string; expanded:boolean; page:number}
const ns = 'http://www.w3.org/1999/xhtml'
const pageSize = 8
const theme = `
${quickStyle}
.tf-reading {
  --ink:var(--fill-primary,#253643); --muted:var(--fill-secondary,#596979);
  --accent:#295dc7; --active:#2e62d4; --alert:#a04d17;
  --line:color-mix(in srgb,var(--ink) 14%,transparent);
  --wash:color-mix(in srgb,var(--accent) 8%,transparent);
  display:grid; min-width:0; gap:12px; padding:6px 1px; container-type:inline-size;
  font:14px/1.6 system-ui,"Microsoft YaHei UI",sans-serif; color:var(--ink); overflow-wrap:anywhere;
}
@media(prefers-color-scheme:dark){
  .tf-reading {--ink:var(--fill-primary,#e0e8ee);--muted:var(--fill-secondary,#b2c0cd);
    --accent:#92baff;--alert:#ffb778;--active:#2e62d4;}
}
.tf-reading * {box-sizing:border-box;min-width:0}
.tf-reading .tf-row {display:flex;flex-wrap:wrap;align-items:center;gap:6px}
.tf-reading .tf-metrics {display:grid;grid-template-columns:1fr auto;align-items:center;gap:3px 10px}
.tf-reading .tf-total {font-size:20px;font-weight:600;letter-spacing:.02em}
.tf-reading .tf-counter {text-align:right;font-size:16px;font-weight:600}
.tf-reading .tf-time,.tf-reading .tf-total,.tf-reading .tf-counter{font-variant-numeric:tabular-nums}
.tf-reading .tf-sub {font-size:13px;color:var(--muted)}
.tf-reading .tf-grow {flex:1 1 auto}
.tf-reading .tf-name {flex:1 1 86px;font-size:14px;font-weight:600}
.tf-reading .tf-task {display:grid;gap:11px;padding:12px;border:1px solid var(--line);border-radius:10px}
.tf-reading .tf-running {border-color:color-mix(in srgb,var(--accent) 42%,transparent);background:var(--wash)}
.tf-reading .tf-list {display:grid;gap:8px}
.tf-reading .tf-stage {padding:2px 7px;font-size:13px;font-weight:500;color:var(--accent);background:var(--wash);border-radius:6px}
.tf-reading .tf-task-title{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:3;overflow:hidden;line-height:1.55}
.tf-reading .tf-time {color:var(--accent);font-weight:600}
.tf-reading .tf-risk {color:var(--alert)}
.tf-reading :is(button,input,select) {
  font:inherit;color:inherit;max-width:100%;min-height:32px;border-radius:7px;
  margin:0;padding:4px 8px;border:1px solid var(--line);background:transparent
}
.tf-reading button {appearance:none;cursor:pointer;white-space:normal}
.tf-reading button:hover:not(:disabled){border-color:var(--accent);background:var(--wash);color:var(--accent)}
.tf-reading button:active:not(:disabled){transform:translateY(1px)}
.tf-reading button:disabled{opacity:.65;cursor:default}
.tf-reading button.tf-primary{color:white;border-color:var(--active);background:var(--active);padding-inline:13px}
.tf-reading button.tf-primary:hover:not(:disabled){background:#214da9;color:white}
.tf-reading button.tf-quiet{border-color:transparent;color:var(--accent);padding:4px 5px}
.tf-reading :is(button,input,select,summary):focus-visible {outline:2px solid var(--accent);outline-offset:1px}
.tf-reading select{flex:1 1 114px}
.tf-reading select option{background:Canvas;color:CanvasText}
.tf-reading input[type=search]{width:100%;margin-top:8px}
.tf-reading details,.tf-reading .tf-footer{border-top:1px solid var(--line);padding-top:9px}
.tf-reading summary{cursor:pointer;font-weight:600}
.tf-reading .tf-footer button{flex:1 1 85px;color:var(--muted)}
.tf-reading .tf-result{width:100%;border:0;border-radius:5px;text-align:start;display:grid;gap:5px;padding:9px 4px}
.tf-reading .tf-result+.tf-result{border-top:1px solid var(--line)}
.tf-reading .tf-excerpt{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden}
.tf-reading .tf-pages{display:flex;align-items:center;justify-content:space-between;gap:6px;margin-top:5px}
.tf-reading [hidden]{display:none!important}
@container (width < 310px){
 .tf-reading .tf-actions button{flex:1 1 41%}
}
@container (width < 235px){
 .tf-reading .tf-task{padding:9px}
 .tf-reading .tf-row{gap:5px}
 .tf-reading .tf-total{font-size:17px}
}
`
const pad = (n:number) => String(n).padStart(2,'0')
function localDay(){
  const d=new Date()
  return [d.getFullYear(),pad(d.getMonth()+1),pad(d.getDate())].join('-')
}
function clock(ms:number){
  const seconds=Math.max(0,Math.floor(ms/1000))
  return [Math.floor(seconds/3600),Math.floor(seconds/60)%60,seconds%60].map(pad).join(':')
}

export function registerSection(z:any,api:WorkbenchAPI,icon:string){
 const zh=String(z.locale??'').startsWith('zh')
 const tr=(cn:string,en:string)=>zh?cn:en
 const labels:Record<Stage,string>={todo:tr('待读','To read'),skim:tr('泛读','Skimming'),deep:tr('精读','In depth'),done:tr('完成','Done')}
 const views=new Map<HTMLElement,()=>void>()
 const drafts=new WeakMap<HTMLElement,ViewState>()
 // Fluent may load after a custom section is connected, especially on hot install.
 function ensureHeader(body:HTMLElement){
   const section=body.closest('collapsible-section')
   if(section&&!section.getAttribute('label')?.trim()){
     section.setAttribute('label',tr('研读任务','Reading tasks'))
   }
 }
 function dispose({body}:Pane){views.get(body)?.();views.delete(body)}
 function render(p:Pane){
   ensureHeader(p.body)
   dispose(p)
   const {body}=p, item=p.item?.topLevelItem||p.item
   body.replaceChildren()
   if(!item?.isRegularItem?.()||item.deleted)return
   const paper=serializePaper(item)
   const doc=body.ownerDocument
   const w=doc.defaultView!
   const saved=drafts.get(body)
   const draft=saved?.paperId===paper.id?saved:{paperId:paper.id,selected:'',query:'',expanded:false,page:0}
   drafts.set(body,draft)
   const lifetime=new w.AbortController()
   const quick=quickTodo(doc,api,tr,lifetime.signal)
   let frame=new w.AbortController()
   let signature=''
   let globalFocus:State['focus']=null
   function el<K extends keyof HTMLElementTagNameMap>(parent:HTMLElement,tag:K,text='',cls=''){
     const n=doc.createElementNS(ns,tag) as HTMLElementTagNameMap[K]
     n.textContent=text
     if(cls)n.className=cls
     parent.append(n)
     return n
   }
   function paint(s:State){
     if(lifetime.signal.aborted)return
     globalFocus=s.focus
     const tasks=s.tasks.filter(t=>t.paperId===paper.id)
     const results=s.results.filter(r=>r.paperId===paper.id)
     const focus=s.focus&&tasks.some(t=>t.id===s.focus?.taskId)?s.focus:null
     const today=localDay()
     const next=JSON.stringify([tasks,results,s.projects,focus,today])
     if(signature===next)return
     signature=next
     const previous=doc.activeElement as HTMLInputElement|null
     const focused=previous&&body.contains(previous)?previous.dataset.tfControl:undefined
     const cursor=focused==='search'||focused==='todo-title'?previous?.selectionStart:null
     const end=focused==='search'||focused==='todo-title'?previous?.selectionEnd:null
     frame.abort()
     frame=new w.AbortController()
     const {signal}=frame
     body.replaceChildren()
     const box=el(body,'div','','tf-reading')
     el(box,'style',theme)
     const status=el(box,'div','','tf-risk')
     status.hidden=true
     status.setAttribute('role','status')
     const button=(parent:HTMLElement,text:string,fn:()=>unknown,cls='',key='')=>{
       const btn=el(parent,'button',text,cls)
       btn.type='button'
       if(key)btn.dataset.tfControl=key
       btn.addEventListener('click',async()=>{
         btn.disabled=true
         status.hidden=true
         try{await fn()}
         catch(e){
           if(lifetime.signal.aborted)return
           const feedback=signal.aborted?body.querySelector<HTMLElement>('.tf-reading > .tf-risk'):status
           if(feedback){feedback.hidden=false;feedback.textContent=taskError(e,zh)}
         }
         finally{if(!signal.aborted)btn.disabled=false}
       },{signal})
       return btn
     }
     const row=(parent:HTMLElement,extra='')=>el(parent,'div','','tf-row '+extra)
     const metrics=el(box,'div','','tf-metrics')
     el(metrics,'span',tr('累计研读','Reading time'),'tf-sub')
     el(metrics,'span',tr('已完成','Completed'),'tf-sub')
     const total=el(metrics,'strong','','tf-total')
     const done=tasks.filter(t=>t.stage==='done').length
     el(metrics,'strong',done+' / '+tasks.length,'tf-counter')
     const elapsed=tasks.reduce((n,t)=>n+t.elapsed,0)
     const projectNames=new Map(s.projects.map(x=>[x.id,x.name]))
     const unassigned=tr('未分组','Unassigned')
     const names=new Map(tasks.map(t=>[t.id,projectNames.get(t.projectId)||unassigned]))
     const list=el(box,'div','','tf-list')
     if(!tasks.length)el(list,'span',tr('选择项目，为这篇文献安排研读。','Choose a project to start reading.'),'tf-sub')
     const clocks=new Map<string,HTMLElement>()
     p.setSectionSummary?.(tasks.length+' '+tr('项任务','tasks'))
     for(const t of tasks){
       const running=focus?.taskId===t.id
       const card=el(list,'div','','tf-task'+(running?' tf-running':''))
       const head=row(card)
       el(head,'strong',names.get(t.id),'tf-name')
       el(head,'span',labels[t.stage],'tf-stage')
       const title=el(card,'span',t.title,'tf-task-title')
       title.title=t.title
       const meta=row(card)
       const timer=el(meta,'span',clock(t.elapsed),running?'tf-time':'tf-sub')
       timer.setAttribute('aria-label',tr('任务研读时长','Task reading time'))
       clocks.set(t.id,timer)
       const overdue=!!t.due&&t.due<today&&t.stage!=='done'
       if(t.due)el(meta,'span',(overdue?tr('已逾期 · ','Overdue · '):tr('截止 ','Due '))+t.due,overdue?'tf-risk':'tf-sub')
       const actions=row(card,'tf-actions')
       if(t.stage!=='done'){
         button(actions,running?tr('暂停','Pause'):tr('专注','Focus'),()=>api.dispatch(focusAction({focus:globalFocus},{type:running?'stop':'start',id:t.id})),'tf-primary','focus-'+t.id)
         const planned=!!t.planned&&t.planned<=today
         const add=button(actions,planned?tr('已在今日','In My Day'):tr('加入今天','Add to My Day'),
           ()=>api.dispatch(taskAction(t,{planned:localDay()})),'','today-'+t.id)
         add.disabled=planned
         if(t.stage!=='deep')button(actions,labels.deep,()=>api.dispatch(taskAction(t,{stage:'deep'})),'tf-quiet')
         button(actions,labels.done,()=>api.dispatch(taskAction(t,{stage:'done'})),'tf-quiet')
       }else button(actions,tr('重新研读','Reopen'),()=>api.dispatch(taskAction(t,{stage:t.steps.length?'deep':'skim'})),'tf-quiet')
     }
     const active=tasks.find(t=>t.id===focus?.taskId)
     function tick(){
       if(localDay()!==today){paint(api.snapshot());return}
       const live=focus?Math.max(0,Date.now()-focus.since):0
       total.textContent=clock(elapsed+live)
       if(active)clocks.get(active.id)!.textContent=clock(active.elapsed+live)
     }
     tick()
     const timer=w.setInterval(tick,focus?1000:60000)
     signal.addEventListener('abort',()=>w.clearInterval(timer),{once:true})
     const occupied=new Set(tasks.map(t=>t.projectId))
     const choices=[{id:'',name:unassigned},...s.projects].filter(x=>!occupied.has(x.id))
     if(choices.length){
       const add=row(box)
       const select=el(add,'select')
       select.dataset.tfControl='project'
       select.setAttribute('aria-label',tr('科研项目','Project'))
       for(const x of choices)el(select,'option',x.name).value=x.id
       if(choices.some(x=>x.id===draft.selected))select.value=draft.selected
       draft.selected=select.value
       select.addEventListener('change',()=>{draft.selected=select.value},{signal})
       button(add,tr('加入研读','Add task'),()=>api.dispatch({type:'create',paper,projectId:select.value,title:paper.title}),tasks.length?'':'tf-primary')
     }
     if(results.length){
       const detail=el(box,'details')
       el(detail,'summary',tr('批注与笔记','Annotations and notes')+' · '+results.length)
       let built=false
       const expand=()=>{
         draft.expanded=detail.open
         if(!draft.expanded||built)return
         built=true
         const search=el(detail,'input')
         search.type='search'
         search.dataset.tfControl='search'
         search.placeholder=tr('搜索批注与笔记','Search notes and annotations')
         search.setAttribute('aria-label',search.placeholder)
         search.value=draft.query
         const hits=el(detail,'div')
         const pages=el(detail,'div','','tf-pages')
         const prev=el(pages,'button',tr('上一页','Previous'),'tf-quiet')
         const number=el(pages,'span','','tf-sub')
         const more=el(pages,'button',tr('下一页','Next'),'tf-quiet')
         prev.type=more.type='button'
         prev.addEventListener('click',()=>{draft.page--;show()},{signal})
         more.addEventListener('click',()=>{draft.page++;show()},{signal})
         const sorted=results.slice().sort((a,b)=>b.createdAt-a.createdAt)
         const show=()=>{
           hits.replaceChildren()
           const q=draft.query.trim().toLocaleLowerCase()
           const matches=q?sorted.filter(r=>r.title.toLocaleLowerCase().includes(q)):sorted
           const last=Math.max(0,Math.ceil(matches.length/pageSize)-1)
           draft.page=Math.min(last,Math.max(draft.page,0))
           pages.hidden=!last
           prev.disabled=draft.page===0
           more.disabled=draft.page===last
           number.textContent=(draft.page+1)+' / '+(last+1)
           if(!matches.length)el(hits,'div',tr('未找到匹配的成果','No matches'),'tf-sub')
           for(const r of matches.slice(draft.page*pageSize,(draft.page+1)*pageSize)){
             const link=el(hits,'button','','tf-result')
             link.type='button'
             link.dataset.result=r.id
             const type=r.kind==='note'?tr('笔记','Note'):tr('批注','Annotation')
             el(link,'span',type+' · '+(names.get(r.taskId||'')||tr('文献共享','Shared')),'tf-sub')
             el(link,'span',r.title,'tf-excerpt')
           }
         }
         hits.addEventListener('click',e=>{
           const id=(e.target as Element)?.closest?.('[data-result]')?.getAttribute('data-result')
           if(id)api.open(paper.id,id)
         },{signal})
         search.addEventListener('input',()=>{
           draft.query=search.value
           draft.page=0
           show()
         },{signal})
         show()
       }
       detail.addEventListener('toggle',expand,{signal})
       if(draft.expanded){detail.open=true;expand()}
     }
     box.append(quick)
     const footer=row(box,'tf-footer')
     button(footer,tr('今日工作','My Day'),()=>api.openWindow('main'))
     button(footer,tr('伴读窗口','Companion'),()=>api.openWindow('companion'))
     if(focused){
       const replacement=Array.from(box.querySelectorAll<HTMLElement>('[data-tf-control]')).find(n=>n.dataset.tfControl===focused)
       replacement?.focus({preventScroll:true})
       if(replacement&&cursor!=null)(replacement as HTMLInputElement).setSelectionRange(cursor,end??cursor)
     }
   }
   paint(api.snapshot())
   const unsubscribe=api.subscribe(paint)
   views.set(body,()=>{lifetime.abort();frame.abort();unsubscribe()})
   w.addEventListener('unload',()=>dispose(p),{once:true,signal:lifetime.signal})
 }
 const id=z.ItemPaneManager.registerSection({
   paneID:'taskflow-research',pluginID:'taskflow@groele.org',
   header:{l10nID:'taskflow-research-header',l10nArgs:'{}',icon},sidenav:{l10nID:'taskflow-research-sidenav',icon},
   onInit:({body}:Pane)=>{
     ensureHeader(body)
     const host=body.ownerDocument.defaultView as any
     host?.MozXULElement?.insertFTLIfNeeded?.('taskflow.ftl')
   },
   onItemChange:(p:Pane)=>{ensureHeader(p.body);dispose(p);p.setEnabled?.(!!(p.item?.topLevelItem||p.item)?.isRegularItem?.())},
   onRender:render,onDestroy:dispose
 })
 return ()=>{for(const fn of views.values())fn();views.clear();if(id)z.ItemPaneManager.unregisterSection(id)}
}

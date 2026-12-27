import type { WorkbenchAPI, State, Task, Paper, Command, Stage, Navigation } from '../research/contract'
import { taskError } from '../research/task-changes'

export type Page = Navigation['page']
export const stages:Stage[] = ['todo','skim','deep','done']
export function day(d=new Date()) {
 return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')
}
export function clock(ms:number) {
 const seconds=Math.floor(Math.max(0,ms)/1000)
 return [Math.floor(seconds/3600),Math.floor(seconds/60)%60,seconds%60].map(x=>String(x).padStart(2,'0')).join(':')
}
export function dueNow(t:Task,today:string) {return t.stage!=='done' && !!t.due && t.due<=today}
export function onToday(t:Task,today:string) {return t.stage!=='done' && (!!t.planned && t.planned<=today || dueNow(t,today))}
const icons={
 brand:'M3 6.5 12 3l9 3.5-9 3.6zM3 11l9 3.6 9-3.6M3 15.5l9 3.6 9-3.6',
 stop:'M6 6h12v12H6z',
 time:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 6v6l4 2',
 chevron:'M6 9l6 6 6-6',
 today:'M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0M9 12l2 2 4-4',
 projects:'M3 18V6h7l2 2h9v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z',
 pool:'M3 14l3-9h12l3 9v5H3zM3 14h5l2 2h4l2-2h5',
 tasks:'M9 6h12M9 12h12M9 18h12M3 5l1 1 2-2M3 11l1 1 2-2M3 17l1 1 2-2',
 board:'M3 4h18v16H3zM9 4v16m6-16v16',
 calendar:'M4 6h16v14H4zM4 10h16M8 4v4m8-4v4',
 matrix:'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
 review:'M4 3v17h17M8 16V9m5 7V5m5 11v-5',
 popout:'M10 5H4v15h15v-6M14 3h7v7M21 3 11 13',
 dock:'M3 5h18v15H3zM3 10h18M8 5v5M14 5v5',
 companion:'M3 4h18v16H3zM13 10h8v10h-8z',
 plus:'M12 5v14M5 12h14', play:'M7 4v16l12-8Z', pause:'M8 5v14m8-14v14',
 book:'M3 5q5-2 9 1 4-3 9-1v14q-4-2-9 1-4-3-9-1zM12 6v14',
 refresh:'M20 11a8 8 0 1 0-1 6M20 4v7h-7',
 search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6',
 close:'M6 6l12 12M18 6 6 18', prev:'M14 6l-6 6 6 6', next:'M10 6l6 6-6 6',
 done:'M4 12l5 5L20 6', edit:'M4 16 16 4l4 4L8 20H4ZM13 7l4 4', flag:'M5 21V4h14l-3 4 3 5H5',
 menu:'M4 6h16M4 12h16M4 18h16',
}
type Child=Node|string|null|undefined|false
type Key=keyof typeof icons
export class UI {
 state:State
 page:Page='today'
 project=''
 poolProject=''
 filter:Navigation['filter']='all'
 query=''
 month=new Date()
 reviewDays:7|30=7
 limit=60
 today=day()
 taskFilter:Navigation['taskFilter']='all'
 planning=false
 scheduling=false
 planDate=''
 schedule=new Map<string,string>()
 selected=new Set<string>()
 collapsed=new Set<string>()
 expandedDays=new Set<string>()
 issue=''
 taskMap=new Map<string,Task>()
 papers=new Map<string,Paper>()
 projectNames=new Map<string,string>()
 render=()=>{}
 active=true
 readonly doc:Document
 readonly win:Window & typeof globalThis
 readonly zh:boolean
 readonly body:HTMLElement
 readonly alert:HTMLElement
 readonly modal:HTMLDialogElement
 readonly abort:AbortController
 private noticeTimer?:number
 constructor(readonly root:HTMLElement,readonly api:WorkbenchAPI,readonly compact:boolean) {
  this.doc=root.ownerDocument
  this.win=this.doc.defaultView!
  this.zh=this.win.navigator.language.toLowerCase().startsWith('zh')
  this.abort=new this.win.AbortController()
  this.state=api.snapshot()
  this.body=this.el('div','tf-layout')
  this.alert=this.el('div','tf-notice')
  this.alert.setAttribute('role','status')
  this.modal=this.el('dialog','tf-dialog')
  this.root.classList.add('tf')
  this.root.classList.toggle('companion',compact)
  this.root.replaceChildren(this.body,this.alert,this.modal)
 }
 sync(state:State) {
  this.state=state
  this.taskMap=new Map(state.tasks.map(t=>[t.id,t]))
  this.papers=new Map(state.papers.map(p=>[p.id,p]))
  this.projectNames=new Map(state.projects.map(p=>[p.id,p.name]))
 }
 tr=(zh:string,en:string)=>this.zh?zh:en
 get labels() {
  const t=this.tr
  return {today:t('今日工作','Today'),projects:t('项目总览','Projects'),tasks:t('全部任务','All tasks'),pool:t('待筛选文献','Reading inbox'),
   calendar:t('日历','Calendar'),matrix:t('四象限','Priorities'),board:t('研读看板','Reading board'),review:t('统计复盘','Review'),
   project:this.projectName(this.project),todo:t('待读','To read'),skim:t('泛读','Skimming'),deep:t('精读','Deep reading'),done:t('已完成','Completed')}
 }
 projectName=(id:string)=>this.projectNames.get(id)||this.tr('未分组','Unassigned')
 time=(ms:number)=>ms<60000?Math.floor(ms/1000)+this.tr(' 秒',' s'):Math.floor(ms/60000)+this.tr(' 分钟',' min')
 title=(t:Task)=>[t.title,t.kind==='todo'?this.tr('日常待办','To-do'):this.projectName(t.projectId),t.paperId&&this.papers.get(t.paperId)?.author].join(' ')
 matches=(value:string)=>value.toLowerCase().includes(this.query.trim().toLowerCase())
 el=<K extends keyof HTMLElementTagNameMap>(tag:K,cls='',...parts:Child[])=>{
  const e=this.doc.createElement(tag)
  if(cls)e.className=cls
  for(const item of parts)if(item)e.append(item)
  return e
 }
 icon=(key:Key)=>{
  const s=this.doc.createElementNS('http://www.w3.org/2000/svg','svg'), p=this.doc.createElementNS(s.namespaceURI,'path')
  s.setAttribute('viewBox','0 0 24 24');s.setAttribute('aria-hidden','true')
  p.setAttribute('d',icons[key]);s.append(p);return s
 }
 button=(name:string,run:()=>unknown,key?:Key,style='',only=false)=>{
  const b=this.el('button',style,key&&this.icon(key),!only&&name)
  b.type='button'; b.title=name;b.setAttribute('aria-label',name)
  b.onclick=()=>this.run(run)
  return b
 }
 async run(fn:()=>unknown) {
  try {await fn()} catch(err) {this.notice(taskError(err,this.zh),true)}
 }
 notice(message:string,error=false) {
  if(!this.active)return
  const node=this.modal.open?this.modal.querySelector<HTMLElement>('.message')||this.alert:this.alert
  node.textContent=message;node.classList.toggle('error',error)
  if(node===this.alert) {
   this.win.clearTimeout(this.noticeTimer)
   this.noticeTimer=this.win.setTimeout(()=>{node.textContent=''},error?9000:3200)
  }
 }
 dispatch=async(cmd:Command)=>{
  const before=this.state.revision
  await this.api.dispatch(cmd)
  if(this.active && this.state.revision===before)this.refresh()
 }
 refresh=()=>{this.sync(this.api.snapshot());this.render()}
 go=(page:Page,project='')=>{
  this.taskFilter='all';this.planning=false;this.schedule.clear();this.planDate=''
  this.page=page;this.project=project;this.poolProject=page==='pool'?project:''
  this.expandedDays.clear();this.query='';this.filter='all';this.limit=60;this.selected.clear();this.root.classList.remove('expanded')
  this.render();this.body.querySelector('main')?.scrollTo?.(0,0)
 }
 select=(options:[string,string][],value:string,name:string)=>{
  const field=this.el('select')
  field.setAttribute('aria-label',name)
  for(const [id,text] of options){const o=this.el('option','',text);o.value=id;field.append(o)}
  field.value=value;return field
 }
 input=(type:string,value:string,name:string)=>{
  const field=this.el('input')
  field.type=type;field.value=value;field.setAttribute('aria-label',name);return field
 }
 cleanup() {
  this.active=false; this.win.clearTimeout(this.noticeTimer); this.abort.abort();this.root.replaceChildren()
 }
}

import type { Store, WorkbenchAPI } from '../research/contract'
import { connect } from '../library/connect'
import { openStore, restoreStore } from '../research/store'
import { registerSection } from './section'

declare const Zotero:any, ChromeUtils:any, IOUtils:any, PathUtils:any, Services:any, version:string
const base='chrome://taskflow/content/'
const icon=base+'icons/taskflow.svg'
const env={ChromeUtils, IOUtils, PathUtils, dir:Zotero.DataDirectory.dir}
const cn=String(Zotero.locale || Zotero.getMainWindow()?.navigator.language).startsWith('zh')
const tr=(zh:string,en:string)=>cn?zh:en
const log=(err:unknown)=>Zotero.logError(err)
type Mode='main'|'companion'
type Database=Store & {backup():Promise<void>}

function launch(){
 const windows=new Map<Mode,Window>()
 const controls=new Map<any,()=>void>()
 const cleaners:(()=>void)[]=[]
 let stopped=false, store:Database|undefined, failed=false
 let library:ReturnType<typeof connect>|undefined
 const warnings=new Set<(message:string)=>void>()
 let issue=''
 function notify(message:string){
   issue=message
   for(const handler of warnings)try{handler(message)}catch{warnings.delete(handler)}
 }
 function libraryError(){
   if(!stopped)notify(tr('部分文献操作未完成，请检查原文、笔记和写入权限。','Some library operations failed. Check sources, note edits and permissions.'))
 }
 let ending:Promise<void>|undefined
 const db=()=>{
   if(!store || stopped) throw new Error('TaskFlow unavailable')
   return store
 }
 function openWindow(mode:Mode='main'){
   if(stopped)return
   if(!store){
     Services.prompt.alert(null,'Zotero TaskFlow',failed?
       tr('数据库无法打开。请在 TaskFlow 设置中从备份恢复。','Storage unavailable. Restore a backup in TaskFlow preferences.'):
       tr('正在加载工作台，请稍候。','Workspace is loading.'))
     return
   }
   const previous=windows.get(mode)
   if(previous && !previous.closed){previous.focus();return}
   const size=mode==='main'?'width=1190,height=800,centerscreen':'width=420,height=675'
   const win=Services.ww.openWindow(Zotero.getMainWindow(),base+'index.html?mode='+mode,
      'TaskFlow_'+mode,'chrome,dialog=no,all,resizable=yes,minimizable=yes,'+size,{Zotero})
   windows.set(mode,win)
   win.addEventListener('load',()=>{
     win.addEventListener('unload',()=>{if(windows.get(mode)===win)windows.delete(mode)},{once:true})
   },{once:true})
   win.focus()
 }
 const app:WorkbenchAPI & {
    version:string; ready?:Promise<void>; shutdown:()=>Promise<void>; backup:()=>Promise<void>
    restore:()=>Promise<void>; unavailable:()=>boolean; attach:(w:any)=>void; detach:(w:any)=>void
 }={
   version,openWindow,
   snapshot:()=>db().snapshot(),subscribe:listener=>db().subscribe(listener),
   dispatch:cmd=>db().dispatch(cmd),
   onLibraryError(fn){warnings.add(fn);fn(issue);return ()=>{warnings.delete(fn)}},
   async refresh(){
     if(!library)throw Error(tr('文献服务暂不可用，请重新启动 Zotero。','Restart Zotero to reconnect the library.'))
     await library.refresh()
     notify('')
   },
   collections:()=>library?.collections()??[],
   open:(paperId,resultId)=>library?library.open(paperId,resultId):libraryError(),
   backup:()=>db().backup(),unavailable:()=>failed,
   async restore(){
     if(!failed || stopped)throw Error('Recovery unavailable')
     failed=false
     try{await restoreStore(env);await startData()}catch(e){failed=true;throw e}
   },
   attach,detach,
   shutdown(){
     return ending??=shutdown()
   }
 }
 function detach(win:any){controls.get(win)?.();controls.delete(win)}
 function attach(win:any){
    if(!win||win.closed||stopped||controls.has(win))return
    const doc=win.document
    win.MozXULElement?.insertFTLIfNeeded?.('taskflow.ftl')
    const controller=new win.AbortController()
    const signal=controller.signal
    let handle:number|undefined,button:any
    const inject=(attempt:number)=>{
      const toolbar=doc.getElementById('zotero-items-toolbar')||doc.getElementById('zotero-tb')
      if(!toolbar){
        if(attempt<25)handle=win.setTimeout(()=>inject(attempt+1),200)
        return
      }
      button=doc.createXULElement('toolbarbutton')
      button.id='taskflow-toolbar-button'
      button.setAttribute('image',icon)
      button.setAttribute('class','zotero-tb-button toolbarbutton-1 chromeclass-toolbar-additional')
      button.setAttribute('label','Zotero TaskFlow')
      button.setAttribute('tooltiptext',tr('打开今日工作','Open My Day')+' (Ctrl+Alt+T)')
      button.addEventListener('command',()=>openWindow(),{signal})
      toolbar.appendChild(button)
    }
    controls.set(win,()=>{controller.abort();win.clearTimeout(handle);button?.remove()})
    win.addEventListener('unload',()=>detach(win),{once:true,signal})
    win.addEventListener('keydown',(e:KeyboardEvent)=>{
      if(e.ctrlKey&&e.altKey&&!e.shiftKey&&e.code==='KeyT'&&!e.repeat){e.preventDefault();openWindow()}
    },{signal})
    inject(0)
 }
 async function startData(){
    const opened=await openStore(env)
    if(stopped){await opened.close();return}
    store=opened
    try{
      library=connect(Zotero,opened,libraryError)
      try{cleaners.push(registerSection(Zotero,app,icon))}catch(e){log(e)}
    }catch(e){
      log(e);libraryError();return
    }
    await library.refresh().catch(log)
 }
 async function init(){
    await Zotero.uiReadyPromise
    if(stopped)return
    for(const win of Zotero.getMainWindows?.()??[Zotero.getMainWindow()])attach(win)
    try{
      const id=await Zotero.PreferencePanes.register({
       pluginID:'taskflow@groele.org',id:'taskflow-research-settings',src:base+'preferences.xhtml',
       label:'Zotero TaskFlow',image:icon,scripts:[base+'scripts/preferences.js'],
       stylesheets:[base+'assets/preferences.css'],defaultXUL:true
      })
      if(id)cleaners.push(()=>Zotero.PreferencePanes.unregister(id))
    }catch(e){log(e)}
    if(stopped)return
    try{await startData()}catch(e){failed=true;log(e)}
 }
 async function shutdown(){
    stopped=true
    await app.ready?.catch(log)
    for(const win of windows.values())if(!win.closed)win.close()
    windows.clear()
    for(const win of controls.keys())detach(win)
    for(const clean of cleaners.splice(0))try{clean()}catch(e){log(e)}
    warnings.clear()
    try{await library?.dispose()}catch(e){log(e)}
    await store?.close().catch(log)
    if(Zotero.TaskFlow===app)delete Zotero.TaskFlow
 }
 Zotero.TaskFlow=app
 app.ready=init().catch(e=>{failed=true;log(e)})
}
launch()

import { archives } from './archives'
import type { ResearchStore } from '../research/store'
import type { WorkbenchAPI } from '../research/contract'
import { connect } from '../library/connect'
import { openStore, restoreStore } from '../research/store'
import { WorkspaceWindows } from './workspace-windows'
import { registerSection } from './section'

declare const Zotero:any, ChromeUtils:any, IOUtils:any, PathUtils:any, Services:any, version:string
const base='chrome://taskflow/content/'
const icon=base+'icons/taskflow.svg'
const env={ChromeUtils, IOUtils, PathUtils, dir:Zotero.DataDirectory.dir,
 schedule(callback:()=>void,delay:number){
   const timer=setTimeout(callback,delay)
   return ()=>clearTimeout(timer)
 },
 reportCacheError:(error:unknown)=>Zotero.logError(error)
}
const cn=String(Zotero.locale || Zotero.getMainWindow()?.navigator.language).startsWith('zh')
const tr=(zh:string,en:string)=>cn?zh:en
const log=(err:unknown)=>Zotero.logError(err)
type Mode='main'|'companion'
type Database=ResearchStore

function launch(){
 const workspace=new WorkspaceWindows(base,owner=>Services.ww.openWindow(owner,base+'index.html?mode=window',
   '_blank','chrome,dialog=no,all,resizable=yes,minimizable=yes,width=720,height=680',{Zotero}),
   windowed=>app.dispatch({type:'layout',windowed}),log)
 let windowed=false
 let companion:Window|undefined
 const controls=new Map<any,()=>void>()
 const cleaners:(()=>void)[]=[]
 let stopped=false, store:Database|undefined, failed=false
 let library:ReturnType<typeof connect>|undefined
 const warnings=new Set<(message:string)=>void>()
 let issue=''
 let conflicts=0
 function showConflicts(count:number){
   const previous=conflicts
   conflicts=count
   if(count)notify(tr(`有 ${count} 篇合并文献待核对。请检查重复任务或未随文献移入的成果，原记录已保留。`,
     `${count} merged sources need review. Check duplicate tasks or unmoved results. Original records are kept.`))
   else if(previous)notify('')
 }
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
 const archive = archives({Zotero,IOUtils,PathUtils},version,db,()=>failed)
 function openWindow(mode:Mode='main',owner=Zotero.getMainWindow()){
   if(stopped)return
   if(!store){
     Services.prompt.alert(null,'Zotero TaskFlow',failed?
       tr('数据库无法打开。请在 TaskFlow 设置中从备份恢复。','Storage unavailable. Restore a backup in TaskFlow preferences.'):
       tr('正在加载工作台，请稍候。','Workspace is loading.'))
     return
   }
   if(mode==='main'){
     try{workspace.open(owner,windowed)}catch(error){
       log(error)
       Services.prompt.alert(null,'Zotero TaskFlow',tr('无法打开工作台，请重新打开 Zotero 主窗口。','Cannot open the workspace. Reopen the Zotero main window.'))
     }
     return
   }
   if(companion&&!companion.closed){companion.focus();return}
   const win=Services.ww.openWindow(owner,base+'index.html?mode=companion',
      'TaskFlow_companion','chrome,dialog=no,all,resizable=yes,minimizable=yes,width=420,height=675',{Zotero})
   companion=win
   win.addEventListener('load',()=>{
     win.addEventListener('unload',()=>{if(companion===win)companion=undefined},{once:true})
   },{once:true})
   win.focus()
 }
 const app:WorkbenchAPI & {
    archive:typeof archive; version:string; ready?:Promise<void>; shutdown:()=>Promise<void>; backup:()=>Promise<void>
    restore:()=>Promise<void>; unavailable:()=>boolean; attach:(w:any)=>void; detach:(w:any)=>void
 }={
   version,openWindow,archive,
   switchWorkspace:(source,navigation)=>workspace.move(source,navigation),
   navigation:view=>workspace.navigation(view),
   workspaceReady:view=>{void workspace.ready(view)},
   snapshot:()=>db().snapshot(),subscribe:listener=>db().subscribe(listener),
   async dispatch(cmd){
     if(cmd.type==='relink')throw Error('Only verified native library relations can relink tasks')
     await db().dispatch(cmd)
     if(cmd.type==='layout')windowed=cmd.windowed
   },
   onLibraryError(fn){warnings.add(fn);fn(issue);return ()=>{warnings.delete(fn)}},
   async refresh(){
     if(!library)throw Error(tr('文献服务暂不可用，请重新启动 Zotero。','Restart Zotero to reconnect the library.'))
     await library.refresh()
     if(!conflicts)notify('')
   },
   collections:()=>library?.collections()??[],
   open:(paperId,resultId)=>library?library.open(paperId,resultId):libraryError(),
   async backup(){await db().backup();await archive.save()},unavailable:()=>failed,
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
 function detach(win:any){workspace.detach(win);controls.get(win)?.();controls.delete(win)}
 function attach(win:any){
    if(!win||win.closed||stopped||controls.has(win))return
    const doc=win.document
    win.MozXULElement?.insertFTLIfNeeded?.('taskflow.ftl')
    const controller=new win.AbortController()
    const signal=controller.signal
    let observer:MutationObserver|undefined,button:any
    const inject=()=>{
      const toolbar=doc.getElementById('zotero-items-toolbar')||doc.getElementById('zotero-tb')
      if(!toolbar||signal.aborted||button)return
      observer?.disconnect()
      button=doc.createXULElement('toolbarbutton')
      button.id='taskflow-toolbar-button'
      button.setAttribute('image',icon)
      button.setAttribute('class','zotero-tb-button toolbarbutton-1 chromeclass-toolbar-additional')
      button.setAttribute('label','Zotero TaskFlow')
      button.setAttribute('tooltiptext',tr('打开工作台','Open workspace')+' (Ctrl+Alt+T)')
      button.addEventListener('command',()=>openWindow('main',win),{signal})
      const boundary=Array.from<Element>(toolbar.children).find(node=>
        node.localName==='toolbarspring'||(node.localName==='spacer'&&Number(node.getAttribute('flex'))>0)||
        node.matches('#zotero-tb-search-spinner,#zotero-tb-search,#zotero-tb-search-textbox,quick-search-textbox,.zotero-search-box'))
      toolbar.insertBefore(button,boundary??null)
      // XUL may use the intrinsic asset size inside the host toolbar.
      const glyph=button.querySelector('.toolbarbutton-icon, image, img')
      if(glyph)Object.assign(glyph.style,{width:'20px',height:'20px',maxWidth:'20px',maxHeight:'20px'})
    }
    controls.set(win,()=>{controller.abort();observer?.disconnect();button?.remove()})
    win.addEventListener('unload',()=>detach(win),{once:true,signal})
    win.addEventListener('keydown',(e:KeyboardEvent)=>{
      if(e.ctrlKey&&e.altKey&&!e.shiftKey&&e.code==='KeyT'&&!e.repeat){e.preventDefault();openWindow('main',win)}
    },{signal})
    inject()
    // When Zotero restores a reader first, the library may not mount until much later.
    if(!button){
      observer=new win.MutationObserver(inject) as MutationObserver
      observer.observe(doc.documentElement,{childList:true,subtree:true})
    }
 }
 async function startData(){
    const undo=await archive.pending(env)
    let switched=!!undo
    let opened:ResearchStore
    try {
      opened=await openStore(env)
    } catch(e) {
      if(!undo)throw e
      await undo()
      switched=false
      archive.outcome(false)
      log(e)
      opened=await openStore(env)
    }
    if(switched)archive.outcome(true)
    if(stopped){await opened.close();return}
    store=opened
    archive.start()
    windowed=!!opened.snapshot().settings.windowed
    try{
      library=connect(Zotero,opened,libraryError,showConflicts)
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
    await archive.stop()
    workspace.closeAll()
    if(companion&&!companion.closed)companion.close()
    companion=undefined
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

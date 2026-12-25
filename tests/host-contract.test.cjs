const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const { JSDOM } = require('jsdom')
const { buildSync } = require('esbuild')
const source = name => fs.readFileSync(name,'utf8')
function sectionModule(){
 const code=buildSync({entryPoints:['src/host/section.ts'],format:'cjs',bundle:true,write:false}).outputFiles[0].text
 const target={exports:{}}
 new Function('module','exports',code)(target,target.exports)
 return target.exports
}
test('section remount and change dispose subscriptions, including after unload',t=>{
 const win=new JSDOM('<main></main>').window
 t.after(()=>win.close())
 const body=win.document.querySelector('main')
 const item={libraryID:1,key:'A',isRegularItem:()=>true,getField:()=>'<b>Example</b>'}
 const listeners=new Set()
 const api={
  snapshot:()=>({tasks:[],results:[],projects:[],focus:null}),
  subscribe(fn){listeners.add(fn);return ()=>listeners.delete(fn)}
 }
 let handlers,removed=false
 const z={locale:'zh-CN',ItemPaneManager:{
  registerSection(opts){handlers=opts;return 'test'},
  unregisterSection(id){assert.equal(id,'test');removed=true}
 }}
 const dispose=sectionModule().registerSection(z,api,'test.svg')
 const view={body,item}
 handlers.onRender(view);handlers.onRender(view)
 assert.equal(listeners.size,1)
 assert.match(body.textContent,/加入研读/)
 handlers.onItemChange(view)
 assert.equal(listeners.size,0)
 handlers.onRender(view)
 handlers.onDestroy(view)
 assert.equal(listeners.size,0)
 dispose();assert.equal(removed,true)
})
test('settings release the host subscription before the preference sandbox is destroyed',async t=>{
 const xml=source('chrome/content/preferences.xhtml').replaceAll('html:','')
 const win=new JSDOM(xml,{runScripts:'outside-only'}).window
 t.after(()=>win.close())
 let count=0
 win.Zotero={TaskFlow:{version:'test',unavailable:()=>false,snapshot:()=>({settings:{notes:false,tags:false}}),
  subscribe(){count++;return ()=>{count--}}}}
 win.eval(source('chrome/content/scripts/preferences.js'))
 await win.TaskFlowSettings(win)
 assert.equal(count,1)
 win.document.querySelector('#taskflow-research-settings').dispatchEvent(new win.Event('unload'))
 assert.equal(count,0)
})
test('new runtime does not fall back to previous data, modules, or settings',()=>{
 const all=['index','preferences','workbench'].map(n=>source('chrome/content/scripts/'+n+'.js')).join('\n')
 assert.doesNotMatch(all,/taskflow-data\.json|extensions\.todolist|autoSyncChildNote|autoTagOnCreate/)
 assert.match(all,/taskflow-research\.active\.json/)
 assert.doesNotMatch(source('bootstrap.js')+source('chrome/content/index.html'),/content\/js\/|taskRules\.js|literatureWorkflow\.js/)
})

test('toolbar artwork has a native small size and the add-on manager uses separate high resolution assets',()=>{
 const mark=new JSDOM(source('chrome/content/icons/taskflow.svg'),{contentType:'image/svg+xml'}).window
 const svg=mark.document.documentElement
 assert.equal(svg.getAttribute('width'),'20')
 assert.equal(svg.getAttribute('height'),'20')
 assert.equal(svg.getAttribute('viewBox'),'0 0 64 64')
 mark.close()
 for(const [size,path] of Object.entries(JSON.parse(source('manifest.json')).icons)){
  const data=fs.readFileSync(path)
  assert.deepEqual([data.readUInt32BE(16),data.readUInt32BE(20)],[+size,+size])
 }
})

test('workspace tab is reused per host window and cleaned up on close and shutdown',t=>{
 const code=buildSync({entryPoints:['src/host/workbench-tab.ts'],format:'cjs',bundle:true,write:false}).outputFiles[0].text
 const mod={exports:{}}
 new Function('module','exports',code)(mod,mod.exports)
 const host=()=>{
  const win=new JSDOM('<main></main>').window
  t.after(()=>win.close())
  win.focus=()=>{}
  const calls=[]
  let next=0,dispose
  win.Zotero_Tabs={
   add(options){
    assert.equal(options.title,'Zotero TaskFlow')
    assert.equal(options.select,true)
    calls.push('add')
    dispose=options.onClose
    return {id:String(++next),container:win.document.querySelector('main')}
   },
   select(id){calls.push('select '+id)},
   close(id){calls.push('close '+id);dispose()}
  }
  return {win,calls}
 }
 const a=host(),b=host()
 const tabs=new mod.exports.WorkbenchTabs('chrome://taskflow/content/',assert.fail)
 tabs.open(a.win);tabs.open(a.win);tabs.open(b.win)
 assert.deepEqual(a.calls,['add','select 1'])
 assert.equal(a.win.document.querySelectorAll('iframe').length,1)
 a.win.Zotero_Tabs.close('1')
 assert.equal(a.win.document.querySelector('iframe,style'),null)
 tabs.open(a.win);tabs.detach(b.win)
 assert.deepEqual(b.calls,['add','close 1'])
 tabs.closeAll()
 assert.deepEqual(a.calls,['add','select 1','close 1','add','close 2'])
 assert.equal(a.win.document.querySelector('iframe,style'),null)
})

test('switching views waits for mount, rejects duplicate moves and recovers on write failure',async t=>{
 const code=buildSync({entryPoints:['src/host/workspace-windows.ts'],format:'cjs',bundle:true,write:false}).outputFiles[0].text
 const mod={exports:{}}
 new Function('module','exports',code)(mod,mod.exports)
 const host=new JSDOM('<main></main>').window
 t.after(()=>host.close())
 host.focus=()=>{}
 let dispose,fail=true,opened=0,popup
 host.Zotero_Tabs={
  add(options){dispose=options.onClose;return {id:'a',container:host.document.querySelector('main')}},
  select(){},close(){dispose()}
 }
 const frame=()=>host.document.querySelector('iframe')
 const saved=[],errors=[]
 const manager=new mod.exports.WorkspaceWindows('chrome://taskflow/content/',()=>{
  opened++
  popup={closed:false,focus(){},close(){this.closed=true},addEventListener(){}}
  return popup
 },async value=>{if(fail)throw Error('Storage unavailable');saved.push(value)},e=>errors.push(e.message))
 manager.open(host,false)
 const original=frame().contentWindow
 original.alert=original.focus=()=>{}
 const state={page:'tasks',query:'example'}
 manager.move(original,state)
 manager.move(original,state)
 assert.equal(opened,1)
 assert.equal(frame().contentWindow,original)
 assert.deepEqual(manager.navigation(popup),state)
 await manager.ready(popup)
 assert.equal(popup.closed,true)
 assert.equal(frame().contentWindow,original)
 assert.deepEqual(errors,['Storage unavailable'])
 fail=false
 manager.move(original,state)
 await manager.ready(popup)
 assert.equal(frame(),null)
 manager.move(popup,state)
 const child=frame().contentWindow
 child.focus=()=>{}
 assert.equal(popup.closed,false)
 await manager.ready(child)
 assert.equal(popup.closed,true)
 assert.deepEqual(saved,[true,false])
 manager.closeAll()
})

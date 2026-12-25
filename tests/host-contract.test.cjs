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

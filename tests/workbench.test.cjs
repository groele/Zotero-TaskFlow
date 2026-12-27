const test = require('node:test')
const assert = require('node:assert/strict')
const { JSDOM } = require('jsdom')
const { buildSync } = require('esbuild')
const bundle = buildSync({
 stdin: {contents: "export {mount} from './src/workbench/mount';export {day} from './src/workbench/ui';export * from './src/research/domain'", resolveDir:process.cwd()},
 bundle:true,write:false,format:'cjs',platform:'node'
}).outputFiles[0].text
const target={exports:{}}
new Function('module','exports',bundle)(target,target.exports)
const {mount,emptyState,transition,day}=target.exports
const settle=()=>new Promise(resolve=>setImmediate(resolve))
// Keep the UI snapshot unchanged until SQLite would have completed the previous command.
function deferWrites(api){
 const writes=[]
 const dispatch=api.dispatch
 api.dispatch=cmd=>new Promise((resolve,reject)=>writes.push(()=>dispatch(cmd).then(resolve,reject)))
 return async()=>{
  while(writes.length)await writes.shift()()
  await settle()
 }
}
function fixture(t,lang='en-US'){
 const dom=new JSDOM('<div id="app"></div><div id="compact"></div>')
 const win=dom.window,doc=win.document,listeners=new Set()
 Object.defineProperty(win.navigator,'language',{value:lang})
 // Some jsdom releases lack the dialog top-layer methods.
 win.HTMLDialogElement.prototype.showModal??=function(){this.open=true}
 win.HTMLDialogElement.prototype.close??=function(){this.open=false}
 let state=emptyState()
 const api={
  snapshot:()=>structuredClone(state), subscribe:f=>{listeners.add(f);return ()=>listeners.delete(f)},
  dispatch:async cmd=>{state=transition(state,cmd,Date.now());for(const fn of listeners)fn(api.snapshot())},
  collections:()=>[{id:'c',name:'Semiconductors'}],refresh:async()=>{},open(){},openWindow(){}
 }
 const main=doc.getElementById('app'),small=doc.getElementById('compact')
 const off=mount(main,api,'main'),offSmall=mount(small,api,'companion')
 t.after(()=>{off();offSmall();win.close()})
 const button=(name,root=main)=>{
  const btn=Array.from(root.querySelectorAll('button')).find(b=>b.getAttribute('aria-label')===name)
  assert.ok(btn,'Missing '+name)
  return btn
 }
 const click=async(name,root=main)=>{button(name,root).click();await settle()}
 const save=async()=>{main.querySelector('dialog form').requestSubmit();await settle()}
 return {api,main,small,button,click,save,off,offSmall,listeners,win}
}
test('workbench: create, subscribe, switch to deep reading and settle in companion',async t=>{
 const {api,main,small,click,save,off,offSmall,listeners}=fixture(t)
 await click('New task')
 main.querySelector('dialog input[type=text]').value='<script>unsafe</script>'
 await save()
 assert.equal(api.snapshot().tasks.length,1)
 assert.equal(main.querySelector('script'),null)
 assert.equal(api.snapshot().tasks[0].planned,day())
 await click('Focus')
 assert.ok(small.querySelector('[data-timer]'))
 await click('Deep reading',small)
 assert.match(small.querySelector('.step').textContent,/Identify the research question/)
 small.querySelector('.step input').click();await settle()
 assert.equal(api.snapshot().tasks[0].steps[0].done,true)
 await click('Complete',small)
 assert.equal(api.snapshot().focus,null)
 assert.equal(main.querySelectorAll('.finished').length,1)
 off();offSmall()
 assert.equal(listeners.size,0)
})
test('workbench: linked project, existing and new candidates, batch admission and planning preserve deadline',async t=>{
 const {api,main,click,save}=fixture(t)
 await click('Create project')
 main.querySelector('dialog input[type=text]').value='Raman'
 main.querySelector('dialog input[type=checkbox]').click()
 await save()
 const project=api.snapshot().projects[0]
 assert.deepEqual(project.collections,['c'])
 const a={id:'a',title:'Paper A',author:'Erin',year:'2025'}
 const b={...a,id:'b',title:'Paper B'}
 await api.dispatch({type:'scan',projectId:project.id,initial:true,papers:[a]})
 await api.dispatch({type:'scan',projectId:project.id,initial:false,papers:[a,b]})
 await click('Reading inbox')
 await click('New 1')
 assert.equal(main.querySelectorAll('.task').length,1)
 await click('All 2')
 main.querySelector('.bulk input').click()
 await click('Add tasks')
 assert.equal(api.snapshot().tasks.length,2)
 const id=api.snapshot().tasks[0].id
 await api.dispatch({type:'edit',id,changes:{due:'2000-01-01'}})
 await click('All tasks')
 await click('Plan today')
 assert.equal(api.snapshot().tasks[0].due,'2000-01-01')
 await click('Today')
 assert.equal(main.querySelectorAll('.warning').length,1)
})
test('workbench: planning, board, review, calendar and Chinese labels',async t=>{
 const {api,main,click}=fixture(t,'zh-CN')
 await api.dispatch({type:'create',projectId:'',title:'MoS₂',planned:'2020-01-01'})
 assert.match(main.textContent,/延续自 2020-01-01/)
 for(const [title,selector] of [['研读看板','.board'],['四象限','.matrix'],['日历','.calendar'],['统计复盘','.chart']]){
  await click(title);assert.ok(main.querySelector(selector))
 }
})
test('workbench: pending form survives remote refresh and cannot overwrite a concurrent edit',async t=>{
 const {api,main,click,save}=fixture(t)
 await api.dispatch({type:'create',projectId:'',title:'Draft',planned:day()})
 await click('Draft')
 main.querySelector('dialog input[type=text]').value='Changed locally'
 await api.dispatch({type:'edit',id:api.snapshot().tasks[0].id,changes:{title:'Updated remotely'}})
 await save()
 assert.equal(api.snapshot().tasks[0].title,'Updated remotely')
 assert.match(main.querySelector('.message').textContent,/updated elsewhere/)
})
test('companion queues independent checklist changes without overwriting an earlier click',async t=>{
 const {api,small}=fixture(t)
 await api.dispatch({type:'create',title:'Read',projectId:'',stage:'deep'})
 const id=api.snapshot().tasks[0].id
 await api.dispatch({type:'start',id})
 const flush=deferWrites(api)
 const steps=small.querySelectorAll('.step input')
 steps[0].click()
 steps[1].click()
 await flush()
 assert.deepEqual(api.snapshot().tasks[0].steps.map(s=>s.done),[true,true,false])
 assert.deepEqual([...small.querySelectorAll('.step input')].map(i=>i.checked),[true,true,false])
 const replaced=api.dispatch({type:'edit',id,changes:{profile:'theory'}})
 small.querySelectorAll('.step input')[2].click()
 await flush()
 await replaced
 assert.ok(api.snapshot().tasks[0].steps.every(s=>!s.done))
 assert.match(small.querySelector('.tf-notice').textContent,/checklist changed/)
})
test('a queued completion cannot be undone by saving an open draft before the notification arrives',async t=>{
 const {api,main,click,save}=fixture(t)
 await api.dispatch({type:'create',title:'Read',projectId:'',stage:'deep',planned:day()})
 const id=api.snapshot().tasks[0].id
 await click('Read')
 const input=main.querySelector('dialog input[type=text]')
 input.value='Keep this draft'
 const flush=deferWrites(api)
 const complete=api.dispatch({type:'edit',id,changes:{stage:'done'}})
 await save()
 await flush()
 await complete
 assert.equal(api.snapshot().tasks[0].stage,'done')
 assert.ok(api.snapshot().tasks[0].completedAt)
 assert.equal(api.snapshot().tasks[0].title,'Read')
 assert.equal(input.value,'Keep this draft')
 assert.equal(main.querySelector('dialog').open,true)
 assert.equal(main.querySelector('dialog form').inert,false)
 assert.match(main.querySelector('.message').textContent,/updated elsewhere/)
})
test('queued board and calendar drops respect the last committed plan and stage',async t=>{
 const {api,main,click}=fixture(t)
 const planned=day(),next=planned.slice(0,-2)+(planned.endsWith('-01')?'02':'01')
 await api.dispatch({type:'create',title:'Read',projectId:'',planned,due:'2034-02-01'})
 const id=api.snapshot().tasks[0].id
 const flush=deferWrites(api)
 const map=new Map()
 const dataTransfer={setData:(k,v)=>map.set(k,v),getData:k=>map.get(k),get types(){return [...map.keys()]}}
 const event={dataTransfer,preventDefault(){}}
 await click('Reading board')
 const reschedule=api.dispatch({type:'edit',id,changes:{planned:next}})
 main.querySelector('.board .task').ondragstart(event)
 main.querySelectorAll('.board .group')[2].ondrop(event)
 await flush()
 await reschedule
 assert.equal(api.snapshot().tasks[0].stage,'todo')
 assert.match(main.querySelector('.tf-notice').textContent,/plan date changed/)
 await click('Calendar')
 const complete=api.dispatch({type:'edit',id,changes:{stage:'done'}})
 main.querySelector('.calendar .day [draggable]').ondragstart(event)
 main.querySelector('.calendar .current').ondrop(event)
 await flush()
 await complete
 const task=api.snapshot().tasks[0]
 assert.equal(task.planned,next)
 assert.equal(task.due,'2034-02-01')
 assert.equal(task.stage,'done')
 assert.match(main.querySelector('.tf-notice').textContent,/plan date changed/)
})
test('workbench: restore ignored candidates and schedule a batch exactly once per project',async t=>{
 const {api,main,click,button}=fixture(t)
 for(const name of ['Optics','Raman']){
  await api.dispatch({type:'project',name,collections:['c']})
  const paper={id:'same',title:'Paper',author:'Erin',year:'2025'}
  await api.dispatch({type:'scan',projectId:api.snapshot().projects.at(-1).id,initial:true,papers:[paper]})
 }
 await click('Reading inbox')
 main.querySelector('.bulk input').click()
 await click('Ignore')
 assert.ok(api.snapshot().candidates.every(c=>c.ignored))
 await click('Ignored 2')
 main.querySelector('.bulk input').click()
 await click('Restore to inbox')
 assert.ok(api.snapshot().candidates.every(c=>!c.ignored))
 assert.equal(api.snapshot().tasks.length,0)
 await click('All 2')
 main.querySelector('.bulk input').click()
 const original=api.dispatch,commands=[]
 api.dispatch=async cmd=>{commands.push(cmd);await Promise.resolve();await original(cmd)}
 const add=button('Plan today',main.querySelector('.bulk'))
 add.click();add.click()
 await settle()
 const {tasks,candidates}=api.snapshot()
 assert.equal(commands.length,2)
 assert.equal(tasks.length,2)
 assert.equal(candidates.length,0)
 assert.ok(tasks.every(a=>a.planned===day()&&a.due===''))
 assert.notEqual(tasks[0].projectId,tasks[1].projectId)
})
test('workbench: result history is paged, searchable, and assignable without changing the task draft',async t=>{
 const {api,main,click,win}=fixture(t)
 const paper={id:'p',title:'Source',author:'Erin',year:'2025'}
 await api.dispatch({type:'create',projectId:'',title:'Notes',planned:day(),paper})
 const results=Array.from({length:26},(_,i)=>({kind:'note',id:'n'+i,paperId:'p',title:'Note '+i,createdAt:i+1}))
 await api.dispatch({type:'history',results})
 await click('Notes')
 const dialog=main.querySelector('dialog')
 const targets=()=>dialog.querySelectorAll('[aria-label="Assign to"]')
 assert.equal(targets().length,12)
 const draft=dialog.querySelector('input[type=text]')
 draft.value='Local draft'
 await click('Next page',dialog)
 await click('Next page',dialog)
 assert.equal(targets().length,2)
 const search=dialog.querySelector('[type=search]')
 search.value='Note 24';search.dispatchEvent(new win.Event('input'))
 assert.equal(targets().length,1)
 const field=targets()[0]
 field.value=api.snapshot().tasks[0].id
 field.dispatchEvent(new win.Event('change'))
 await settle()
 assert.equal(api.snapshot().results.find(r=>r.id==='n24').taskId,field.value)
 assert.equal(draft.value,'Local draft')
})
test('workbench: project dialog retains hidden selections and guards double submit',async t=>{
 const {api,main,click,win}=fixture(t)
 api.collections=()=>Array.from({length:540},(_,i)=>({id:String(i),name:'Collection '+i}))
 await click('Create project')
 const form=main.querySelector('dialog form')
 form.querySelector('input[type=text]').value='Study'
 assert.equal(form.querySelectorAll('[type=checkbox]').length,80)
 form.querySelector('[type=checkbox]').click()
 const search=form.querySelector('[type=search]')
 search.value='Collection 501';search.dispatchEvent(new win.Event('input'))
 form.querySelector('[type=checkbox]').click()
 form.requestSubmit();form.requestSubmit()
 await settle()
 const projects=api.snapshot().projects
 assert.equal(projects.length,1)
 assert.deepEqual(projects[0].collections,['0','501'])
})
test('workbench: create important deep reading with the experimental template in one revision',async t=>{
 const {api,main,click,save,win}=fixture(t)
 await click('New task')
 const field=name=>main.querySelector('dialog [aria-label="'+name+'"]')
 field('Task name').value='Compare controls'
 field('Important').click()
 field('Stage').value='deep'
 field('Stage').dispatchEvent(new win.Event('change'))
 field('Template').value='experiment'
 await save()
 const state=api.snapshot()
 assert.equal(state.revision,1)
 assert.equal(state.tasks[0].important,true)
 assert.equal(state.tasks[0].steps.length,4)
 await click('Compare controls')
 assert.ok(field('Check controls and uncertainties'))
})
test('workbench: only local drags change stage and plan, stale sessions cannot overwrite',async t=>{
 const {api,main,click}=fixture(t)
 const due='2001-01-01'
 await api.dispatch({type:'create',projectId:'',title:'Paper',planned:day(),due})
 await click('Reading board')
 const transfer=new Map()
 const dataTransfer={setData:(k,v)=>transfer.set(k,v),getData:k=>transfer.get(k),get types(){return [...transfer.keys()]}}
 const event={dataTransfer,preventDefault(){}}
 const lane=i=>main.querySelectorAll('.board .group')[i]
 const card=lane(0).querySelector('.task')
 dataTransfer.setData('application/x-taskflow-task',api.snapshot().tasks[0].id)
 lane(1).ondrop(event)
 assert.equal(api.snapshot().revision,1)
 card.ondragstart(event)
 await api.dispatch({type:'edit',id:api.snapshot().tasks[0].id,changes:{stage:'skim'}})
 lane(2).ondrop(event)
 assert.equal(api.snapshot().tasks[0].stage,'skim')
 lane(1).querySelector('.task').ondragstart(event)
 lane(2).ondrop(event)
 await settle()
 assert.equal(api.snapshot().tasks[0].steps.length,3)
 await click('Calendar')
 const date=day().endsWith('-01')?'02':'01'
 main.querySelector('.current [draggable]').ondragstart(event)
 main.querySelectorAll('.day')[Number(date)-1].ondrop(event)
 await settle()
 assert.equal(api.snapshot().tasks[0].planned,day().slice(0,-2)+date)
 assert.equal(api.snapshot().tasks[0].due,due)
})
test('inbox: hidden choices survive search, only visible results get the chosen schedule',async t=>{
 const {api,main,click,win}=fixture(t)
 const papers=['Raman','Exciton'].map((title,i)=>({id:'p'+i,title,author:'Erin',year:'2026'}))
 await api.dispatch({type:'project',name:'Materials',collections:['c']})
 await api.dispatch({type:'scan',projectId:api.snapshot().projects[0].id,papers,initial:true})
 await click('Reading inbox')
 main.querySelector('.bulk input').click()
 const filter=value=>{
  const field=main.querySelector('.search input')
  field.value=value
  field.dispatchEvent(new win.Event('input'))
 }
 filter('Raman')
 assert.match(main.querySelector('.inbox-hidden').textContent,/1 hidden/)
 const date=main.querySelector('.bulk input[type=date]')
 date.value='2030-10-27'
 date.dispatchEvent(new win.Event('input'))
 await click('Schedule')
 assert.deepEqual(api.snapshot().tasks.map(t=>[t.title,t.planned,t.due]),[['Raman','2030-10-27','']])
 filter('')
 assert.equal(main.querySelector('.task input[type=checkbox]').checked,true)
 await click('Clear selection')
 assert.equal(main.querySelector('.task input[type=checkbox]').checked,false)
})
test('inbox: single ignore, aliases in multiple projects, and incomplete writes are reported',async t=>{
 const {api,main,click}=fixture(t)
 for(const name of ['Optics','Physics']){
  await api.dispatch({type:'project',name,collections:['c']})
  const papers=[{id:'p',title:'A study',author:'Erin',year:'2026'}]
  await api.dispatch({type:'scan',projectId:api.snapshot().projects.at(-1).id,papers,initial:true})
 }
 await click('Reading inbox')
 assert.equal(main.querySelectorAll('.inbox-cross').length,2)
 assert.match(main.querySelector('.inbox-cross').title,/Optics · Physics/)
 await click('Ignore',main.querySelector('.task'))
 assert.equal(api.snapshot().candidates.filter(c=>c.ignored).length,1)
 const original=api.dispatch
 api.dispatch=async cmd=>{if(cmd.type!=='admit')await original(cmd)}
 await click('Add task',main.querySelector('.task'))
 assert.equal(api.snapshot().tasks.length,0)
 assert.match(main.querySelector('.tf-notice').textContent,/0 · Skipped 1/)
})
test('inbox: select all matches beyond the rendered page and keep only failed project selected after interruption',async t=>{
 const {api,main,click}=fixture(t)
 const papers=Array.from({length:64},(_,i)=>({id:'p'+i,title:'Study '+i,author:'J',year:'2026'}))
 for(const name of ['Lab A','Lab B']){
  await api.dispatch({type:'project',name,collections:['c']})
  await api.dispatch({type:'scan',projectId:api.snapshot().projects.at(-1).id,papers,initial:true})
 }
 await click('Reading inbox')
 assert.equal(main.querySelectorAll('.inbox .task').length,60)
 await click('Select all matches')
 const original=api.dispatch
 api.dispatch=async cmd=>{
  if(cmd.type==='admit'&&cmd.projectId===api.snapshot().projects[1].id)throw Error('Write failed')
  await original(cmd)
 }
 await click('Add tasks')
 assert.equal(api.snapshot().tasks.length,64)
 assert.match(main.querySelector('.tf-notice').textContent,/Processed 64 \/ 128/)
 assert.match(main.querySelector('.bulk').textContent,/Selected 64 \/ 64/)
 api.dispatch=original
 await click('Add tasks')
 assert.equal(api.snapshot().tasks.length,128)
})
test('batch planning keeps checkbox nodes, filters and deadlines intact across edits',async t=>{
 const {api,main,click,win}=fixture(t)
 for(const title of ['A','B','C']){
  await api.dispatch({type:'create',projectId:'',title,important:title!=='C',due:'2000-01-01'})
 }
 await click('All tasks')
 await click('Important')
 await click('Schedule tasks')
 const first=main.querySelector('.group input')
 first.click()
 assert.equal(first,main.querySelector('.group input'))
 const all=main.querySelector('.schedule-bar input[type=checkbox]')
 assert.ok(all.indeterminate)
 all.click()
 assert.equal(main.querySelectorAll('.group input:checked').length,2)
 const when=main.querySelector('.schedule-bar input[type=date]')
 when.value='2030-08-30'
 when.dispatchEvent(new win.Event('input'))
 await click('Apply date')
 assert.deepEqual(api.snapshot().tasks.map(x=>x.planned),['2030-08-30','2030-08-30',''])
 assert.ok(api.snapshot().tasks.every(x=>x.due==='2000-01-01'))
 await click('Schedule tasks')
 main.querySelector('.schedule-bar input').click()
 await api.dispatch({type:'edit',id:api.snapshot().tasks[1].id,changes:{planned:'2031-01-02'}})
 await click('Clear plan date')
 assert.deepEqual(api.snapshot().tasks.map(x=>x.planned),['2030-08-30','2031-01-02',''])
 assert.match(main.querySelector('.tf-notice').textContent,/updated/)
 assert.equal(main.querySelectorAll('.group input:checked').length,0)
 main.querySelector('.schedule-bar input').click()
 await click('Clear plan date')
 assert.ok(api.snapshot().tasks.every(x=>!x.planned))
})

test('quick to-dos are scheduled, editable and focusable without entering reading stages',async t=>{
 const {api,main,small,click,save}=fixture(t)
 await click('New to-do')
 assert.equal(main.querySelector('dialog select'),null)
 main.querySelector('dialog input[type=text]').value='  Reserve microscope  '
 await save()
 const task=api.snapshot().tasks[0]
 assert.equal(task.planned,day())
 assert.equal(task.kind,'todo')
 assert.equal(task.projectId,'')
 assert.equal(task.paperId,undefined)
 assert.match(main.querySelector('.task .meta').textContent,/To-do/)
 await click('Reserve microscope')
 assert.equal(main.querySelector('dialog select'),null)
 await save()
 await click('Focus')
 assert.equal(api.snapshot().tasks[0].stage,'todo')
 assert.doesNotMatch(small.textContent,/Deep reading|Skimming/)
 await click('Complete',small)
 await click('Reopen task')
 assert.equal(api.snapshot().tasks[0].stage,'todo')
 await click('Reading board')
 assert.doesNotMatch(main.querySelector('.board').textContent,/Reserve microscope/)
 await click('All tasks')
 await click('To-dos')
 assert.match(main.querySelector('.task').textContent,/Reserve microscope/)
 await assert.rejects(api.dispatch({type:'edit',id:task.id,changes:{stage:'deep'}}))
})

test('free focus is available on an empty day, synchronized with companion and leaves completion unchanged',async t=>{
 const {main,small,api,click}=fixture(t,'zh-CN')
 await click('开始专注')
 assert.equal(api.snapshot().focus.taskId,null)
 assert.ok(main.querySelector('.free-clock'))
 assert.ok(small.querySelector('.free-clock'))
 assert.equal(main.querySelector('.day-done'),null)
 await click('暂停',small)
 assert.equal(api.snapshot().focus,null)
 await click('继续专注')
 await click('结束',small)
 assert.equal(api.snapshot().freeElapsed,undefined)
 assert.equal(api.snapshot().tasks.length,0)
 assert.equal(main.querySelector('.free-clock'),null)
 await api.dispatch({type:'todo',title:'今天的安排',planned:day()})
 await click('完成任务')
 assert.match(main.querySelector('.day-done').textContent,/1 \/ 1/)
 await click('开始专注')
 assert.match(main.querySelector('.day-done').textContent,/1 \/ 1/)
 await click('结束')
 assert.equal(api.snapshot().tasks.length,1)
})

test('queued companion pause and free-focus end leave newer intervals running',async t=>{
 const {api,small,button,main}=fixture(t)
 await api.dispatch({type:'create',title:'Read',projectId:''})
 const id=api.snapshot().tasks[0].id
 await api.dispatch({type:'start',id})
 const send=api.dispatch
 const flush=deferWrites(api)
 button('Pause',small).click()
 await send({type:'stop',id})
 await send({type:'start',id})
 const newer=api.snapshot().focus
 await flush()
 assert.deepEqual(api.snapshot().focus,newer)
 assert.match(small.textContent,/Focus changed in another window/)
 await send({type:'start',id:null})
 button('End',main).click()
 await send({type:'stop',id:null})
 await send({type:'start',id:null})
 const resumed=api.snapshot()
 await flush()
 assert.deepEqual(api.snapshot(),resumed)
 assert.match(main.textContent,/Focus changed in another window/)
})

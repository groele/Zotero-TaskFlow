const test=require('node:test')
const assert=require('node:assert/strict')
const {buildSync}=require('esbuild')
const {JSDOM}=require('jsdom')
const bundle=buildSync({
 stdin:{contents:"export * from './src/workbench/review';export {UI} from './src/workbench/ui';export {emptyState} from './src/research/domain'",resolveDir:process.cwd()},
 platform:'node',format:'cjs',write:false,bundle:true
}).outputFiles[0].text
const target={exports:{}}
new Function('module','exports',bundle)(target,target.exports)
const {UI,review,reviewData,emptyState}=target.exports
const minute=60000
test('review: split at local midnight and clip earlier intervals, future end and active session',()=>{
 const now=+new Date(2027,0,2,15),first=+new Date(2026,11,27),today=+new Date(2027,0,2)
 const state=emptyState()
 state.tasks=[{id:'a',projectId:'p',stage:'done',completedAt:first},{id:'b',projectId:'',stage:'done',completedAt:first-1}]
 state.sessions=[
  {taskId:'a',start:first-60*minute,end:first+10*minute},
  {taskId:'a',start:today-15*minute,end:today+20*minute},
  {taskId:'b',start:now+1,end:now+3600000}
 ]
 state.focus={taskId:'b',since:now-12*minute}
 state.results=[{taskId:'a',createdAt:first},{taskId:'a',createdAt:first-1},{createdAt:now}]
 const result=reviewData(state,7,now)
 assert.equal(result.duration,57*minute)
 assert.equal(result.cumulative,117*minute)
 assert.deepEqual(result.bins.map(b=>b.ms/minute),[10,0,0,0,0,15,32])
 assert.deepEqual(result.projects,[['p',45*minute],['',12*minute]])
 assert.equal(result.activeDays,3)
 assert.equal(result.completed.length,1)
 assert.equal(result.doneCount,2)
 assert.equal(result.linked,2)
 assert.equal(result.recent,1)
 assert.equal(reviewData(state,30,now).duration,result.cumulative)
})
test('review: use actual length of calendar days and keep an empty period empty',()=>{
 for(const date of [new Date(2026,2,8),new Date(2026,10,1),new Date(2024,1,29)]){
  const end=new Date(date)
  end.setDate(end.getDate()+1)
  const state=emptyState()
  state.sessions=[{taskId:'a',start:+date,end:+end}]
  const result=reviewData(state,7,+end)
  assert.equal(result.bins[5].ms,+end-+date)
  assert.equal(result.bins[6].ms,0)
  assert.equal(result.activeDays,1)
 }
 const empty=reviewData(emptyState(),30,Date.now())
 assert.equal(empty.duration,0)
 assert.equal(empty.projects.length,0)
 assert.equal(empty.bins.length,30)
})
test('review: date range survives a rerender, chart is keyboard navigable, project names are safe',t=>{
 const dom=new JSDOM('<div id="app"></div>')
 const state=emptyState()
 state.projects.push({id:'p',name:'<img src=x onerror=alert(1)>'})
 state.tasks.push({id:'a',projectId:'p',stage:'skim'})
 state.focus={taskId:'a',since:Date.now()-120000}
 const ui=new UI(dom.window.document.querySelector('#app'),{snapshot:()=>state},false)
 t.after(()=>{ui.cleanup();dom.window.close()})
 ui.sync(state)
 ui.render=()=>ui.body.replaceChildren(review(ui))
 ui.render()
 assert.equal(ui.body.querySelectorAll('.rv-day').length,7)
 ui.body.querySelector('.rv-tabs button:last-child').click()
 ui.render()
 const bars=ui.body.querySelectorAll('.rv-day')
 assert.equal(bars.length,30)
 assert.equal(ui.body.querySelectorAll('img').length,0)
 bars[0].focus()
 bars[0].dispatchEvent(new dom.window.KeyboardEvent('keydown',{key:'End'}))
 assert.equal(dom.window.document.activeElement,bars[29])
 assert.equal(ui.body.querySelector('.rv-share').textContent,'100%')
})

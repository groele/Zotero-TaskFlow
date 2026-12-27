const {test}=require('node:test')
const assert=require('node:assert/strict')
const {JSDOM}=require('jsdom')
const {buildSync}=require('esbuild')
const source=buildSync({entryPoints:['src/host/section.ts'],write:false,bundle:true,format:'cjs'}).outputFiles[0].text
const target={exports:{}}
new Function('module','exports',source)(target,target.exports)
const {registerSection}=target.exports
function fixture(t){
 const w=new JSDOM('<main></main>').window
 const body=w.document.querySelector('main')
 const item={libraryID:1,key:'A',isRegularItem:()=>true,getField:f=>f==='title'?'Research':''}
 const callbacks=new Set(),commands=[],opened=[]
 const state={
  projects:[{id:'project1',name:'Laboratory'},{id:'project2',name:'Review'}],
  tasks:[{paperId:'1:A',id:'read',stage:'skim',elapsed:7205000,planned:'',due:'2001-01-01',projectId:'project1',title:'Research',steps:[]}],
  results:[],focus:null
 }
 let hook
 const api={snapshot:()=>state,subscribe:fn=>{callbacks.add(fn);return ()=>callbacks.delete(fn)},
  dispatch:async cmd=>{commands.push(cmd)},open:(...args)=>opened.push(args)}
 const z={locale:'zh-CN',ItemPaneManager:{registerSection(h){hook=h;return 'view'},unregisterSection(){}}}
 const dispose=registerSection(z,api,'icon')
 const paint=()=>{for(const fn of callbacks)fn(state)}
 const button=txt=>[...body.querySelectorAll('button')].find(b=>b.textContent===txt)
 const render=()=>hook.onRender({body,item})
 t.after(()=>{dispose();w.close()})
 return {w,body,state,commands,opened,paint,button,callbacks,render,api}
}

test('side pane surfaces a rejected action even after a newer task has repainted the frame',async t=>{
 const {state,render,body,button,paint,api}=fixture(t)
 const gate=Promise.withResolvers()
 let command
 api.dispatch=cmd=>{command=cmd;return gate.promise}
 render()
 button('加入今天').click()
 assert.deepEqual(command.expected,{stage:'skim',planned:''})
 state.tasks[0].planned='2035-01-01'
 paint()
 gate.reject(Object.assign(new Error('stale'),{taskFlowConflict:'action'}))
 await new Promise(resolve=>setImmediate(resolve))
 const status=body.querySelector('.tf-reading > .tf-risk')
 assert.equal(status.hidden,false)
 assert.match(status.textContent,/计划日已变更/)
})

test('side pane makes scheduling independent of deadline and shares global focus',t=>{
 const {state,render,body,button,commands,paint}=fixture(t)
 render()
 assert.equal(body.querySelector('.tf-total').textContent,'02:00:05')
 assert.equal(body.querySelector('.tf-task .tf-risk').textContent,'已逾期 · 2001-01-01')
 button('加入今天').click()
 const today=commands.at(-1)
 assert.deepEqual(Object.keys(today.changes),['planned'])
 assert.match(today.changes.planned,/^\d{4}-\d{2}-\d{2}$/)
 assert.equal(state.tasks[0].due,'2001-01-01')
 button('专注').click()
 assert.deepEqual(commands.at(-1),{type:'start',id:'read',expected:{focus:null,freeElapsed:undefined}})
 state.tasks[0].planned=today.changes.planned
 state.focus={taskId:'read',since:Date.now()-10000}
 paint()
 assert.ok(button('已在今日').disabled)
 assert.ok(body.querySelector('.tf-running .tf-time').textContent.startsWith('02:00:1'))
 button('暂停').click()
 assert.deepEqual(commands.at(-1),{type:'stop',id:'read',expected:{focus:state.focus,freeElapsed:undefined}})
})

test('search uses bounded DOM and survives rerender; opening an excerpt uses its exact source key',t=>{
 const {state,w,render,body,button,paint,opened}=fixture(t)
 state.results=Array.from({length:5000},(_,i)=>({paperId:'1:A',id:'1:R'+i,kind:'annotation',createdAt:i,title:'Data '+i}))
 render()
 const count=()=>body.querySelectorAll('.tf-result').length
 assert.equal(count(),0)
 const detail=body.querySelector('details')
 detail.open=true
 detail.dispatchEvent(new w.Event('toggle'))
 assert.equal(count(),8)
 assert.ok(button('上一页').disabled)
 button('下一页').click()
 assert.equal(body.querySelector('.tf-excerpt').textContent,'Data 4991')
 const search=body.querySelector('input')
 search.value='Data 3333'
 search.dispatchEvent(new w.Event('input'))
 assert.equal(count(),1)
 search.focus()
 search.setSelectionRange(2,4)
 state.tasks[0].stage='deep'
 paint()
 const next=body.querySelector('input')
 assert.equal(next.value,'Data 3333')
 assert.equal(w.document.activeElement,next)
 assert.deepEqual([next.selectionStart,next.selectionEnd],[2,4])
 assert.equal(count(),1)
 body.querySelector('.tf-excerpt').click()
 assert.deepEqual(opened,[['1:A','1:R3333']])
})

test('same-paper project selection survives snapshots, remount and detached frame cleanup',t=>{
 const {state,w,body,render,paint,callbacks,button,commands}=fixture(t)
 render()
 const select=body.querySelector('select')
 select.value='project2'
 select.dispatchEvent(new w.Event('change'))
 state.results.push({id:'2:NOT_THIS',paperId:'2:B',title:'Unrelated'})
 paint()
 assert.equal(select,body.querySelector('select'))
 state.tasks[0].stage='deep'
 paint()
 assert.equal(body.querySelector('select').value,'project2')
 render()
 button('加入研读').click()
 assert.equal(commands.at(-1).projectId,'project2')
 assert.equal(callbacks.size,1)
 w.dispatchEvent(new w.Event('unload'))
 assert.equal(callbacks.size,0)
})

test('uses HTML namespace and text nodes, never renders untrusted markup',t=>{
 const {state,render,body}=fixture(t)
 state.tasks[0].title='<img src=x onerror=bad>'
 state.projects[0].name='<script>alert()</script>'
 render()
 assert.equal(body.querySelector('button').namespaceURI,'http://www.w3.org/1999/xhtml')
 assert.equal(body.querySelector('img,script'),null)
 assert.match(body.querySelector('.tf-task').textContent,/img src=/)
})

test('pane repairs a blank section heading and keeps the paper title visible',t=>{
 const {render,body,w}=fixture(t)
 const section=w.document.createElement('collapsible-section')
 body.replaceWith(section)
 section.append(body)
 render()
 assert.equal(section.getAttribute('label'),'研读任务')
 assert.equal(body.querySelector('.tf-task-title').textContent,'Research')
 section.setAttribute('label','Custom')
 render()
 assert.equal(section.getAttribute('label'),'Custom')
})

test('quick to-do rejects blank values, survives refresh and failures, and submits once without a paper',async t=>{
 const {state,render,w,body,button,paint,commands,api}=fixture(t)
 state.projects=[]
 state.tasks[0].projectId=''
 render()
 const key=(target,key,isComposing=false)=>target.dispatchEvent(new w.KeyboardEvent('keydown',{key,bubbles:true,cancelable:true,isComposing}))
 const launch=button('＋ 新建待办')
 launch.click()
 const title=body.querySelector('.tf-quick input[type=text]')
 assert.equal(w.document.activeElement,title)
 title.value='  '
 key(title,'Enter')
 assert.equal(commands.length,0)
 title.value='  Book lab  '
 key(title,'Enter',true)
 assert.equal(commands.length,0)
 state.tasks[0].stage='deep'
 paint()
 assert.equal(w.document.activeElement,title)
 const date=body.querySelector('.tf-quick input[type=date]')
 assert.match(date.value,/^\d{4}-\d{2}-\d{2}$/)
 date.value='2030-05-02'
 const dispatch=api.dispatch
 api.dispatch=async()=>{throw Error('Offline')}
 button('保存').click()
 await new Promise(resolve=>setImmediate(resolve))
 assert.match(body.querySelector('.tf-quick').textContent,/Offline/)
 assert.equal(title.value,'  Book lab  ')
 api.dispatch=dispatch
 key(title,'Enter')
 key(title,'Enter')
 await new Promise(resolve=>setImmediate(resolve))
 assert.deepEqual(commands,[{type:'todo',title:'Book lab',planned:'2030-05-02'}])
 assert.equal(launch.hidden,false)
 launch.click()
 key(body.querySelector('.tf-quick input'),'Escape')
 assert.equal(body.querySelector('.tf-quick form'),null)
 assert.equal(commands.length,1)
})

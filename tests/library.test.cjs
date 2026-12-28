const test = require('node:test')
const assert = require('node:assert/strict')
const {buildSync} = require('esbuild')
const {createHash} = require('node:crypto')
function bundle(entry) {
  const mod = {}
  const code = buildSync({entryPoints:[entry],write:false,bundle:true,platform:'node',format:'cjs'}).outputFiles[0].text
  Function('module', code)(mod)
  return mod.exports
}
const {connect,serializePaper} = bundle('src/library/connect.ts')
const {transition,emptyState} = bundle('src/research/domain.ts')
const tick = () => new Promise(resolve => setImmediate(resolve))

function setup(initial = emptyState()) {
  let state = initial
  const errors = [], calls = [], listeners = new Set(), prefs = new Map()
  const store = {
    snapshot:()=>state,
    subscribe(fn){listeners.add(fn);return ()=>listeners.delete(fn)},
    async dispatch(command){
      const n = transition(state,command,Date.now())
      if (n === state) return
      state = n
      for (const fn of listeners) fn(state)
    },
  }
  const items = [], collections = []
  function table(list) {
    return {get:id=>list.find(i=>i.id===id),getByLibraryAndKey:(libraryID,key)=>list.find(i=>i.libraryID===libraryID&&i.key===key)}
  }
  let observer
  const notify = (event,type,ids) => observer?.notify(event,type,ids)
  const z = {
    URI:{getLibraryURI:id=>id===1?'http://zotero.org/users/1':'http://zotero.org/groups/987'},
    Relations:{replacedItemPredicate:'dc:replaces',getByPredicateAndObject:async(type,pred,uri)=>{
      assert.equal(type,'item')
      assert.equal(pred,'dc:replaces')
      return items.filter(i=>[i.getRelations?.()?.[pred]].flat().includes(uri))
    }},
    Libraries:{getAll:()=>[{libraryID:1,name:'Research'}]},
    Collections:{...table(collections),getByLibrary:()=>collections},Items:table(items),
    Notifier:{registerObserver(o){observer=o;return 2},unregisterObserver(id){assert.equal(id,2);observer=null}},
    Prefs:{get:key=>prefs.get(key),set:(key,val)=>prefs.set(key,val)},
    Utilities:{Internal:{md5:s=>createHash('md5').update(s).digest('hex')}},
    logError:e=>errors.push(e),
    Reader:{open:(...args)=>calls.push(args)},
    getActiveZoteroPane:()=>({openNote:id=>calls.push(['note',id]),selectItem:id=>calls.push(['item',id])}),
    Item:class {
      constructor(type){assert.equal(type,'note');this.id=items.length+101;this.key='N'+this.id;this.text=''}
      isNote(){return true}
      isEditable(){return true}
      getNoteTitle(){return this.text}
      getNote(){return this.text}
      setNote(text){this.text=text}
      get topLevelItem(){return z.Items.get(this.parentID)}
      get parentItemID(){return this.parentID}
      async saveTx(){
        if (!items.includes(this)) {items.push(this);notify('add','item',[this.id])}
        else notify('modify','item',[this.id])
      }
    }
  }
  function paper(key,id) {
    const tags=new Set()
    const p={libraryID:1,key,id,tags,getField:n=>({title:'Paper '+key,date:'2021-03-01'})[n],
      isRegularItem:()=>true,isEditable:()=>true,getNotes:()=>items.filter(i=>i.parentID===id&&i.isNote?.()).map(i=>i.id),
      addTag:t=>tags.add(t),removeTag:t=>tags.delete(t),hasTag:t=>tags.has(t),
      saveTx:async()=>notify('modify','item',[id])}
    items.push(p)
    return p
  }
  function collection(key,id,docs){
    const c={key,id,name:key,libraryID:1,getChildItems:()=>docs,docs}
    collections.push(c)
    return c
  }
  const warnings=[]
  const lib=connect(z,store,undefined,n=>warnings.push(n))
  return {paper,collection,lib,warnings,notify,store,z,prefs,items,calls,errors,dispatch:store.dispatch,snapshot:store.snapshot}
}

test('initial pool, later additions, overlapping membership, project isolation, deletion and shutdown',async()=>{
  const {paper,collection,lib,dispatch,snapshot,notify,errors}=setup()
  const a=paper('A',10),b=paper('B',11)
  const one=collection('ONE',1,[a]),two=collection('TWO',2,[a])
  assert.deepEqual(lib.collections().map(c=>c.id),['1:ONE','1:TWO'])
  for (const name of ['Review','Lab']) await dispatch({type:'project',name,collections:['1:ONE','1:TWO']})
  await tick()
  const projectId=snapshot().projects[0].id
  assert.deepEqual(snapshot().candidates.map(c=>c.fresh),[false,false])
  one.docs.push(b)
  notify('add','collection-item',['1-11'])
  await tick()
  assert.equal(snapshot().candidates.filter(c=>c.fresh).length,2)
  await dispatch({type:'admit',projectId,paperIds:['1:A']})
  one.docs.shift()
  notify('remove','collection-item',['1-10'])
  await tick()
  assert.equal(snapshot().candidates.filter(c=>c.paperId==='1:A').length,1)
  two.docs.pop()
  notify('remove','collection-item',['2-10'])
  await tick()
  assert.equal(snapshot().candidates.filter(c=>c.paperId==='1:A').length,0)
  assert.equal(snapshot().tasks.length,1)
  a.deleted=true
  notify('trash','item',[10])
  await tick()
  assert.equal(snapshot().papers.find(p=>p.id==='1:A').missing,true)
  assert.deepEqual(errors,[])
  lib.dispose()
  one.docs.pop()
  notify('remove','collection-item',['1-11'])
  await tick()
  assert.equal(snapshot().candidates.length,2)
})

test('historical notes stay unassigned, live annotations follow focus, manual assignment survives refresh',async()=>{
  const {paper,items,z,dispatch,snapshot,notify,lib,calls,errors}=setup()
  const a=paper('A',1)
  const note=new z.Item('note')
  Object.assign(note,{libraryID:1,parentID:1,text:'Reference'})
  await note.saveTx()
  const command={type:'create',title:'Read',projectId:'',paper:serializePaper(a)}
  await dispatch(command)
  const id=snapshot().tasks[0].id
  await dispatch({type:'start',id})
  await tick()
  assert.equal(snapshot().results[0].taskId,undefined)
  const child={id:35,key:'ANN',libraryID:1,topLevelItem:a,isAnnotation:()=>true,parentItemID:2,annotationText:'Sample'}
  items.push(child)
  notify('add','item',[35])
  await tick()
  assert.equal(snapshot().results[1].taskId,id)
  await dispatch({type:'assign',resultId:'1:ANN'})
  child.annotationText='Edited'
  notify('modify','item',[35])
  await tick()
  assert.equal(snapshot().results[1].title,'Edited')
  assert.equal(snapshot().results[1].taskId,undefined)
  lib.open('1:A','1:ANN')
  lib.open('1:A','1:'+note.key)
  await tick()
  assert.deepEqual(calls,[[2,{annotationID:'ANN'}],['note',note.id]])
  assert.deepEqual(errors,[])
  lib.dispose()
})

test('opt-in only, protects pre-existing tags, generated content and user edits; explicit refresh retries',async()=>{
  const {paper,z,items,dispatch,snapshot,lib,prefs,errors}=setup()
  const a=paper('A',1)
  a.addTag('TaskFlow · To read')
  const user=new z.Item('note')
  Object.assign(user,{libraryID:1,parentID:1,text:'TaskFlow user note'})
  await user.saveTx()
  await dispatch({type:'create',title:'Read <safe>',projectId:'',paper:serializePaper(a)})
  await lib.refresh()
  assert.equal(prefs.size,0)
  assert.equal(items.length,2)
  await dispatch({type:'settings',notes:true,tags:true})
  await tick()
  const generated=items[2], id=snapshot().tasks[0].id
  assert.match(generated.text,/&lt;safe&gt;/)
  assert.equal(user.text,'TaskFlow user note')
  assert.equal(snapshot().results.length,1)
  await dispatch({type:'start',id})
  await tick()
  assert.equal(a.hasTag('TaskFlow · To read'),true)
  assert.equal(a.hasTag('TaskFlow · Reading'),true)
  const old=generated.text
  generated.text+=' user change'
  await dispatch({type:'edit',id,changes:{stage:'done'}})
  await tick()
  assert.equal(a.hasTag('TaskFlow · Reading'),false)
  assert.equal(a.hasTag('TaskFlow · Done'),true)
  assert.equal(generated.text,old+' user change')
  await assert.rejects(lib.refresh(),/writeback failed/)
  generated.text=old
  await lib.refresh()
  assert.match(generated.text,/Done/)
  assert.equal(items.length,3)
  assert.ok(errors.length>=1)
  lib.dispose()
})

test('read-only parent never receives tags or notes',async()=>{
  const {paper,dispatch,lib,items}=setup()
  const a=paper('A',10)
  a.isEditable=()=>false
  await dispatch({type:'create',title:'Read',projectId:'',paper:serializePaper(a)})
  await dispatch({type:'settings',notes:true,tags:true})
  await assert.rejects(lib.refresh(),/writeback failed/)
  assert.equal(items.length,1)
  assert.equal(a.tags.size,0)
  lib.dispose()
})

test('different library IDs with the same key are distinct; bursts rescan only affected projects',async()=>{
  const {paper,collection,dispatch,snapshot,notify,lib,z}=setup()
  const a=paper('DUP',1),b=paper('DUP',2)
  b.libraryID=2
  const x=collection('A',4,[a]),y=collection('A',5,[b])
  y.libraryID=2
  let scans=0
  x.getChildItems=()=>{scans++;return x.docs}
  z.Libraries.get=()=>({waitForDataLoad:async()=>{}})
  await dispatch({type:'project',name:'Lab',collections:['1:A','2:A']})
  await tick()
  assert.deepEqual(snapshot().candidates.map(c=>c.paperId),['1:DUP','2:DUP'])
  x.docs.pop()
  for(let i=0;i<20;i++)notify('remove','collection-item',['4-1'])
  await tick()
  assert.equal(scans,2)
  assert.deepEqual(snapshot().candidates.map(c=>c.paperId),['2:DUP'])
  lib.dispose()
})

test('failed tag save rolls back in memory, then retries without undoing the task',async()=>{
  const {paper,dispatch,snapshot,lib,errors}=setup()
  const a=paper('A',1)
  a.saveTx=async()=>{throw Error('offline')}
  await dispatch({type:'create',projectId:'',paper:serializePaper(a),title:'Study'})
  await dispatch({type:'settings',notes:false,tags:true})
  await tick()
  assert.equal(a.tags.size,0)
  assert.equal(snapshot().tasks.length,1)
  assert.equal(errors.length,1)
  a.saveTx=async()=>{}
  await lib.refresh()
  assert.deepEqual([...a.tags],['TaskFlow · To read'])
  lib.dispose()
})

test('cross-paper annotations never inherit focus, and opening a foreign result is refused',async()=>{
  const {paper,dispatch,items,notify,calls,errors,snapshot,lib}=setup()
  const a=paper('A',1), b=paper('B',2)
  for(const doc of [a,b]) await dispatch({type:'create',projectId:'',paper:serializePaper(doc),title:'Study'})
  await tick()
  await dispatch({type:'start',id:snapshot().tasks[0].id})
  items.push({id:50,key:'ANN',libraryID:1,topLevelItem:b,isAnnotation:()=>true,parentItemID:4,annotationText:'Evidence'})
  notify('add','item',[50])
  await tick()
  assert.equal(snapshot().results[0].taskId,undefined)
  lib.open('1:A','1:ANN')
  await tick()
  assert.equal(calls.length,0)
  assert.equal(errors.length,1)
  lib.dispose()
})

test('trash and offline deletion remove only stale results; moving a note severs its old task link',async()=>{
  const {paper,dispatch,snapshot,lib,items,z,notify,errors}=setup()
  const a=paper('A',1),b=paper('B',2)
  for (const p of [a,b]) await dispatch({type:'create',paper:serializePaper(p),projectId:'',title:'Read'})
  await tick()
  await dispatch({type:'start',id:snapshot().tasks[0].id})
  const note=Object.assign(new z.Item('note'),{libraryID:1,parentID:1,text:'Observation'})
  await note.saveTx()
  await tick()
  assert.ok(snapshot().results[0].taskId)
  note.parentID=2
  notify('modify','item',[note.id])
  await tick()
  assert.equal(snapshot().results[0].paperId,'1:B')
  assert.equal(snapshot().results[0].taskId,undefined)
  note.deleted=true
  notify('trash','item',[note.id])
  await tick()
  assert.equal(snapshot().results.length,0)
  note.deleted=false
  await lib.refresh()
  assert.equal(snapshot().results.length,1)
  items.splice(items.indexOf(note),1)
  await lib.refresh()
  assert.equal(snapshot().results.length,0)
  assert.equal(snapshot().tasks.length,2)
  assert.deepEqual(errors,[])
  await lib.dispose()
})

test('unrelated deletions skip collection scans; trash and restore reconcile matching projects',async()=>{
  const {paper,collection,lib,dispatch,snapshot,notify}=setup()
  const a=paper('A',1)
  a.getCollections=()=>[8]
  const c=collection('C',8,[a])
  let scans=0
  c.getChildItems=()=>{scans++;return c.docs}
  await dispatch({type:'project',name:'Lab',collections:['1:C']})
  await tick()
  notify('delete','item',[700,701,702])
  await tick()
  assert.equal(scans,1)
  a.deleted=true
  notify('trash','item',[1])
  await tick()
  assert.equal(snapshot().candidates.length,0)
  a.deleted=false
  notify('modify','item',[1])
  await tick()
  assert.equal(snapshot().candidates.length,1)
  await lib.dispose()
})

test('disposal waits for in-flight writeback, prevents queued writes and permits repeated shutdown',async()=>{
  const {paper,dispatch,lib}=setup()
  const a=paper('A',1),b=paper('B',2)
  let resume
  a.saveTx=()=>new Promise(done=>{resume=done})
  for(const p of [a,b]) await dispatch({type:'create',paper:serializePaper(p),projectId:'',title:'Read'})
  await dispatch({type:'settings',notes:false,tags:true})
  await tick()
  let done=false
  const stopped=lib.dispose().then(()=>{done=true})
  await tick()
  assert.equal(done,false)
  resume()
  await stopped
  await lib.dispose()
  assert.equal(b.tags.size,0)
})

test('failed ownership receipt never creates a second note on retry',async()=>{
  const {paper,dispatch,lib,z,items}=setup()
  const a=paper('A',1)
  let writes=0
  const original=z.Prefs.set
  z.Prefs.set=(...args)=>{if(++writes===2) throw Error('failed receipt');original(...args)}
  await dispatch({type:'create',paper:serializePaper(a),projectId:'',title:'Read'})
  await dispatch({type:'settings',notes:true,tags:false})
  await tick()
  assert.equal(items.length,2)
  await assert.rejects(lib.refresh(),/writeback failed/)
  assert.equal(items.length,2)
  await lib.dispose()
})

test('failed observer registration releases subscription; async errors reach host', async()=>{
  const {z,store,lib,paper,dispatch}=setup()
  await lib.dispose()
  let released=false
  const old=z.Notifier.registerObserver
  z.Notifier.registerObserver=()=>{throw Error('busy')}
  assert.throws(()=>connect(z,{...store,subscribe:()=>()=>{released=true}}),/busy/)
  assert.equal(released,true)
  z.Notifier.registerObserver=old
  const seen=[]
  const working=connect(z,store,error=>seen.push(error.message))
  const a=paper('A',1)
  a.isEditable=()=>false
  await dispatch({type:'create',paper:serializePaper(a),projectId:'',title:'Read'})
  await dispatch({type:'settings',notes:true,tags:false})
  await tick()
  assert.match(seen[0],/writeback failed/)
  await working.dispose()
})

test('interrupted initial scan resumes as stock; only subsequent offline additions are fresh',async()=>{
  const {paper,collection,dispatch,snapshot,store,z,lib,errors}=setup()
  const c=collection('A',10,[paper('ONE',1)])
  c.getChildItems=()=>{throw Error('busy')}
  await dispatch({type:'project',name:'Research',collections:['1:A']})
  await tick()
  assert.equal(errors.length,1)
  assert.deepEqual(snapshot().projects[0].pendingCollections,['1:A'])
  await lib.dispose()
  c.getChildItems=()=>c.docs
  const resumed=connect(z,store)
  await resumed.refresh()
  assert.equal(snapshot().candidates[0].fresh,false)
  assert.equal(snapshot().projects[0].pendingCollections,undefined)
  await resumed.dispose()
  c.docs.push(paper('TWO',2))
  const reopened=connect(z,store)
  await reopened.refresh()
  assert.deepEqual(snapshot().candidates.map(c=>c.fresh),[false,true])
  const revision=snapshot().revision
  await reopened.refresh()
  assert.equal(snapshot().revision,revision)
  await reopened.dispose()
})

test('first empty scan and adding a new collection retain per-source baselines',async()=>{
  const {paper,collection,dispatch,snapshot,lib}=setup()
  const one=collection('A',10,[])
  collection('B',20,[paper('HISTORY',1)])
  await dispatch({type:'project',name:'Research',collections:['1:A']})
  await tick()
  const project=snapshot().projects[0]
  assert.equal(project.pendingCollections,undefined)
  one.docs.push(paper('RECENT',2))
  await dispatch({type:'project',id:project.id,name:'Research',collections:['1:A','1:B']})
  await tick()
  assert.deepEqual(snapshot().candidates.map(c=>[c.paperId,c.fresh]),[['1:RECENT',true],['1:HISTORY',false]])
  await lib.dispose()
})

test('incremental changes use current membership and skip duplicate scans and duplicate commands',async()=>{
  const {paper,collection,dispatch,notify,snapshot,lib,store}=setup()
  const first=paper('FIRST',1), second=paper('SECOND',2)
  const c=collection('ONE',8,[first])
  let scans=0, reads=0, commits=0
  c.getChildItems=()=>{scans++;return c.docs}
  c.hasItem=id=>{reads++;return c.docs.some(p=>p.id===id)}
  store.dispatch=async cmd=>{if(cmd.type==='scan')commits++;return dispatch(cmd)}
  await dispatch({type:'project',name:'Research',collections:['1:ONE']})
  await tick()
  c.docs.push(second)
  for(let n=0;n<30;n++)notify('add','collection-item',['8-2'])
  await tick()
  assert.equal(scans,1)
  assert.equal(reads,1)
  assert.equal(commits,2)
  notify('remove','collection-item',['8-2'])
  await tick()
  assert.equal(commits,2)
  assert.equal(snapshot().candidates.length,2)
  c.docs.shift()
  notify('remove','collection-item',['8-1'])
  await tick()
  assert.equal(snapshot().candidates.length,1)
  c.docs.push(first)
  notify('add','collection-item',['8-1'])
  await tick()
  assert.equal(snapshot().candidates.find(x=>x.paperId==='1:FIRST').fresh,true)
  for(let i=0;i<20;i++)notify('refresh','item',[])
  await tick()
  assert.equal(scans,2)
  assert.equal(commits,4)
  await lib.dispose()
})

test('empty project still observes global refresh and collection removal keeps accepted work',async()=>{
  const {paper,collection,dispatch,notify,snapshot,lib}=setup()
  const c=collection('ONE',9,[])
  await dispatch({type:'project',name:'Research',collections:['1:ONE']})
  await tick()
  c.docs.push(paper('A',1),paper('B',2))
  notify('refresh','item',[])
  await tick()
  assert.equal(snapshot().candidates.length,2)
  const projectId=snapshot().projects[0].id
  await dispatch({type:'admit',projectId,paperIds:['1:A']})
  c.deleted=true
  notify('trash','collection',[9])
  await tick()
  assert.equal(snapshot().candidates.length,0)
  assert.equal(snapshot().tasks[0].paperId,'1:A')
  c.deleted=false
  notify('modify','collection',[9])
  await tick()
  assert.deepEqual(snapshot().candidates.map(c=>c.paperId),['1:B'])
  await lib.dispose()
})

test('a failing collection preserves its own candidates without starving a healthy project',async()=>{
  const {paper,collection,dispatch,snapshot,lib}=setup()
  const a=collection('A',8,[paper('ONE',1)])
  const b=collection('B',9,[])
  for(const key of ['A','B'])await dispatch({type:'project',name:key,collections:['1:'+key]})
  await tick()
  a.getChildItems=()=>{throw Error('unavailable')}
  b.docs.push(paper('TWO',2))
  await assert.rejects(lib.refresh(),/linked collections/)
  assert.deepEqual(snapshot().candidates.map(c=>[c.paperId,c.fresh]),[['1:ONE',false],['1:TWO',true]])
  await lib.dispose()
})

function replacePaper(master,old,library='users/1'){
  old.deleted=true
  master.getRelations=()=>({'dc:replaces':['http://zotero.org/'+library+'/items/'+old.key]})
}

test('a native merge preserves independent projects, active focus and result assignments across refresh and restore',async()=>{
  const {paper,collection,lib,dispatch,snapshot,z,errors,items}=setup()
  const old=paper('OLDENTRY',10), master=paper('NEWENTRY',11)
  const c=collection('ONE',50,[old])
  for(const name of ['Review','Experiment'])await dispatch({type:'project',name,collections:['1:ONE']})
  await lib.refresh()
  for(const p of snapshot().projects)await dispatch({type:'admit',projectId:p.id,paperIds:['1:OLDENTRY']})
  const [active,other]=snapshot().tasks
  await dispatch({type:'edit',id:other.id,changes:{stage:'deep',title:'My own task',steps:[{title:'Limits',done:true}]}})
  await dispatch({type:'start',id:active.id})
  const note=Object.assign(new z.Item('note'),{libraryID:1,parentID:old.id,text:'Original'})
  await note.saveTx()
  await tick()
  const annotation={id:50,key:'ANNO',libraryID:1,isAnnotation:()=>true,topLevelItem:old,annotationText:'Sample'}
  items.push(annotation)
  await dispatch({type:'result',result:{id:'1:ANNO',title:'Sample',kind:'annotation',paperId:'1:OLDENTRY',createdAt:1}})
  const before=snapshot()
  replacePaper(master,old)
  note.parentID=master.id
  annotation.topLevelItem=master
  c.docs.splice(0,1,master)
  await lib.refresh()
  const repaired=snapshot()
  assert.deepEqual(repaired.focus,before.focus)
  assert.deepEqual(repaired.tasks,before.tasks.map(x=>({...x,paperId:'1:NEWENTRY'})))
  assert.deepEqual(repaired.results,before.results.map(x=>({...x,paperId:'1:NEWENTRY'})))
  assert.equal(repaired.results.length,2)
  assert.ok(repaired.results.every(x=>x.taskId===active.id))
  assert.equal(repaired.candidates.length,0)
  assert.deepEqual(errors,[])
  await lib.refresh()
  assert.deepEqual(snapshot(),repaired)
  await lib.dispose()
  for(const input of [before,repaired]){
    const {lib,paper,collection,items,snapshot}=setup(JSON.parse(JSON.stringify(input)))
    const target=paper('NEWENTRY',11)
    target.getRelations=master.getRelations
    collection('ONE',50,[target])
    items.push({...annotation,topLevelItem:target},{...note,topLevelItem:target,isNote:()=>true,getNoteTitle:()=>note.text})
    await lib.refresh()
    assert.deepEqual(snapshot().tasks,repaired.tasks)
    assert.deepEqual(snapshot().results,repaired.results)
    assert.equal(snapshot().candidates.length,0)
    await lib.dispose()
  }
})

test('native relinking only trusts unique, live, same-library targets and never guesses from a DOI or a key',async()=>{
  for(const scenario of ['different-library','other-user','two-targets','source-still-live','same-project','unmoved-result','missing-index']){
    const {lib,paper,z,dispatch,snapshot,warnings}=setup()
    const old=paper('OLD',1), master=paper('NEW',2)
    await dispatch({type:'create',title:'Study',paper:serializePaper(old),projectId:''})
    if(scenario==='same-project')await dispatch({type:'create',title:'Other',paper:serializePaper(master),projectId:''})
    if(scenario==='unmoved-result'){
      await dispatch({type:'result',result:{id:'1:ANNO',title:'Original',kind:'annotation',paperId:'1:OLD',createdAt:5}})
    }
    const before=snapshot()
    replacePaper(master,old,scenario==='other-user'?'users/9':'users/1')
    if(scenario==='different-library')master.libraryID=2
    if(scenario==='two-targets')replacePaper(paper('SECOND',3),old)
    if(scenario==='source-still-live')old.deleted=false
    if(scenario==='missing-index')delete z.Relations
    await lib.refresh()
    assert.deepEqual(snapshot().tasks,before.tasks,scenario)
    assert.deepEqual(snapshot().results,before.results,scenario)
    assert.equal(snapshot().papers[0].missing===true,scenario!=='source-still-live',scenario)
    assert.equal(warnings.at(-1),['two-targets','same-project','unmoved-result'].includes(scenario)?1:0,scenario)
    await lib.dispose()
  }
})

test('native merge notification may precede the collection refresh and the merged note keeps its assignment',async()=>{
  const {lib,paper,notify,z,dispatch,snapshot}=setup()
  const old=paper('X',1), master=paper('Y',2)
  await dispatch({type:'create',title:'Study',paper:serializePaper(old),projectId:''})
  const task=snapshot().tasks[0].id
  await dispatch({type:'start',id:task})
  await tick()
  const note=Object.assign(new z.Item('note'),{libraryID:1,parentID:old.id,text:'Linked'})
  await note.saveTx()
  await tick()
  assert.equal(snapshot().results[0].taskId,task)
  replacePaper(master,old)
  note.parentID=2
  notify('modify','item',[note.id])
  notify('trash','item',[1])
  await tick()
  assert.equal(snapshot().tasks[0].paperId,'1:Y')
  assert.equal(snapshot().results[0].taskId,task)
  assert.equal(snapshot().results[0].paperId,'1:Y')
  await lib.dispose()
})

const {writeProgress} = bundle('src/library/writeback.ts')

test('batch progress indexes projects once per snapshot and skips indexing for tags alone', async () => {
  const {paper,z,items,lib}=setup()
  let reads=0
  const projects=Array.from({length:100},(_,i)=>({id:String(i),get name(){reads++;return 'Project '+i}}))
  const tasks=Array.from({length:200},(_,i)=>{
    const p=paper('P'+i,i+1)
    return {projectId:String(i%100),paperId:'1:'+p.key,stage:'todo',title:'Task '+i}
  })
  const ids=new Set(tasks.map(t=>t.paperId))
  const state={settings:{tags:true,notes:false},projects,tasks}
  await writeProgress(z,state,ids,()=>true)
  assert.equal(reads,0)
  state.settings.notes=true
  await writeProgress(z,state,ids,()=>true)
  assert.equal(reads,100)
  const notes=items.filter(i=>i.isNote?.())
  assert.equal(notes.length,200)
  assert.match(notes[199].getNote(),/Project 99 · Task 199/)
  projects[99]={id:'99',name:'Renamed'}
  await writeProgress(z,state,new Set(['1:P199']),()=>true)
  assert.match(notes[199].getNote(),/Renamed · Task 199/)
  lib.dispose()
})

test('writeback rejects mismatched libraries, malformed references and non-paper targets',async()=>{
  const {paper,z,items,prefs,lib}=setup()
  const target=paper('P',10)
  z.Items.getByLibraryAndKey=()=>target
  for(const id of ['2:P','1:P:extra','1:OTHER','1:P']) {
    if (id==='1:P') target.isRegularItem=()=>false
    const state={settings:{tags:true,notes:true},projects:[],tasks:[{paperId:id,title:'Private',stage:'todo'}]}
    await assert.rejects(writeProgress(z,state,new Set([id]),()=>true),AggregateError)
    assert.equal(items.length,1)
    assert.equal(target.tags.size,0)
    assert.equal(prefs.size,0)
  }
  lib.dispose()
})

test('a different note with the same parent and content is never claimed by a stale receipt',async()=>{
  const {paper,z,items,lib}=setup()
  paper('A',1)
  const state={settings:{notes:true},projects:[],tasks:[{paperId:'1:A',title:'Old',stage:'todo'}]}
  const save=()=>writeProgress(z,state,new Set(['1:A']),()=>true)
  await save()
  const note=items[1]
  const clone=Object.assign(new z.Item('note'),{libraryID:1,parentID:1,text:note.getNote()})
  const get=z.Items.getByLibraryAndKey
  z.Items.getByLibraryAndKey=(id,key)=>key===note.key?clone:get(id,key)
  state.tasks[0].title='Changed'
  await assert.rejects(save(),AggregateError)
  assert.equal(clone.getNote(),note.getNote())
  lib.dispose()
})

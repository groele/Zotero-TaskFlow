import type { State } from '../research/contract'
import { UI, day, clock } from './ui'
import { group } from './tasks'

type Range = 7 | 30


/** Split at local midnights, including the short and long days at DST boundaries. */
export function reviewData(state: State, range: Range, now: number) {
 const date = new Date(now)
 const bins = Array.from({length:range},(_,index) => {
  const a = new Date(date.getFullYear(),date.getMonth(),date.getDate()-range+1+index)
  const b = new Date(a.getFullYear(),a.getMonth(),a.getDate()+1)
  return {date:day(a),start:+a,end:+b,ms:0}
 })
 const start = bins[0].start
 const byProject = new Map<string|null,number>()
 const projectIds = new Map(state.tasks.map(t=>[t.id,t.projectId]))
 let cumulative = 0, duration = 0
 function accumulate(id:string|null,from:number,to:number) {
  const end = Math.min(to,now)
  if(end<=from)return
  cumulative += end-from
  const at = Math.max(from,start)
  if(end<=at)return
  duration += end-at
  const project = id===null?null:projectIds.get(id)||''
  byProject.set(project,(byProject.get(project)||0)+end-at)
  for(const bin of bins) {
   if(bin.start>=end)break
   if(bin.end>at)bin.ms+=Math.min(end,bin.end)-Math.max(at,bin.start)
  }
 }
 for(const session of state.sessions)accumulate(session.taskId,session.start,session.end)
 if(state.focus)accumulate(state.focus.taskId,state.focus.since,now)
 const done = state.tasks.filter(t=>t.stage==='done')
 const completed = done.filter(t=>t.completedAt!=null&&t.completedAt>=start&&t.completedAt<=now)
  .sort((a,b)=>(b.completedAt||0)-(a.completedAt||0))
 const linked = state.results.filter(r=>r.taskId)
 return {
  bins,duration,cumulative,completed,doneCount:done.length,
  linked:linked.length,recent:linked.filter(r=>r.createdAt>=start&&r.createdAt<=now).length,
  projects:Array.from(byProject.entries()).sort((a,b)=>b[1]-a[1]),
  activeDays:bins.filter(bin=>bin.ms>0).length,
 }
}
type Data = ReturnType<typeof reviewData>
function elapsed(ui:UI,ms:number) {
 if(ms<=0)return ui.tr('0 分钟','0 min')
 if(ms<1000)return ui.tr('< 1 秒','< 1 s')
 if(ms<3600000)return ui.time(ms)
 const min = Math.floor(ms/60000)%60
 return Math.floor(ms/3600000)+ui.tr(' 小时',' h')+(min?' '+min+ui.tr(' 分',' min'):'')
}

function dailyChart(ui:UI,stats:Data) {
 const {el,tr}=ui
 const dense=stats.bins.length===30
 const readout=el('small','rv-readout')
 const graph=el('div','rv-plot'+(dense?' rv-month':''))
 const peak=Math.max(...stats.bins.map(b=>b.ms))
 const scale=peak>3600000?3600000:peak>=60000?60000:1000
 const steps=[2,4,6,8,10,12,16,20,24,30,40,50,60]
 const top=(steps.find(v=>v*scale>=peak)??Math.ceil(peak/scale))*scale
 const unit=scale===3600000?tr('小时','h'):scale===60000?tr('分','min'):tr('秒','s')
 const label=(value:number)=>value/scale+' '+unit
 const axis=el('div','rv-axis',el('small','',label(top)),el('small','',label(top/2)),el('small','','0'))
 const chart=el('section','chart rv-panel',el('header','',el('h3','',tr('每日专注','Daily focus')),readout))
 const area=el('div','rv-area',axis,graph)
 chart.append(area)
 if(!peak){
  area.replaceChildren(el('p','rv-empty',tr('这段时间暂无专注记录。','No focus time in this period.')))
  return chart
 }
 const last=stats.bins.length-1
 const defaultIndex=stats.bins[last].ms>0?last:stats.bins.findLastIndex(b=>b.ms>0)
 const bars:HTMLElement[]=[]
 function show(index:number) {
  const bin=stats.bins[index]
  readout.textContent=(index===last?tr('今天','Today'):bin.date.slice(5))+' · '+clock(bin.ms)
  bars.forEach((b,i)=>{b.classList.toggle('rv-current',i===index);b.tabIndex=i===index?0:-1})
 }
 stats.bins.forEach((bin,index)=>{
  const fill=el('span','rv-fill')
  fill.style.height=bin.ms?'max(3px, '+100*bin.ms/top+'%)':'0'
  const caption=bin.date.slice(5).replace('-','/')
  const text=index===last?tr('今天','Today'):caption
  const visible=!dense||index===last||index%6===0
  const bar=el('div','rv-day',el('div','rv-track',fill),el('small','',visible&&text))
  bar.setAttribute('role','img')
  bar.setAttribute('aria-label',bin.date+' · '+clock(bin.ms))
  bar.title=bin.date+' · '+clock(bin.ms)
  bar.onmouseenter=()=>show(index)
  bar.onfocus=()=>show(index)
  bar.onclick=()=>bar.focus()
  bar.onkeydown=e=>{
   const pos=e.key==='ArrowLeft'?Math.max(0,index-1):e.key==='ArrowRight'?Math.min(last,index+1):
    e.key==='Home'?0:e.key==='End'?last:null
   if(pos!=null){e.preventDefault();bars[pos].focus()}
  }
  bars.push(bar)
  graph.append(bar)
 })
 show(defaultIndex)
 graph.onmouseleave=()=>{
  const focused=bars.findIndex(b=>b===ui.doc.activeElement)
  show(focused<0?defaultIndex:focused)
 }
 return chart
}

function projectChart(ui:UI,stats:Data) {
 const {tr,el}=ui
 const panel=el('section','rv-panel',el('header','',el('h3','',tr('项目投入','Time by project')),
  el('small','',tr('专注占比','Focus share'))))
 if(!stats.projects.length){
  panel.append(el('p','rv-empty',tr('专注后，这里会按项目汇总时间。','Focus on a task to see its project here.')))
  return panel
 }
 const rows=el('div','rv-projects')
 for(const [id,ms] of stats.projects) {
  const name=id===null?tr('自由专注','Free focus'):ui.projectName(id)
  const ratio=ms/stats.duration*100
  const percent=ratio<1?'<1%':ratio.toFixed(0)+'%'
  const title=id&&ui.projectNames.has(id)?ui.button(name,()=>ui.go('project',id),undefined,'rv-name'):el('span','rv-name',name)
  const meter=el('progress')
  meter.max=stats.duration;meter.value=ms
  meter.setAttribute('aria-label',name)
  meter.setAttribute('aria-valuetext',clock(ms)+' · '+percent)
  const value=el('small','',elapsed(ui,ms))
  value.title=clock(ms)
  rows.append(el('div','rv-project',title,value,meter,el('small','rv-share',percent)))
 }
 panel.append(rows)
 return panel
}

export function review(ui:UI) {
 const {tr,el}=ui
 const range=ui.reviewDays
 const stats=reviewData(ui.state,range,Date.now())
 const tabs=el('div','rv-tabs')
 tabs.setAttribute('role','group')
 tabs.setAttribute('aria-label',tr('统计周期','Period'))
 for(const days of [7,30] as const) {
  const button=ui.button(tr('近 '+days+' 天',days+' days'),()=>{
   if(days===range)return
   ui.reviewDays=days;ui.limit=60;ui.render()
   ui.body.querySelector<HTMLElement>('.rv-tabs [aria-pressed="true"]')?.focus()
  })
  button.setAttribute('aria-pressed',String(days===range))
  tabs.append(button)
 }
 const dateText=stats.bins[0].date+' – '+stats.bins[range-1].date
 const toolbar=el('div','rv-toolbar',el('small','',ui.icon('calendar'),dateText),tabs)
 const metric=(name:string,value:string,summary:string,icon:'time'|'done'|'book'|'calendar')=>
  el('div','rv-metric',el('small','',ui.icon(icon),name),el('strong','',value),el('small','',summary))
 const all=tr('累计 ','All time ')
 const metrics=el('div','rv-metrics',
  metric(tr('专注时长','Focus time'),elapsed(ui,stats.duration),all+elapsed(ui,stats.cumulative),'time'),
  metric(tr('完成任务','Tasks completed'),String(stats.completed.length),all+stats.doneCount,'done'),
  metric(tr('新建并关联的成果','New linked results'),String(stats.recent),all+stats.linked,'book'),
  metric(tr('专注天数','Active days'),stats.activeDays+' / '+range,tr('日均 ','Daily avg ')+elapsed(ui,stats.duration/range),'calendar'))
 const completed=group(ui,tr('本期完成','Completed in this period'),stats.completed)
 if(!stats.completed.length)completed.append(el('p','rv-note',tr('本期还没有已完成的任务。','No tasks completed in this period.')))
 return el('div','rv',toolbar,metrics,el('div','rv-grid',dailyChart(ui,stats),projectChart(ui,stats)),completed)
}

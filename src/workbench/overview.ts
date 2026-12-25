import {UI,day,onToday} from './ui'

/** Local dates keep the session split correct even on 23- or 25-hour days. */
export function daySummary(ui:UI){
 const {state,today,el,tr}=ui
 const midnight=new Date()
 midnight.setHours(0,0,0,0)
 const start=midnight.getTime()
 const now=Date.now()
 const total=state.sessions.reduce((n,s)=>n+Math.max(0,Math.min(now,s.end)-Math.max(start,s.start)),0)
 const active=state.focus
 const done=state.tasks.filter(t=>t.stage==='done'&&t.completedAt!==undefined&&day(new Date(t.completedAt))===today).length
 const remaining=state.tasks.filter(t=>onToday(t,today)||t.id===active?.taskId).length
 const size=done+remaining
 const ring=el('span','dial')
 ring.style.setProperty('--sweep',(size?360*done/size:0)+'deg')
 ring.setAttribute('aria-hidden','true')
 const time=el('time','duration')
 time.dataset.base=String(total)
 time.dataset.since=active?String(Math.max(active.since,start)):''
 updateTotal(time,ui)
 return el('div','day-summary',
   !!state.tasks.length&&el('span','day-done',ring,tr('已完成','Done'),el('strong','',done+' / '+size)),
   el('span','day-time',ui.icon('time'),tr('今日专注','Focus today'),time))
}

export function updateTotal(time:HTMLElement,ui:UI){
 const elapsed=Number(time.dataset.base)+(time.dataset.since?Math.max(0,Date.now()-Number(time.dataset.since)):0)
 const mins=Math.floor(elapsed/60000)
 const value=mins===0&&elapsed>0?ui.tr('不足 1 分钟','<1 min'):
   (mins>=60?Math.floor(mins/60)+ui.tr(' 小时 ',' h '):'')+mins%60+ui.tr(' 分钟',' min')
 if(time.textContent!==value)time.textContent=value
}

// Original line drawing, generated only for the active reading panel or the welcome state.
export function contours(ui:UI){
 const ns='http://www.w3.org/2000/svg'
 const svg=ui.doc.createElementNS(ns,'svg')
 svg.classList.add('contours')
 svg.setAttribute('viewBox','0 0 560 160')
 svg.setAttribute('preserveAspectRatio','none')
 svg.setAttribute('aria-hidden','true')
 for(let i=0;i<21;i++){
   const p=ui.doc.createElementNS(ns,'path')
   p.setAttribute('d',[
    'M -5 '+(142+i*2),
    'C 85 '+(162+i*2)+' 126 '+(48+i*5)+' 245 '+(87+i*3),
    'S 407 '+(213-i*8)+' 565 '+(i*5-15)
   ].join(' '))
   svg.append(p)
 }
 return svg
}

export function issueBanner(ui:UI){
 const {el,tr}=ui
 const retry=ui.button(tr('重新同步','Retry sync'),async()=>{
   retry.disabled=true
   try{await ui.api.refresh()}finally{retry.disabled=false}
 },'refresh','link')
 const box=el('div','sync-issue',el('span','',ui.issue),retry)
 box.setAttribute('role','status')
 return box
}

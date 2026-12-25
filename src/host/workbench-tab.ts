const html='http://www.w3.org/1999/xhtml'
const type='taskflow'
const title='Zotero TaskFlow'

interface TabHost {
 add(options:{type:string;title:string;select:boolean;data:{icon:string};onClose:()=>void}):{id:string;container:HTMLElement}
 select(id:string):void
 close(id:string):void
}

type MainWindow=Window & {Zotero_Tabs?:TabHost}
interface Page {
 id:string
 frame:HTMLIFrameElement
 close():void
}

/** The host owns the tab and its history. The frame owns its document and subscriptions. */
export class WorkbenchTabs {
 private readonly pages=new Map<MainWindow,Page>()
 constructor(private readonly base:string, private readonly log:(error:unknown)=>void){}

 has(win:MainWindow){return !!this.pages.get(win)?.frame.isConnected}

 open(win:MainWindow){
  const tabs=win?.Zotero_Tabs
  if(!win||win.closed||!tabs?.add||!tabs.select||!tabs.close)throw Error('Zotero tabs unavailable')
  const previous=this.pages.get(win)
  if(previous){
   if(previous.frame.isConnected){
    try {
     tabs.select(previous.id)
     win.focus()
     return
    }catch(error){this.log(error)}
   }
   previous.close()
  }

  const doc=win.document
  const style=doc.createElementNS(html,'style')
  style.textContent=`
   .icon-item-type[data-item-type="${type}"], .tab-icon[data-item-type="${type}"] {
     width:16px; height:16px; background:url("${this.base}icons/taskflow.svg") center/contain no-repeat !important;
   }`
  const frame=doc.createElementNS(html,'iframe') as HTMLIFrameElement
  frame.className='taskflow-workbench-frame'
  frame.title=title
  frame.style.cssText='display:block;flex:1 1 auto;width:100%;height:100%;min-width:0;min-height:0;border:0'
  let closed=false
  let id=''
  const dispose=(removeTab:boolean)=>{
   if(closed)return
   closed=true
   if(this.pages.get(win)?.frame===frame)this.pages.delete(win)
   frame.remove()
   style.remove()
   if(removeTab&&id&&!win.closed){
    try{tabs.close(id)}catch(error){this.log(error)}
   }
  }
  try{
   ;(doc.head||doc.documentElement).append(style)
   const tab=tabs.add({type,title,select:true,data:{icon:type},onClose:()=>dispose(false)})
   id=tab?.id
   if(!id||!tab.container||closed)throw Error('Zotero did not create the TaskFlow tab')
   Object.assign(tab.container.style,{display:'flex',minWidth:'0',minHeight:'0',overflow:'hidden'})
   this.pages.set(win,{id,frame,close:()=>dispose(true)})
   frame.src=this.base+'index.html?mode=main'
   tab.container.append(frame)
   win.focus()
  }catch(error){
   dispose(true)
   throw error
  }
 }

 detach(win:MainWindow){this.pages.get(win)?.close()}
 closeAll(){for(const page of this.pages.values())page.close()}
}

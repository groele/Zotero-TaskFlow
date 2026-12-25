import {WorkbenchTabs} from './workbench-tab'
import type {Navigation} from '../research/contract'

interface Transfer {
 source:Window
 windowed:boolean
 navigation:Navigation
 timer:number
}

export class WorkspaceWindows {
 private readonly tabs:WorkbenchTabs
 private readonly popups=new Map<Window,Window>()
 private readonly pending=new Map<Window,Transfer>()
 constructor(base:string,private popup:(owner:Window)=>Window,private save:(windowed:boolean)=>Promise<void>,private log:(error:unknown)=>void){
  this.tabs=new WorkbenchTabs(base,log)
 }
 private owner(view:Window){
  for(const [owner,popup] of this.popups)if(popup===view)return owner
  return view.parent
 }
 private showPopup(owner:Window){
  const existing=this.popups.get(owner)
  if(existing&&!existing.closed){existing.focus();return}
  const win=this.popup(owner)
  if(!win||win.closed)throw Error('Workspace window unavailable')
  this.popups.set(owner,win)
  win.addEventListener('load',()=>{
   win.addEventListener('unload',()=>{
    if(this.popups.get(owner)===win)this.popups.delete(owner)
   },{once:true})
  },{once:true})
  win.focus()
 }
 open(owner:Window,windowed:boolean){
  if(this.pending.has(owner))return
  const popup=this.popups.get(owner)
  if(popup&&!popup.closed){popup.focus();return}
  if(windowed&&!this.tabs.has(owner))this.showPopup(owner)
  else this.tabs.open(owner)
 }
 move(source:Window,navigation:Navigation){
  const owner=this.owner(source)
  if(!owner||owner.closed||this.pending.has(owner))return
  const windowed=this.popups.get(owner)!==source
  if(windowed&&!this.tabs.has(owner))throw Error('Workspace tab unavailable')
  const timer=owner.setTimeout(()=>this.cancel(owner),12000)
  this.pending.set(owner,{source,windowed,navigation,timer})
  try{
   if(windowed)this.showPopup(owner)
   else this.tabs.open(owner)
  }catch(error){
   this.cancel(owner)
   throw error
  }
 }
 private transfer(view:Window){
  const owner=this.owner(view)
  const entry=this.pending.get(owner)
  if(entry&&entry.source!==view&&entry.windowed===(this.popups.get(owner)===view))return entry
 }
 navigation(view:Window){return this.transfer(view)?.navigation}
 // Close the source only after the target has mounted and the preference is durable.
 async ready(view:Window){
  const entry=this.transfer(view)
  if(!entry)return
  const owner=this.owner(view)
  owner.clearTimeout(entry.timer)
  try{
   await this.save(entry.windowed)
   if(this.pending.get(owner)!==entry)return
   this.pending.delete(owner)
   if(view.closed)return
   if(entry.windowed)this.tabs.detach(owner)
   else if(!entry.source.closed)entry.source.close()
   view.focus()
  }catch(error){
   this.log(error)
   this.cancel(owner)
   if(!entry.source.closed)entry.source.alert(String(error))
  }
 }
 private cancel(owner:Window){
  const entry=this.pending.get(owner)
  if(!entry)return
  this.pending.delete(owner)
  owner.clearTimeout(entry.timer)
  if(entry.windowed)this.popups.get(owner)?.close()
  else this.tabs.detach(owner)
  if(!entry.source.closed)entry.source.focus()
 }
 detach(owner:Window){
  const entry=this.pending.get(owner)
  if(entry)owner.clearTimeout(entry.timer)
  this.pending.delete(owner)
  this.tabs.detach(owner)
  const popup=this.popups.get(owner)
  this.popups.delete(owner)
  if(popup&&!popup.closed)popup.close()
 }
 closeAll(){
  for(const owner of new Set([...this.pending.keys(),...this.popups.keys()]))this.detach(owner)
  this.tabs.closeAll()
 }
}

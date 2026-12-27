export type Stage = 'todo'|'skim'|'deep'|'done'
export type Profile = 'general'|'theory'|'experiment'|'review'|'algorithm'
export interface Collection { id:string; name:string }
export interface Paper { id:string; title:string; author:string; year:string; missing?:boolean }
export interface Project { id:string; name:string; collections:string[]; pendingCollections?:string[] }
export interface Candidate { projectId:string; paperId:string; fresh:boolean; ignored:boolean }
export interface Task {
 kind?:'todo'
 id:string; projectId:string; paperId?:string; title:string; stage:Stage; planned:string; due:string
 createdAt:number; completedAt?:number; elapsed:number; important:boolean; profile?:Profile
 steps:{title:string;done:boolean}[]
}
export interface ResultLink { id:string; paperId:string; taskId?:string; title:string; kind:'note'|'annotation'; createdAt:number }
export interface State {
 revision:number; projects:Project[]; papers:Paper[]; candidates:Candidate[]; tasks:Task[]
 results:ResultLink[]
 // A null task ID identifies free focus. The subtotal exists until the user ends the session.
 focus:null|{taskId:string|null;since:number;startedRevision?:number}; sessions:{taskId:string|null;start:number;end:number}[]
 freeElapsed?:number
 settings:{notes:boolean;tags:boolean;windowed?:boolean}
}
export type Command =
 | {type:'project';id?:string;name:string;collections:string[];expected?:Pick<Project,'name'|'collections'>}
 | {type:'scan';projectId:string;papers:Paper[];initial:boolean;baselineIds?:string[];expectedCollections?:string[]}
 | {type:'paper';paper:Paper}
 | {type:'relink';revision:number;sources:string[];target:Paper}
 | {type:'ignore'|'admit'|'restore';projectId:string;paperIds:string[];planned?:string}
 | {type:'schedule';items:{id:string;planned:string}[];planned:string}
 | {type:'todo';title:string;planned:string}
 | {type:'create';projectId:string;paper?:Paper;title:string;planned?:string;due?:string;important?:boolean;stage?:Stage;profile?:Profile}
 | {type:'edit';id:string;changes:Partial<Pick<Task,'title'|'planned'|'due'|'important'|'stage'|'profile'|'steps'>>;
    expected?:{task:Task}|{stage:Stage;planned?:string}}
 | {type:'step';id:string;index:number;title:string;profile?:Profile;done:boolean}
 | {type:'start'|'stop';id:string|null;expected?:Pick<State,'focus'|'freeElapsed'>}
 | {type:'endFree';expected?:Pick<State,'focus'|'freeElapsed'>}
 | {type:'result';result:ResultLink;historical?:boolean}
 | {type:'history';results:ResultLink[];removeIds?:string[]}
 | {type:'assign';resultId:string;taskId?:string}
 | {type:'layout';windowed:boolean}
 | {type:'settings';notes:boolean;tags:boolean}
export interface Store {
 snapshot():State
 dispatch(cmd:Command):Promise<void>
 subscribe(listener:(state:State)=>void):()=>void
 close():Promise<void>
}
export interface Library {
 collections():Collection[]
 refresh():Promise<void>
 open(paperId:string,resultId?:string):void
 dispose():void|Promise<void>
}
export interface Navigation {
 page:'today'|'pool'|'tasks'|'projects'|'calendar'|'board'|'matrix'|'review'|'project'
 project:string;poolProject:string;query:string;month:number;limit:number;scroll:number
 filter:'all'|'fresh'|'initial'|'ignored'
 taskFilter:'all'|'daily'|'unscheduled'|'important'|'due'|'done'
 selected:string[];collapsed:string[];expandedDays:string[]
 planning:boolean;planDate:string;schedule:[string,string][];reviewDays:7|30
}
export interface WorkbenchAPI extends Omit<Store,'close'>, Omit<Library,'dispose'> {
 onLibraryError?(fn:(message:string)=>void):()=>void
 switchWorkspace?(source:Window,navigation:Navigation):void
 navigation?(view:Window):Navigation|undefined
 workspaceReady?(view:Window):void
 openWindow(mode:'main'|'companion'):void
}

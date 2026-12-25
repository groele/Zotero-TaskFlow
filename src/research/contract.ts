export type Stage = 'todo'|'skim'|'deep'|'done'
export type Profile = 'general'|'theory'|'experiment'|'review'|'algorithm'
export interface Collection { id:string; name:string }
export interface Paper { id:string; title:string; author:string; year:string; missing?:boolean }
export interface Project { id:string; name:string; collections:string[]; pendingCollections?:string[] }
export interface Candidate { projectId:string; paperId:string; fresh:boolean; ignored:boolean }
export interface Task {
 id:string; projectId:string; paperId?:string; title:string; stage:Stage; planned:string; due:string
 createdAt:number; completedAt?:number; elapsed:number; important:boolean; profile?:Profile
 steps:{title:string;done:boolean}[]
}
export interface ResultLink { id:string; paperId:string; taskId?:string; title:string; kind:'note'|'annotation'; createdAt:number }
export interface State {
 revision:number; projects:Project[]; papers:Paper[]; candidates:Candidate[]; tasks:Task[]
 results:ResultLink[]; focus:null|{taskId:string;since:number}; sessions:{taskId:string;start:number;end:number}[]
 settings:{notes:boolean;tags:boolean}
}
export type Command =
 | {type:'project';id?:string;name:string;collections:string[]}
 | {type:'scan';projectId:string;papers:Paper[];initial:boolean;baselineIds?:string[];expectedCollections?:string[]}
 | {type:'paper';paper:Paper}
 | {type:'ignore'|'admit'|'restore';projectId:string;paperIds:string[];planned?:string}
 | {type:'schedule';items:{id:string;planned:string}[];planned:string}
 | {type:'create';projectId:string;paper?:Paper;title:string;planned?:string;due?:string;important?:boolean;stage?:Stage;profile?:Profile}
 | {type:'edit';id:string;changes:Partial<Pick<Task,'title'|'planned'|'due'|'important'|'stage'|'profile'|'steps'>>}
 | {type:'start'|'stop';id:string}
 | {type:'result';result:ResultLink;historical?:boolean}
 | {type:'history';results:ResultLink[];removeIds?:string[]}
 | {type:'assign';resultId:string;taskId?:string}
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
export interface WorkbenchAPI extends Omit<Store,'close'>, Omit<Library,'dispose'> {
 onLibraryError?(fn:(message:string)=>void):()=>void
 openWindow(mode:'main'|'companion'):void
}

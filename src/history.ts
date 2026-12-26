import {deepCopy} from './types';
/** Snapshots are recorded outside React state updaters, which StrictMode may repeat. */
export class History<T> {
  past:T[]=[]; future:T[]=[];
  constructor(private limit=40){}
  push(current:T){this.past.push(deepCopy(current));if(this.past.length>this.limit)this.past.shift();this.future=[];}
  undo(current:T):T|undefined{const next=this.past.pop();if(next!==undefined)this.future.push(deepCopy(current));return next;}
  redo(current:T):T|undefined{const next=this.future.pop();if(next!==undefined)this.past.push(deepCopy(current));return next;}
  setLimit(limit:number){this.limit=limit;while(this.past.length>limit)this.past.shift();}
  clear(){this.past=[];this.future=[];}
}

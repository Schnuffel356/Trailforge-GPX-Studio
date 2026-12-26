import {openDB} from 'idb';
import {Project,AppSettings,DEFAULT_SETTINGS} from './types';
const dbPromise=()=>openDB('trailforge',1,{upgrade(db){db.createObjectStore('projects',{keyPath:'id'});}});
export async function saveProject(p:Project){const db=await dbPromise();await db.put('projects',{...p,updatedAt:Date.now()});}
export async function getProjects():Promise<Project[]>{const db=await dbPromise();return(await db.getAll('projects')).sort((a,b)=>b.updatedAt-a.updatedAt);}
export async function loadProject(id:string):Promise<Project|undefined>{const db=await dbPromise();return db.get('projects',id);}
export async function deleteProject(id:string){const db=await dbPromise();await db.delete('projects',id);}
export async function clearProjects(){const db=await dbPromise();await db.clear('projects');}
export function getSettings():AppSettings{
  try{
    const saved=JSON.parse(localStorage.getItem('trailforge-settings')||'{}');
    const settings={...DEFAULT_SETTINGS,...saved,optimizationVersion:2};
    if(!saved.optimizationVersion && saved.optimizationMethod==='thin')settings.optimizationMethod='auto';
    return settings;
  }catch{return {...DEFAULT_SETTINGS};}
}
export function saveSettings(s:AppSettings){localStorage.setItem('trailforge-settings',JSON.stringify(s));}

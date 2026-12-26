import {tr,type Language} from './i18n';
export interface GPSPoint {
  id: string; lat: number; lon: number; ele?: number; time?: string;
  name?: string; desc?: string; sym?: string; type?: string;
  extensions?: string; estimatedTime?: boolean; estimatedElevation?: boolean; extraXml?: string[];
}
export interface GPXTrack {
  id: string; name: string; color: string; visible: boolean; kind: 'track' | 'route';
  segments: GPSPoint[][]; desc?: string; extensions?: string;
  width?: number; opacity?: number; extraXml?: string[]; segmentExtensions?: (string | undefined)[];
}
export interface Project {
  id: string; name: string; tracks: GPXTrack[]; waypoints: GPSPoint[];
  metadata?: string; namespaceAttrs?: Record<string,string>; updatedAt: number;
}
export type ToolMode = 'select'|'add'|'cut'|'waypoint';
export type MapStyle = 'osm'|'topo'|'outdoor';
export type ProfileType = 'elevation'|'speed'|'grade'|'speedTime'|'elevationTime';
export interface AppSettings {
  language: Language;
  theme: 'light'|'dark'|'system'; mapStyle: MapStyle; distanceUnit:'km'|'mi';
  elevationUnit:'m'|'ft'; speedUnit:'kmh'|'mph'; width:number; pointSize:number;
  optimizationVersion:number; optimizationMin:number; optimizationMax:number; optimizationMethod:'auto'|'thin'|'exact'|'resample'; optimizationInterpolate:boolean; tolerance:number; duplicateTolerance:number; outlierSpeed:number;
  elevationFilter:number; gradeWindow:number; movingThreshold:number; autosave:boolean; defaultColor:string; colorBy:'track'|'elevation'|'speed'; directions:boolean;
}
export const DEFAULT_SETTINGS: AppSettings = {
  language:'de', theme:'light', mapStyle:'osm', distanceUnit:'km', elevationUnit:'m', speedUnit:'kmh',
  width:4, pointSize:7, optimizationVersion:2, optimizationMin:10, optimizationMax:500, optimizationMethod:'auto', optimizationInterpolate:true, tolerance:8, duplicateTolerance:1.5,
  outlierSpeed:100, elevationFilter:3, gradeWindow:50, movingThreshold:1.5, autosave:true, defaultColor:'#ff653f', colorBy:'track', directions:true
};
export const COLORS = ['#ff653f','#2563eb','#0d9488','#8b5cf6','#eab308','#ec4899','#1d4ed8','#22a06b'];
export const uid = () => {
  if(typeof crypto!=='undefined'&&typeof crypto.randomUUID==='function')return crypto.randomUUID();
  const bytes=new Uint8Array(16);
  if(typeof crypto!=='undefined'&&crypto.getRandomValues)crypto.getRandomValues(bytes);
  else for(let i=0;i<16;i++)bytes[i]=Math.floor(Math.random()*256);
  return Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
};
export const emptyProject = ():Project => ({id:uid(),name:tr("Unbenanntes Projekt"),tracks:[],waypoints:[],updatedAt:Date.now()});
export const deepCopy = <T,>(object:T):T => structuredClone(object);
export const flat = (t:GPXTrack) => t.segments.flat();
export function pointLocation(t:GPXTrack,pointId:string):[number,number]|null {
  for(let s=0;s<t.segments.length;s++){const i=t.segments[s].findIndex(p=>p.id===pointId); if(i!==-1)return [s,i];}
  return null;
}

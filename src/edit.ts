import {tr} from './i18n';
import {validatePoint} from './validation';
import {distance} from './geo';
import {GPSPoint,GPXTrack,Project,uid,pointLocation,deepCopy} from './types';
export function editPoint(project:Project,trackId:string,pointId:string,patch:Partial<GPSPoint>):Project{
  const next=deepCopy(project),t=next.tracks.find(x=>x.id===trackId);if(!t)return project;
  const pos=pointLocation(t,pointId);if(!pos)return project;
  const updated={...t.segments[pos[0]][pos[1]],...patch,id:pointId};validatePoint(updated);
  t.segments[pos[0]][pos[1]]=updated;return next;
}
export function deletePoints(project:Project,trackId:string,ids:string[]):Project{
  const next=deepCopy(project),t=next.tracks.find(x=>x.id===trackId);if(!t)return project;
  const set=new Set(ids);const filtered=t.segments.map((s,i)=>({points:s.filter(p=>!set.has(p.id)),ext:t.segmentExtensions?.[i]})).filter(s=>s.points.length);
  t.segments=filtered.map(s=>s.points);t.segmentExtensions=filtered.map(s=>s.ext);
  return next;
}
export function splitTrack(project:Project,trackId:string,pointId:string):Project{
  const next=deepCopy(project),index=next.tracks.findIndex(t=>t.id===trackId);if(index<0)return project;
  const t=next.tracks[index],pos=pointLocation(t,pointId);if(!pos)return project;
  const [s,i]=pos,left=[...t.segments.slice(0,s),t.segments[s].slice(0,i+1)].filter(p=>p.length);
  const right=[t.segments[s].slice(i),...t.segments.slice(s+1)].filter(p=>p.length);
  if(!right.length||!left.length||right.flat().length<2||left.flat().length<2)return project;
  next.tracks.splice(index,1,{...t,name:t.name+(" "+tr("· Teil 1")),segments:left,segmentExtensions:t.segmentExtensions?.slice(0,s+1)},
    {...t,id:uid(),name:t.name+(" "+tr("· Teil 2")),segments:right.map(seg=>seg.map(p=>({...p,id:uid()}))),segmentExtensions:t.segmentExtensions?.slice(s)});
  return next;
}
export function reverseTrack(project:Project,id:string):Project{
  const next=deepCopy(project),t=next.tracks.find(x=>x.id===id);if(!t)return project;
  t.segments=t.segments.slice().reverse().map(seg=>seg.slice().reverse());
  t.segmentExtensions=t.segmentExtensions?.slice().reverse();
  return next;
}
export function mergeTracks(project:Project,ids:string[]):Project{
  if(ids.length<2)return project;
  const next=deepCopy(project),selected=ids.map(id=>next.tracks.find(t=>t.id===id)).filter((t):t is GPXTrack=>!!t);
  if(selected.length<2)return project;
  const merged:GPXTrack={...selected[0],id:uid(),name:selected.map(t=>t.name).join(' + '),
    kind:'track',segments:selected.flatMap(t=>t.segments),segmentExtensions:selected.flatMap(t=>t.segments.map((_,i)=>t.segmentExtensions?.[i]))};
  next.tracks=next.tracks.filter(t=>!ids.includes(t.id));next.tracks.push(merged);return next;
}
export function interpolateTimes(points:GPSPoint[]):GPSPoint[]{
  const result=points.map(p=>({...p}));
  for(let a=0;a<result.length-1;a++){
    const start=result[a].time?Date.parse(result[a].time!):NaN;if(!Number.isFinite(start))continue;
    let b=a+1;while(b<result.length&&!result[b].time)b++;
    if(b>=result.length)break;
    const end=Date.parse(result[b].time!);
    if(!Number.isFinite(end)||end<=start)continue;
    const distances=[0];for(let i=a+1;i<=b;i++)distances.push(distances.at(-1)!+distance(result[i-1],result[i]));
    const total=distances.at(-1)!;
    for(let i=a+1;i<b;i++){const ratio=total?distances[i-a]/total:(i-a)/(b-a);result[i].time=new Date(start+(end-start)*ratio).toISOString();result[i].estimatedTime=true;}
    a=b-1;
  }
  return result;
}

export function insertPoint(project:Project,trackId:string,segment:number,index:number,point:GPSPoint):Project{
  validatePoint(point);const next=deepCopy(project),track=next.tracks.find(t=>t.id===trackId);
  if(!track||!track.segments[segment])return project;
  track.segments[segment].splice(index,0,point);return next;
}
export function sectionTrack(track:GPXTrack,ids:string[]):GPXTrack{
  const set=new Set(ids),segments=track.segments.map((s,i)=>({points:s.filter(p=>set.has(p.id)),ext:track.segmentExtensions?.[i]})).filter(s=>s.points.length);
  return {...track,segments:segments.map(s=>s.points),segmentExtensions:segments.map(s=>s.ext)};
}

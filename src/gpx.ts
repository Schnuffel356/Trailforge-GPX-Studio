import {tr} from './i18n';
import {validatePoint} from './validation';
import {COLORS,GPSPoint,GPXTrack,Project,uid} from './types';
const GPX_NS='http://www.topografix.com/GPX/1/1';
const child=(node:Element,name:string) => Array.from(node.children).find(e=>e.localName===name);
const children=(node:Element,name:string) => Array.from(node.children).filter(e=>e.localName===name);
const value=(node:Element,name:string) => child(node,name)?.textContent?.trim()||undefined;
const xml=(node?:Element) => node?new XMLSerializer().serializeToString(node):undefined;
const valid=(x:number,min:number,max:number)=>Number.isFinite(x)&&x>=min&&x<=max;
function parsePoint(node:Element):GPSPoint {
  const lat=Number(node.getAttribute('lat')),lon=Number(node.getAttribute('lon'));
  if(!valid(lat,-90,90)||!valid(lon,-180,180)||!node.hasAttribute('lat')||!node.hasAttribute('lon'))throw Error(tr("GPS-Punkt mit ungültigen Koordinaten gefunden."));
  const eleString=value(node,'ele'),ele=eleString===undefined?undefined:Number(eleString);
  const time=value(node,'time');
  const point:GPSPoint = {id:uid(),lat,lon,ele:Number.isFinite(ele)?ele:undefined,time,
    name:value(node,'name'),desc:value(node,'desc'),sym:value(node,'sym'),
    type:value(node,'type'),estimatedTime:!!node.getElementsByTagNameNS('urn:trailforge:gpx:1','estimatedTime').length,estimatedElevation:!!node.getElementsByTagNameNS('urn:trailforge:gpx:1','estimatedElevation').length,extensions:xml(child(node,'extensions')),
    extraXml:Array.from(node.children).filter(e=>!['ele','time','name','desc','sym','type','extensions'].includes(e.localName)).map(e=>xml(e)!)};
  validatePoint(point);return point;
}
export function parseGPX(content:string,fileName='Import.gpx',offset=0):{tracks:GPXTrack[],waypoints:GPSPoint[],metadata?:string,namespaceAttrs:Record<string,string>} {
  if(/<!DOCTYPE/i.test(content))throw Error(tr("GPX-Dateien mit DTD werden nicht unterstützt."));
  const doc=new DOMParser().parseFromString(content,'application/xml');
  if(doc.querySelector('parsererror'))throw Error(tr("Die Datei enthält ungültiges XML."));
  const root=doc.documentElement;
  if(root.localName!=='gpx')throw Error(tr("Keine gültige GPX-Datei: <gpx> fehlt."));
  const namespaceAttrs:Record<string,string>={};
  for(const a of Array.from(root.attributes)){if(a.name.startsWith('xmlns:'))namespaceAttrs[a.name]=a.value;}
  const tracks:GPXTrack[]=[];
  const make=(node:Element,kind:'track'|'route',segs:GPSPoint[][])=>{
    if(segs.every(s=>s.length===0))return;
    tracks.push({id:uid(),name:value(node,'name')||fileName.replace(/\.gpx$/i,'')+(tracks.length?' '+(tracks.length+1):''),
      color:COLORS[(offset+tracks.length)%COLORS.length],visible:true,kind,segments:segs,
      desc:value(node,'desc'),extensions:xml(child(node,'extensions')),
      extraXml:Array.from(node.children).filter(e=>!['name','desc','extensions','trkseg','trkpt','rtept'].includes(e.localName)).map(e=>xml(e)!),
      segmentExtensions:kind==='track'?children(node,'trkseg').map(e=>xml(child(e,'extensions'))):undefined});
  };
  for(const trk of children(root,'trk')){
    const segNodes=children(trk,'trkseg');const segments=segNodes.map(s=>children(s,'trkpt').map(parsePoint));
    if(!segments.length){const pts=children(trk,'trkpt').map(parsePoint);if(pts.length)segments.push(pts);}
    make(trk,'track',segments);
  }
  for(const rte of children(root,'rte'))make(rte,'route',[children(rte,'rtept').map(parsePoint)]);
  const waypoints=children(root,'wpt').map(parsePoint);
  if(!tracks.length&&!waypoints.length)throw Error(tr("Die GPX-Datei enthält keine Tracks, Routen oder Wegpunkte."));
  return {tracks,waypoints,metadata:xml(child(root,'metadata')),namespaceAttrs};
}
const put=(parent:Element,key:string,v:unknown,doc:Document)=>{
  if(v===undefined||v===null||v==='')return;
  const e=doc.createElementNS(GPX_NS,key);e.textContent=String(v);parent.appendChild(e);
};
function attachXml(doc:Document,parent:Element,raw?:string){
  if(!raw)return;
  const parsed=new DOMParser().parseFromString(raw,'application/xml');
  if(parsed.querySelector('parsererror'))throw Error(tr("Erweiterungsdaten enthalten ungültiges XML."));
  parent.appendChild(doc.importNode(parsed.documentElement,true));
}
function writePoint(doc:Document,parent:Element,p:GPSPoint,tag:string){
  validatePoint(p);
  const e=doc.createElementNS(GPX_NS,tag);
  e.setAttribute('lat',String(p.lat));e.setAttribute('lon',String(p.lon));
  put(e,'ele',p.ele,doc);put(e,'time',p.time,doc);
  put(e,'name',p.name,doc);put(e,'desc',p.desc,doc);put(e,'sym',p.sym,doc);put(e,'type',p.type,doc);
  for(const raw of p.extraXml||[])attachXml(doc,e,raw);
  // GPX 1.1 defines a strict order for standard point elements.
  const order=['ele','time','magvar','geoidheight','name','cmt','desc','src','link','sym','type','fix','sat','hdop','vdop','pdop','ageofdgpsdata','dgpsid'];
  Array.from(e.children).sort((a,b)=>order.indexOf(a.localName)-order.indexOf(b.localName)).forEach(n=>e.appendChild(n));
  attachXml(doc,e,p.extensions);
  for(const flag of ['estimatedTime','estimatedElevation'] as const){
    for(const old of Array.from(e.getElementsByTagNameNS('urn:trailforge:gpx:1',flag)))old.remove();
    if(p[flag]){let ext=Array.from(e.children).find(n=>n.localName==='extensions');if(!ext){ext=doc.createElementNS(GPX_NS,'extensions');e.appendChild(ext);}
      const estimate=doc.createElementNS('urn:trailforge:gpx:1','trailforge:'+flag);estimate.textContent='true';ext.appendChild(estimate);}
  }
  parent.appendChild(e);
}
export function exportGPX(project:Project,trackIds?:string[],onlyPoints?:GPSPoint[]):string {
  const doc=document.implementation.createDocument(GPX_NS,'gpx',null),root=doc.documentElement;
  root.setAttribute('version','1.1');root.setAttribute('creator','Trailforge GPX Studio');

  for(const [k,v]of Object.entries(project.namespaceAttrs||{})){if(k!=='xmlns')root.setAttributeNS('http://www.w3.org/2000/xmlns/',k,v);}
  attachXml(doc,root,project.metadata);
  for(const w of project.waypoints)writePoint(doc,root,w,'wpt');
  const tracks=(trackIds?project.tracks.filter(t=>trackIds.includes(t.id)):[...project.tracks]).sort((a,b)=>Number(a.kind==='track')-Number(b.kind==='track'));
  for(const track of tracks){
    const node=doc.createElementNS(GPX_NS,track.kind==='route'?'rte':'trk');
    put(node,'name',track.name,doc);put(node,'desc',track.desc,doc);
    for(const raw of track.extraXml||[])attachXml(doc,node,raw);
    const order=['name','cmt','desc','src','link','number','type'];
    Array.from(node.children).sort((a,b)=>order.indexOf(a.localName)-order.indexOf(b.localName)).forEach(n=>node.appendChild(n));
    if(track.kind==='track')attachXml(doc,node,track.extensions);
    const segments=onlyPoints?[onlyPoints]:track.segments;
    for(const [segmentIndex,points] of segments.entries()){
      if(!points.length)continue;
      const parent=track.kind==='track'?doc.createElementNS(GPX_NS,'trkseg'):node;
      for(const p of points)writePoint(doc,parent,p,track.kind==='route'?'rtept':'trkpt');
      if(track.kind==='track'){if(!onlyPoints)attachXml(doc,parent,track.segmentExtensions?.[segmentIndex]);node.appendChild(parent);}
    }
    if(track.kind==='route')attachXml(doc,node,track.extensions);
    root.appendChild(node);
  }
  const result='<?xml version="1.0" encoding="UTF-8"?>\n'+new XMLSerializer().serializeToString(doc);
  const verify=new DOMParser().parseFromString(result,'application/xml');
  if(verify.querySelector('parsererror'))throw Error(tr("Die erzeugte GPX-Datei konnte nicht validiert werden."));
  return result;
}
export function download(text:string,filename:string,type='application/gpx+xml'){
  const url=URL.createObjectURL(new Blob([text],{type}));
  const a=document.createElement('a');a.href=url;a.download=filename;a.style.display='none';document.body.appendChild(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),15000);
}
export const safeName=(s:string)=>s.replace(/[^a-zA-Z0-9äöüÄÖÜß _.-]/g,'_').trim()||'track';

import {tr} from './i18n';
import {useEffect,useRef} from 'react';
import L from 'leaflet';
import {createMapLayer} from './mapLayers';
import 'leaflet/dist/leaflet.css';
import {GPSPoint,Project,ToolMode,MapStyle,AppSettings,flat,GPXTrack} from './types';
import {analyze,simplifyIndices} from './geo';
import {PointIndex} from './spatial';
import {TrackOverlay} from './TrackOverlay';
type Props={
  project:Project; selectedTrackId:string|null; selectedPointId:string|null; selectedIds:string[];rangeIds:string[];
  hoveredPointId:string|null; mode:ToolMode; mapStyle:MapStyle; settings:AppSettings;
  fitVersion:number; focusVersion:number;
  onSelect:(trackId:string,pointId:string,shift:boolean)=>void;
  onMove:(trackId:string,pointId:string,lat:number,lon:number)=>void;
  onInsert:(trackId:string,segment:number,index:number,lat:number,lon:number)=>void;
  onCut:(trackId:string,pointId:string)=>void;
  onAddWaypoint:(lat:number,lon:number)=>void;
  onWaypointMove:(id:string,lat:number,lon:number)=>void;
  onWaypointSelect:(id:string)=>void;onCoords:(lat:number,lon:number)=>void;onMapFallback:()=>void;
};
const showEurope = (map: L.Map) =>
  map.fitBounds([[34, -25], [72, 60]], {padding: [8, 8], animate: false});
const round=(n:number)=>Number(n.toFixed(6));
function closestEdge(map:L.Map,p:L.LatLng,segments:GPSPoint[][]){
  const target=map.latLngToLayerPoint(p);let best=Infinity,out={segment:0,index:1};
  for(let s=0;s<segments.length;s++)for(let i=1;i<segments[s].length;i++){
    const a=map.latLngToLayerPoint([segments[s][i-1].lat,segments[s][i-1].lon]),b=map.latLngToLayerPoint([segments[s][i].lat,segments[s][i].lon]);
    const dx=b.x-a.x,dy=b.y-a.y,len=dx*dx+dy*dy,u=len?Math.max(0,Math.min(1,((target.x-a.x)*dx+(target.y-a.y)*dy)/len)):0;
    const d=Math.hypot(target.x-a.x-u*dx,target.y-a.y-u*dy);if(d<best){best=d;out={segment:s,index:i};}
  }return out;
}
const loc=(p:GPSPoint):L.LatLngTuple=>[p.lat,p.lon];
export function MapCanvas(p:Props){
  const ref=useRef<HTMLDivElement>(null),mapRef=useRef<L.Map|null>(null),pRef=useRef(p);pRef.current=p;
  const layers=useRef<{tracks:L.LayerGroup;selection:L.LayerGroup;hover:L.LayerGroup;waypoints:L.LayerGroup;renderer:L.Canvas}|null>(null);
  const overlay=useRef<TrackOverlay|null>(null);
  const indexCache=useRef(new WeakMap<GPXTrack,PointIndex>());
  useEffect(()=>{
    if(!ref.current)return;
    const map=L.map(ref.current,{zoomControl:false,preferCanvas:true,worldCopyJump:true,scrollWheelZoom:true,zoomSnap:0.25});
    showEurope(map);mapRef.current=map;
    layers.current={tracks:L.layerGroup().addTo(map),selection:L.layerGroup().addTo(map),hover:L.layerGroup().addTo(map),waypoints:L.layerGroup().addTo(map),renderer:L.canvas({padding:.3}).addTo(map)};
    overlay.current=new TrackOverlay().addTo(map);
    L.control.scale({position:'bottomleft',imperial:false}).addTo(map);
    let last=0;map.on('mousemove',e=>{if(performance.now()-last<100)return;last=performance.now();pRef.current.onCoords(e.latlng.lat,e.latlng.lng);});
    map.on('click',e=>{
      const current=pRef.current;if(current.mode==='waypoint'){current.onAddWaypoint(round(e.latlng.lat),round(e.latlng.lng));return;}
      let best:{track:GPXTrack;point:GPSPoint}|undefined,nearest=Infinity;
      const at=map.latLngToContainerPoint(e.latlng);
      for(const track of current.project.tracks){if(!track.visible)continue;let index=indexCache.current.get(track);if(!index){index=new PointIndex(flat(track));indexCache.current.set(track,index);}
        const point=index.nearest({lat:e.latlng.lat,lon:e.latlng.lng});if(!point)continue;const d=map.latLngToContainerPoint(loc(point)).distanceTo(at);if(d<nearest){nearest=d;best={track,point};}}
      if(!best||nearest>Math.max(10,current.settings.pointSize+4))return;
      if(current.mode==='cut')current.onCut(best.track.id,best.point.id);
      else if(current.mode==='add'){const edge=closestEdge(map,e.latlng,best.track.segments);current.onInsert(best.track.id,edge.segment,edge.index,round(e.latlng.lat),round(e.latlng.lng));}
      else current.onSelect(best.track.id,best.point.id,(e.originalEvent as MouseEvent).shiftKey);
    });
    const ro=new ResizeObserver(()=>map.invalidateSize());ro.observe(ref.current);
    return ()=>{ro.disconnect();map.remove();mapRef.current=null;layers.current=null;overlay.current=null;};
  },[]);
  useEffect(()=>{
    const map=mapRef.current;
    if (!map) return;
    const english = p.settings.language === 'en';
    const control = L.control.zoom({position:'bottomright', zoomInTitle:english?'Zoom in':'Vergrößern', zoomOutTitle:english?'Zoom out':'Verkleinern'}).addTo(map);
    return ()=>{control.remove()};
  },[p.settings.language]);
  useEffect(()=>{
    const map=mapRef.current;
    if(!map)return;
    const tile=createMapLayer(p.mapStyle).addTo(map);
    let reported=false;
    const failed=()=>{
      if (!reported) pRef.current.onMapFallback();
      reported=true;
    };
    const recovered=()=>{reported=false;};
    const retry=()=>tile.redraw();
    tile.on('tileerror',failed).on('tileload',recovered);
    window.addEventListener('online',retry);
    return ()=>{
      window.removeEventListener('online',retry);
      tile.off('tileerror',failed).off('tileload',recovered);
      tile.remove();
    };
  },[p.mapStyle]);
  useEffect(()=>{
    const map=mapRef.current,g=layers.current;if(!map||!g)return;g.tracks.clearLayers();
    for(const track of p.project.tracks){
      if(!track.visible)continue;
      const samples=p.settings.colorBy==='track'?[]:analyze(track,p.settings).samples;
      const values=new Map(samples.map(s=>[s.point.id,p.settings.colorBy==='speed'?s.speed:s.ele]));
      let low=Infinity,high=-Infinity;for(const v of values.values())if(v!==undefined){low=Math.min(low,v);high=Math.max(high,v);}
      const color=(point:GPSPoint)=>{const value=values.get(point.id);return value===undefined?track.color:`hsl(${220-200*(high===low?.5:(value-low)/(high-low))} 78% 48%)`;};
      const click=(e:L.LeafletMouseEvent)=>{
        const current=pRef.current;if(current.mode==='waypoint'){current.onAddWaypoint(round(e.latlng.lat),round(e.latlng.lng));return;}
        if(current.mode==='add'){const edge=closestEdge(map,e.latlng,track.segments);current.onInsert(track.id,edge.segment,edge.index,round(e.latlng.lat),round(e.latlng.lng));return;}
        let index=indexCache.current.get(track);if(!index){index=new PointIndex(flat(track));indexCache.current.set(track,index);}
        const point=index.nearest({lat:e.latlng.lat,lon:e.latlng.lng});if(!point)return;
        if(current.mode==='cut')current.onCut(track.id,point.id);else current.onSelect(track.id,point.id,(e.originalEvent as MouseEvent).shiftKey);
      };
      for(const segment of track.segments){
        if(!segment.length)continue;const indices=segment.map((_,i)=>i),coords=indices.map(i=>loc(segment[i]));
        const style={color:track.color,weight:track.width??p.settings.width,opacity:track.opacity??.92,renderer:g.renderer,interactive:false,smoothFactor:0};
        if(p.settings.colorBy==='track')L.polyline(coords,style).addTo(g.tracks);
        else{const size=Math.max(1,Math.ceil((indices.length-1)/300));for(let i=0;i<indices.length-1;i+=size)L.polyline(coords.slice(i,i+size+1),{...style,color:color(segment[indices[i]])}).addTo(g.tracks);}
        L.polyline(coords,{...style,weight:Math.max(15,style.weight+10),opacity:0,interactive:true,bubblingMouseEvents:false}).addTo(g.tracks).on('click',click);
        for(const [at,fill] of [[0,'#16a34a'],[segment.length-1,'#f06446']] as [number,string][])L.circleMarker(loc(segment[at]),{radius:5,color:'#fff',weight:2,fillColor:fill,fillOpacity:1,interactive:false,renderer:g.renderer}).addTo(g.tracks);

      }
      const all=flat(track);
      if(p.settings.directions&&all.length){
        for(const [q,label,css] of [[all[0],'Start','start'],[all.at(-1)!,tr("Ziel"),'finish']] as const)
          L.marker(loc(q),{interactive:false,keyboard:false,icon:L.divIcon({className:'route-endpoint '+css,html:'<span>'+label+'</span>',iconSize:[44,20],iconAnchor:css==='start'?[44,25]:[0,-5]})}).addTo(g.tracks);
      }
    }
  },[p.project.tracks,p.settings.width,p.settings.colorBy,p.settings.directions,p.settings.language]);
  useEffect(()=>{overlay.current?.setTracks(p.project.tracks);},[p.project.tracks]);
  useEffect(()=>{overlay.current?.setAppearance(p.selectedTrackId,p.selectedIds,p.settings.pointSize,p.settings.directions);},[p.selectedTrackId,p.selectedIds,p.settings.pointSize,p.settings.directions,p.settings.language]);
  useEffect(()=>{
    const g=layers.current,map=mapRef.current;if(!g||!map)return;g.selection.clearLayers();
    const track=p.project.tracks.find(t=>t.id===p.selectedTrackId);if(!track?.visible)return;
    const selected=new Set(p.selectedIds),range=new Set(p.rangeIds),all=flat(track);
    for(const seg of track.segments){const section=seg.filter(point=>range.has(point.id));if(section.length>1)L.polyline(section.map(loc),{color:'#0d9488',weight:(track.width??p.settings.width)+4,opacity:.85,interactive:false,renderer:g.renderer}).addTo(g.selection);}
    const point=all.find(pt=>pt.id===p.selectedPointId);if(!point)return;
    const marker=L.marker(loc(point),{draggable:true,autoPan:true,icon:L.divIcon({className:'',html:'<div class="edit-pin"><div></div></div>',iconSize:[26,26],iconAnchor:[13,13]})}).addTo(g.selection);
    const segment=track.segments.find(s=>s.some(q=>q.id===point.id))!;
    const temporary=L.polyline(segment.map(loc),{color:track.color,weight:track.width??p.settings.width,opacity:1,interactive:false,renderer:g.renderer});
    marker.on('dragstart',()=>temporary.addTo(g.selection));
    marker.on('drag',()=>{const ll=marker.getLatLng();temporary.setLatLngs(segment.map(q=>q.id===point.id?[ll.lat,ll.lng]:loc(q)));});
    marker.on('dragend',()=>{temporary.remove();const ll=marker.getLatLng();pRef.current.onMove(track.id,point.id,ll.lat,ll.lng);});
  },[p.project.tracks,p.selectedTrackId,p.selectedPointId,p.selectedIds,p.rangeIds,p.settings.pointSize,p.settings.width]);
  useEffect(()=>{const g=layers.current;if(!g)return;g.hover.clearLayers();if(!p.hoveredPointId)return;
    for(const t of p.project.tracks){const point=flat(t).find(x=>x.id===p.hoveredPointId);if(point){L.circleMarker(loc(point),{radius:7,color:'#fff',weight:3,fillColor:'#f59e0b',fillOpacity:1,interactive:false,renderer:g.renderer}).addTo(g.hover);break;}}
  },[p.hoveredPointId,p.project.tracks]);
  useEffect(()=>{const g=layers.current;if(!g)return;g.waypoints.clearLayers();
    for(const w of p.project.waypoints){const symbols:Record<string,string>={Flag:'⚑',Summit:'▲',Water:'≈',Camp:'⌂',Parking:'P',Food:'●',Bike:'◉',Waypoint:'◆'};
      const marker=L.marker(loc(w),{draggable:true,icon:L.divIcon({className:'',html:`<div class="waypoint-marker">${symbols[w.sym||'Flag']||'◆'}</div>`,iconSize:[26,30],iconAnchor:[13,29]})}).addTo(g.waypoints);
      const label=document.createElement('span');label.textContent=w.name||tr("Wegpunkt");marker.bindTooltip(label);
      marker.on('click',()=>pRef.current.onWaypointSelect(w.id));marker.on('dragend',()=>{const ll=marker.getLatLng();pRef.current.onWaypointMove(w.id,round(ll.lat),round(ll.lng));});}
  },[p.project.waypoints,p.settings.language]);
  useEffect(()=>{const map=mapRef.current;if(!map||!p.fitVersion)return;const points=[...p.project.tracks.flatMap(flat),...p.project.waypoints];if(points.length)map.fitBounds(L.latLngBounds(points.map(loc)),{padding:[45,45],maxZoom:17});else showEurope(map);},[p.fitVersion]);
  useEffect(()=>{const map=mapRef.current;if(!map||!p.focusVersion)return;const track=p.project.tracks.find(t=>t.id===p.selectedTrackId),point=track&&flat(track).find(q=>q.id===p.selectedPointId);
    if(point)map.flyTo(loc(point),Math.max(map.getZoom(),15),{duration:.4});else if(track&&flat(track).length)map.fitBounds(L.latLngBounds(flat(track).map(loc)),{padding:[40,40],maxZoom:17});
  },[p.focusVersion]);
  return <div ref={ref} className="map-element" aria-label={tr("Interaktive Karte")}/>;
}

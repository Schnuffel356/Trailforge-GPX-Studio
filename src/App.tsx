import {ChangeEvent,ReactNode,useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {Activity,ArrowDownToLine,ArrowLeftRight,ArrowUpRight,Check,ChevronDown,ChevronLeft,ChevronRight,
  CircleHelp,Clock3,CloudOff,Copy,Download,Ellipsis,Eye,EyeOff,FileDown,FilePlus,FileUp,FolderOpen,
  Gauge,GitMerge,GripVertical,Layers3,Map as MapIcon,MapPin,Maximize,Menu,Minus,Mountain,
  MousePointer2,Move,PanelBottomClose,PanelBottomOpen,PenLine,Plus,Redo2,RotateCcw,Save,
  Scissors,Settings2,SlidersHorizontal,Split,Trash2,Undo2,Waypoints,X,XCircle} from 'lucide-react';
import {useOptimizationPreview} from './useOptimizationPreview';
import {History} from './history';
import {validatePoint,validateProject} from './validation';
import {MapCanvas} from './MapCanvas';
import {ChartPanel} from './ChartPanel';
import {analyze,distance,formatDuration,outlierIndices,removeDuplicates,simplifyIndices} from './geo';
import {deletePoints,editPoint,interpolateTimes,mergeTracks,reverseTrack,splitTrack,sectionTrack,insertPoint as insertGPSPoint} from './edit';
import {download,exportGPX,parseGPX,safeName} from './gpx';
import {clearProjects,deleteProject,getProjects,getSettings,loadProject,saveProject,saveSettings} from './storage';
import {AppSettings,COLORS,DEFAULT_SETTINGS,GPSPoint,GPXTrack,MapStyle,ProfileType,Project,ToolMode,deepCopy,emptyProject,flat,pointLocation,uid} from './types';

type Modal='settings'|'projects'|'cleanup'|'help'|'export'|'compare'|'optimize'|null;
const fmt=(n:number,d=1)=>n.toLocaleString('de-DE',{minimumFractionDigits:d,maximumFractionDigits:d});
function IconButton({title,onClick,children,disabled,active=false}:{
  title:string;onClick:()=>void;children:ReactNode;disabled?:boolean;active?:boolean;
}){return <button title={title} aria-label={title} disabled={disabled} onClick={onClick} className={'icon-btn '+(active?'active':'')}>{children}</button>;}
const hasAnyTime=(t:GPXTrack)=>flat(t).some(p=>!!p.time);
const allDatesOrdered=(ts:GPXTrack[])=>{
  const dates=ts.flatMap(t=>flat(t).map(p=>p.time?Date.parse(p.time):NaN)).filter(Number.isFinite);
  return dates.every((d,i)=>i===0||d>=dates[i-1]);
};
export default function App(){
  const [project,setProject]=useState<Project>(()=>emptyProject());
  const [settings,setSettings]=useState<AppSettings>(getSettings);
  const [activeId,setActiveId]=useState<string|null>(null);
  const [selectedId,setSelectedId]=useState<string|null>(null);
  const [selectedIds,setSelectedIds]=useState<string[]>([]);
  const [waypointId,setWaypointId]=useState<string|null>(null);
  const [checkedIds,setCheckedIds]=useState<string[]>([]);
  const tracksById=useMemo(()=>new Map(project.tracks.map(t=>[t.id,t])),[project.tracks]);
  const selectedTracks=useMemo(()=>checkedIds.flatMap(id=>tracksById.get(id) ?? []),[checkedIds,tracksById]);
  const selectedTrackIds=useMemo(()=>selectedTracks.map(t=>t.id),[selectedTracks]);
  useEffect(()=>setCheckedIds([]),[project.id]);
  useEffect(()=>setCheckedIds(ids=>ids.every(id=>tracksById.has(id)) ? ids : ids.filter(id=>tracksById.has(id))),[tracksById]);
  const [mode,setMode]=useState<ToolMode>('select'),[modal,setModal]=useState<Modal>(null);
  const [profile,setProfile]=useState<ProfileType>('elevation'),[bottomOpen,setBottomOpen]=useState(true);
  const [leftOpen,setLeftOpen]=useState(true),[rightOpen,setRightOpen]=useState(true);
  const [leftWidth,setLeftWidth]=useState(275),[rightWidth,setRightWidth]=useState(305),[chartHeight,setChartHeight]=useState(252);
  const [range,setRange]=useState<[number,number]|null>(null);
  const [hoveredId,setHoveredId]=useState<string|null>(null);
  const [fitVersion,setFitVersion]=useState(0),[focusVersion,setFocusVersion]=useState(0);
  const [coords,setCoords]=useState<[number,number]|null>(null);
  const [toast,setToast]=useState(''),[savedProjects,setSavedProjects]=useState<Project[]>([]);
  const [renameId,setRenameId]=useState<string|null>(null),[isDragging,setIsDragging]=useState(false);
  const [timeOffset,setTimeOffset]=useState(0),[trackDate,setTrackDate]=useState(''),[outlierIds,setOutlierIds]=useState<string[]>([]);
  const [prepared,setPrepared]=useState<{xml:string;name:string}|null>(null);
  const preparedUrl=useMemo(()=>prepared?URL.createObjectURL(new Blob([prepared.xml],{type:'application/gpx+xml'})):null,[prepared]);
  useEffect(()=>()=>{if(preparedUrl)URL.revokeObjectURL(preparedUrl);},[preparedUrl]);
  const [mobilePane,setMobilePane]=useState<'map'|'tracks'|'info'>('map');
  const timeline=useRef(new History<Project>()),fileInput=useRef<HTMLInputElement>(null),backupInput=useRef<HTMLInputElement>(null);
  const layoutRef=useRef<HTMLDivElement>(null),toastTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
  const [version,setVersion]=useState(0),[ready,setReady]=useState(false);
  const notify=useCallback((message:string)=>{setToast(message);if(toastTimer.current)clearTimeout(toastTimer.current);toastTimer.current=setTimeout(()=>setToast(''),3700);},[]);
  const projectRef=useRef(project);projectRef.current=project;
  const active=project.tracks.find(t=>t.id===activeId);
  const {elevationFilter,movingThreshold,gradeWindow}=settings;
  const summaries=useMemo(()=>new Map(project.tracks.map(t=>[t.id,analyze(t,{elevationFilter,movingThreshold,gradeWindow})])),[project.tracks,elevationFilter,movingThreshold,gradeWindow]);
  const analysis=active?summaries.get(active.id):null;
  const point=useMemo(()=>active?flat(active).find(p=>p.id===selectedId):undefined,[active,selectedId]);
  const waypoint=project.waypoints.find(w=>w.id===waypointId);
  const rangePoints=useMemo(()=>range&&analysis?analysis.samples.slice(range[0],range[1]+1).map(s=>s.point):[],[range,analysis]);
  const rangeValid=rangePoints.length>=2;
  const [systemDark,setSystemDark]=useState(()=>matchMedia('(prefers-color-scheme: dark)').matches);
  useEffect(()=>{const media=matchMedia('(prefers-color-scheme: dark)'),change=()=>setSystemDark(media.matches);media.addEventListener('change',change);return()=>media.removeEventListener('change',change);},[]);
  const dark=settings.theme==='dark'||(settings.theme==='system'&&systemDark);
  const commit=useCallback((next:Project)=>{
    if(projectRef.current===next)return;
    const count=projectRef.current.tracks.reduce((n,t)=>n+t.segments.reduce((n,s)=>n+s.length,0),0);timeline.current.setLimit(Math.max(2,Math.min(40,Math.floor(300000/Math.max(1,count)))));
    timeline.current.push(projectRef.current);projectRef.current={...next,updatedAt:Date.now()};
    setProject(projectRef.current);setVersion(v=>v+1);
  },[]);
  const undo=useCallback(()=>{const prev=timeline.current.undo(projectRef.current);if(prev){projectRef.current=prev;setProject(prev);setActiveId(id=>prev.tracks.some(t=>t.id===id)?id:prev.tracks[0]?.id??null);setVersion(v=>v+1);setRange(null);setSelectedId(null);setSelectedIds([]);}},[]);
  const redo=useCallback(()=>{const next=timeline.current.redo(projectRef.current);if(next){projectRef.current=next;setProject(next);setActiveId(id=>next.tracks.some(t=>t.id===id)?id:next.tracks[0]?.id??null);setVersion(v=>v+1);setRange(null);setSelectedId(null);setSelectedIds([]);}},[]);
  useEffect(()=>{getProjects().then(items=>{setSavedProjects(items);if(items[0]){projectRef.current=items[0];setProject(items[0]);setActiveId(items[0].tracks[0]?.id||null);
    if(items[0].tracks.length)setFitVersion(v=>v+1);}}).catch(()=>notify('Lokale Projektdaten konnten nicht geladen werden.')).finally(()=>setReady(true));},[notify]);
  useEffect(()=>{try{saveSettings(settings);}catch{notify('Einstellungen konnten nicht gespeichert werden.');}},[settings,notify]);
  useEffect(()=>{if(!ready||!settings.autosave)return;const timer=setTimeout(()=>saveProject(project).catch(()=>notify('Automatisches Speichern fehlgeschlagen.')),900);return()=>clearTimeout(timer);},[project,settings.autosave,ready,notify]);
  const updateSettings=(patch:Partial<AppSettings>)=>setSettings(cur=>({...cur,...patch}));
  const importFiles=useCallback(async(files:File[])=>{
    if(!files.length)return;
    // Validate the XML contents rather than platform-specific file extensions or MIME types.
    const results=await Promise.allSettled(files.map(async(f,i)=>parseGPX(await f.text(),f.name,project.tracks.length+i)));
    const success=results.filter((r):r is PromiseFulfilledResult<ReturnType<typeof parseGPX>>=>r.status==='fulfilled');
    const failed=results.filter((r):r is PromiseRejectedResult=>r.status==='rejected');
    if(success.length){
      const next=deepCopy(project);
      for(const r of success){next.tracks.push(...r.value.tracks.map((t,i)=>({...t,color:project.tracks.length===0&&i===0?settings.defaultColor:t.color})));next.waypoints.push(...r.value.waypoints);
        next.metadata??=r.value.metadata;next.namespaceAttrs={...next.namespaceAttrs,...r.value.namespaceAttrs};}
      commit(next);setActiveId(success[0].value.tracks[0]?.id||activeId);setSelectedId(null);setSelectedIds([]);
      setFitVersion(v=>v+1);setMobilePane('map');
    }
    notify(success.length+' Datei(en) importiert'+(failed.length?' · '+failed.length+' Fehler: '+String(failed[0].reason.message||failed[0].reason):''));
  },[project,activeId,commit,notify,settings.defaultColor]);
  const changeFile=(e:ChangeEvent<HTMLInputElement>)=>{void importFiles(Array.from(e.target.files||[]));e.target.value='';};
  const setTrack=(id:string,patch:Partial<GPXTrack>)=>{const next=deepCopy(project),track=next.tracks.find(t=>t.id===id);
    if(track){Object.assign(track,patch);commit(next);}};
  const chooseTrack=(id:string)=>{setActiveId(id);setSelectedId(null);setSelectedIds([]);setWaypointId(null);setRange(null);};
  const inspectorScroll=useRef<HTMLDivElement>(null);
  const showTrackProperties=()=>{
    if(!active)return;
    chooseTrack(active.id);
    setMode('select');
    setRightOpen(true);
    setMobilePane('info');
    requestAnimationFrame(()=>{if(inspectorScroll.current)inspectorScroll.current.scrollTop=0;});
  };
  const selectPoint=(trackId:string,id:string,shift=false)=>{
    if(trackId!==activeId)chooseTrack(trackId);
    setSelectedId(id);setWaypointId(null);
    if(shift&&trackId===activeId&&selectedId&&analysis){
      const a=analysis.samples.findIndex(s=>s.point.id===selectedId),b=analysis.samples.findIndex(s=>s.point.id===id);
      if(a>=0&&b>=0){setRange([Math.min(a,b),Math.max(a,b)]);setSelectedIds(analysis.samples.slice(Math.min(a,b),Math.max(a,b)+1).map(s=>s.point.id));}
    }else{setRange(null);setSelectedIds([id]);}
  };
  const movePoint=(trackId:string,id:string,lat:number,lon:number)=>{try{commit(editPoint(project,trackId,id,{lat,lon}));}catch(e){notify(String(e));}};
  const insertPoint=(trackId:string,segment:number,index:number,lat:number,lon:number)=>{
    const point:GPSPoint={id:uid(),lat,lon};
    const next=insertGPSPoint(project,trackId,segment,index,point);commit(next);selectPoint(trackId,point.id);notify('GPS-Punkt eingefügt · ohne geschätzte Höhe/Zeit');
  };
  const cutTrack=(trackId:string,id:string)=>{
    const next=splitTrack(project,trackId,id);if(next===project){notify('Zum Teilen müssen auf beiden Seiten mindestens zwei Punkte liegen.');return;}
    commit(next);setActiveId(next.tracks.find(t=>t.id===trackId)?.id||null);
    setSelectedId(null);setSelectedIds([]);setRange(null);setMode('select');notify('Track in zwei unabhängige Tracks geteilt.');
  };
  const deleteSelected=()=>{
    if(waypointId){const next=deepCopy(project);next.waypoints=next.waypoints.filter(w=>w.id!==waypointId);commit(next);setWaypointId(null);return;}
    if(!activeId||!selectedIds.length)return;
    commit(deletePoints(project,activeId,selectedIds));setSelectedId(null);setSelectedIds([]);setRange(null);
  };
  const removeTracks=(ids:string[],message:string)=>{
    if(!ids.length || !confirm(message))return;
    const removed=new Set(ids);
    const tracks=project.tracks.filter(track=>!removed.has(track.id));
    commit({...project,tracks});
    setCheckedIds(current=>current.filter(id=>!removed.has(id)));
    if(activeId && removed.has(activeId)){
      setActiveId(tracks[0]?.id ?? null);setSelectedId(null);setSelectedIds([]);setRange(null);setOutlierIds([]);
    }
  };
  const duplicateTrack=(id:string)=>{
    const next=deepCopy(project),t=next.tracks.find(t=>t.id===id);if(!t)return;
    const copy=deepCopy(t);copy.id=uid();copy.name+=' (Kopie)';
    copy.segments=copy.segments.map(s=>s.map(p=>({...p,id:uid()})));
    next.tracks.push(copy);commit(next);chooseTrack(copy.id);
  };
  const reverse=(id:string)=>{
    const t=project.tracks.find(t=>t.id===id);if(!t)return;
    if(hasAnyTime(t)&&!confirm('Die Punktreihenfolge wird umgekehrt. Vorhandene Zeitstempel bleiben unverändert und können danach zeitlich rückwärts verlaufen. Fortfahren?'))return;
    commit(reverseTrack(project,id));notify('Track umgekehrt'+(hasAnyTime(t)?' · Zeitstempel bitte prüfen':''));
  };
  const merge=()=>{
    if(selectedTrackIds.length<2){notify('Wähle mindestens zwei Tracks zum Verbinden aus.');return;}
    const tracks=selectedTracks;
    if(!allDatesOrdered(tracks)&&!confirm('Die Zeitstempel der ausgewählten Tracks sind nicht chronologisch. Unverändert zusammenführen?'))return;
    const next=mergeTracks(project,selectedTrackIds);commit(next);chooseTrack(next.tracks.at(-1)!.id);setCheckedIds([]);notify('Tracks verbunden. Originalsegmente bleiben erhalten.');
  };
  const addWaypoint=(lat:number,lon:number)=>{
    const next=deepCopy(project),p={id:uid(),lat,lon,name:'Neuer Wegpunkt',sym:'Flag'};
    next.waypoints.push(p);commit(next);setWaypointId(p.id);setSelectedId(null);setMode('select');notify('Wegpunkt hinzugefügt.');
  };
  const editWaypoint=(id:string,patch:Partial<GPSPoint>)=>{
    const next=deepCopy(project),w=next.waypoints.find(w=>w.id===id);if(w){try{const updated={...w,...patch};validatePoint(updated);Object.assign(w,updated);commit(next);}catch(e){notify(String(e));}}
  };
  const exportFile=(scope:'all'|'selected'|'range')=>{
    try{
      if(scope==='selected'&&!active){notify('Bitte einen Track auswählen.');return;}
      if(scope==='range'&&(!active||!rangeValid)){notify('Bitte zuerst einen Abschnitt im Diagramm auswählen.');return;}
      let source=project,ids=scope==='selected'?[active!.id]:undefined,pts:GPSPoint[]|undefined;
      if(scope==='range'){source={...project,tracks:[sectionTrack(active!,rangePoints.map(p=>p.id))]};ids=[active!.id];}
      const name=scope==='all'?safeName(project.name):safeName(active!.name)+(scope==='range'?'-abschnitt':'');
      setPrepared({xml:exportGPX(source,ids,pts),name:name+'.gpx'});
      setModal('export');notify('GPX-Datei geprüft und zum Download bereit.');
    }catch(e){notify('GPX-Export fehlgeschlagen: '+String(e));}
  };
  const newProject=()=>{
    if(project.tracks.length&&!confirm('Ein neues Projekt öffnen? Ungespeicherte Änderungen werden verworfen (Undo betrifft nur dieses Projekt).'))return;
    const p=emptyProject();timeline.current.clear();projectRef.current=p;setProject(p);setActiveId(null);setSelectedId(null);
    setSelectedIds([]);setRange(null);setWaypointId(null);setModal(null);setVersion(v=>v+1);
  };
  const saveNow=async()=>{try{await saveProject(project);setSavedProjects(await getProjects());notify('Projekt lokal gespeichert.');}catch{notify('Projekt konnte nicht gespeichert werden.');}};
  const refreshProjects=async()=>setSavedProjects(await getProjects());
  const openProject=async(id:string)=>{const p=await loadProject(id);if(!p)return;projectRef.current=p;setProject(p);setActiveId(p.tracks[0]?.id||null);
    setSelectedId(null);setSelectedIds([]);timeline.current.clear();setModal(null);setRange(null);setFitVersion(v=>v+1);};
  const backup=()=>download(JSON.stringify({format:'trailforge-project',version:1,project},null,2),safeName(project.name)+'.trailforge.json','application/json');
  const importBackup=async(e:ChangeEvent<HTMLInputElement>)=>{
    try{const f=e.target.files?.[0];if(!f)return;const payload=JSON.parse(await f.text());
      if(payload.format!=='trailforge-project'||payload.version!==1)throw Error('Dateiformat nicht erkannt.');validateProject(payload.project);
      const loaded={...payload.project,id:uid(),updatedAt:Date.now()} as Project;commit(loaded);setActiveId(loaded.tracks[0]?.id||null);
      setModal(null);setFitVersion(v=>v+1);notify('Projektdatei importiert.');}catch(e){notify('Import fehlgeschlagen: '+String(e));}
    e.target.value='';
  };
  const calcOutliers=()=>{if(!active)return;const ids=active.segments.flatMap(s=>outlierIndices(s,settings.outlierSpeed).map(i=>s[i].id));
    setOutlierIds(ids);setSelectedIds(ids);setRange(null);setModal('cleanup');notify(ids.length+' potenzielle Ausreißer erkannt.');};
  const applyCleanup=(kind:'outlier'|'reduce'|'duplicate'|'interpolate'|'offset'|'date')=>{
    if(!active)return;const next=deepCopy(project),t=next.tracks.find(t=>t.id===active.id)!;
    if(kind==='outlier'){const set=new Set(selectedIds);Object.assign(t,sectionTrack(t,flat(t).filter(p=>!set.has(p.id)).map(p=>p.id)));setOutlierIds([]);setSelectedIds([]);}
    if(kind==='reduce')t.segments=t.segments.map(s=>{const ids=new Set(simplifyIndices(s,settings.tolerance));return s.filter((_,i)=>ids.has(i));});
    if(kind==='duplicate')t.segments=t.segments.map(s=>removeDuplicates(s,settings.duplicateTolerance));
    if(kind==='interpolate')t.segments=t.segments.map(interpolateTimes);
    if(kind==='offset')t.segments=t.segments.map(s=>s.map(p=>({...p,time:p.time&&Number.isFinite(Date.parse(p.time))?new Date(Date.parse(p.time)+timeOffset*3600000).toISOString():p.time})));
    if(kind==='date'){
      const first=flat(t).find(p=>p.time&&Number.isFinite(Date.parse(p.time)));
      if(!first?.time||!trackDate){notify('Startdatum und vorhandene Zeitstempel erforderlich.');return;}
      const old=Date.parse(first.time),day=new Date(old).toISOString().slice(0,10),offset=Date.parse(trackDate+'T00:00:00Z')-Date.parse(day+'T00:00:00Z');
      t.segments=t.segments.map(seg=>seg.map(p=>({...p,time:p.time?new Date(Date.parse(p.time)+offset).toISOString():undefined})));
    }
    setRange(null);setSelectedId(null);setSelectedIds([]);commit(next);notify('Bearbeitung angewendet · mit Rückgängig wiederherstellbar.');
  };
  const rangeAction=(kind:'delete'|'extract'|'keep')=>{
    if(!active||!rangeValid)return;
    const next=deepCopy(project),t=next.tracks.find(t=>t.id===active.id)!;
    const ids=new Set(rangePoints.map(p=>p.id));
    if(kind==='extract'){const newTrack={...deepCopy(sectionTrack(t,rangePoints.map(p=>p.id))),id:uid(),name:t.name+' · Ausschnitt'};newTrack.segments=newTrack.segments.map(s=>s.map(p=>({...p,id:uid()})));next.tracks.push(newTrack);
      commit(next);chooseTrack(newTrack.id);setFitVersion(v=>v+1);}
    else{const kept=t.segments.flat().filter(p=>kind==='keep'?ids.has(p.id):!ids.has(p.id)).map(p=>p.id);Object.assign(t,sectionTrack(t,kept));commit(next);}
    setRange(null);setSelectedId(null);setSelectedIds([]);notify('Abschnitt bearbeitet.');
  };
  const handleResize=(type:'left'|'right'|'bottom',e:React.PointerEvent<HTMLDivElement>)=>{
    e.preventDefault();const sx=e.clientX,sy=e.clientY,l=leftWidth,r=rightWidth,b=chartHeight;
    const move=(ev:PointerEvent)=>{if(type==='left')setLeftWidth(Math.max(220,Math.min(430,l+ev.clientX-sx)));
      if(type==='right')setRightWidth(Math.max(250,Math.min(440,r+sx-ev.clientX)));
      if(type==='bottom')setChartHeight(Math.max(170,Math.min(440,b+sy-ev.clientY)));};
    const up=()=>{window.removeEventListener('pointermove',move);window.removeEventListener('pointerup',up);};
    window.addEventListener('pointermove',move);window.addEventListener('pointerup',up);
  };
  useEffect(()=>{
    const key=(e:KeyboardEvent)=>{
      const target=e.target as HTMLElement;const input=['INPUT','TEXTAREA','SELECT'].includes(target?.tagName)||target?.isContentEditable;
      const mod=e.metaKey||e.ctrlKey,k=e.key.toLowerCase();
      if(mod&&k==='o'){e.preventDefault();fileInput.current?.click();return;}
      if(mod&&k==='s'){e.preventDefault();void saveNow();return;}
      if(mod&&k==='z'&&!input){e.preventDefault();e.shiftKey?redo():undo();return;}
      if(input)return;
      if((e.key==='Delete'||e.key==='Backspace')&&(selectedIds.length||waypointId)){e.preventDefault();deleteSelected();}
      if(e.key==='Escape'){setSelectedId(null);setSelectedIds([]);setWaypointId(null);setRange(null);setModal(null);}
      if(mod||e.altKey)return;
      if(k==='f')setFitVersion(v=>v+1);
      if(k==='v')setMode('select');if(k==='p')setMode('add');if(k==='c')setMode('cut');
    };window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key);
  });
  const meters=analysis?.stats.meters||0,stats=analysis?.stats;
  const distLabel=settings.distanceUnit==='mi'?fmt(meters/1609.344,2):fmt(meters/1000,2);
  const eleFactor=settings.elevationUnit==='ft'?3.28084:1;
  const reducedCount=useMemo(()=>modal==='cleanup'?active?.segments.reduce((sum,s)=>sum+simplifyIndices(s,settings.tolerance).length,0)||0:0,[modal,active,settings.tolerance]);
  const targets=useMemo(()=>{
    if(modal!=='optimize' && modal!=='cleanup')return [];
    if(selectedTracks.length)return selectedTracks;
    return modal==='cleanup' && active ? [active] : [];
  },[modal,selectedTracks,active]);
  const options=useMemo(()=>({minSpacing:settings.optimizationMin,maxSpacing:settings.optimizationMax,
    automatic:settings.optimizationMethod==='auto',originalOnly:['thin','exact'].includes(settings.optimizationMethod),
    preserveShape:settings.optimizationMethod==='exact',interpolateValues:settings.optimizationInterpolate}),
    [settings.optimizationMin,settings.optimizationMax,settings.optimizationMethod,settings.optimizationInterpolate]);
  const preview=useOptimizationPreview(targets,options);
  const optimization=preview?.totals;
  const applyOptimization=()=>{
    if(!preview || preview.error || !targets.length)return;
    const updates=new Map(preview.results.map(result=>[result.track.id,result.track]));
    commit({...project,tracks:project.tracks.map(track=>updates.get(track.id) ?? track)});
    setModal(null);setSelectedId(null);setSelectedIds([]);setRange(null);setOutlierIds([]);
    notify(targets.length===1?'Track optimiert.':targets.length+' Tracks optimiert.');
  };
  const rangeIds=useMemo(()=>range&&analysis?analysis.samples.slice(range[0],range[1]+1).map(s=>s.point.id):[],[range,analysis]);
  const pointSample=analysis?.samples.find(s=>s.point.id===point?.id);
  const optimizationPanel=(modal==='cleanup'||modal==='optimize') && (<div className="cleanup-block optimize-block"><div><b>{targets.length===1?'Track optimieren · '+targets[0].name:targets.length+' ausgewählte Tracks optimieren'}</b><small>Kurven fein auflösen, lange Geraden mit größeren Punktabständen darstellen.</small></div>
              <div className="optimize-controls">
                <RangeField label="Kleinster Punktabstand · Kurven" value={settings.optimizationMin} min={1} max={100} unit="m" onChange={v=>updateSettings({optimizationMin:v,optimizationMax:Math.max(v,settings.optimizationMax)})}/>
                <RangeField label="Größter Punktabstand · Geraden" value={settings.optimizationMax} min={10} max={2000} step={10} unit="m" onChange={v=>updateSettings({optimizationMax:v,optimizationMin:Math.min(v,settings.optimizationMin)})}/>
                <SelectField label="Methode" value={settings.optimizationMethod}
                  choices={ [['auto','Automatisch · ausdünnen und ergänzen'],['thin','Originalpunkte ausdünnen'],['exact','Verlauf exakt erhalten'],['resample','Punkte neu verteilen']] }
                  onChange={value=>updateSettings({optimizationMethod:value as AppSettings['optimizationMethod']})}/>
                {['resample','auto'].includes(settings.optimizationMethod)&&<label className="setting-toggle"><span>Neue Höhen und Zeiten interpolieren<small>Zwischen bekannten Messwerten erzeugte Werte werden als Schätzung markiert.</small></span><input type="checkbox" checked={settings.optimizationInterpolate} onChange={e=>updateSettings({optimizationInterpolate:e.target.checked})}/></label>}
              </div>
              {!preview&&<p role="status">Vorschau wird berechnet …</p>}
              {preview?.error&&<p role="alert">{preview.error}</p>}
              {optimization&&!preview?.error&&<>
                <div className="optimize-preview" aria-live="polite"><div><small>GPS-PUNKTE</small><b>{optimization.originalCount.toLocaleString('de-DE')} → {optimization.count.toLocaleString('de-DE')}</b></div><div><small>ABWEICHUNG AN ORIGINALPUNKTEN</small><b>{optimization.maxDeviation<.001?'0':fmt(optimization.maxDeviation,2)} m</b></div><div><small>TATSÄCHLICHE PUNKTABSTÄNDE</small><b>{optimization.minGap===undefined?'—':fmt(optimization.minGap,1)+' – '+fmt(optimization.maxGap!,1)+' m'}</b></div><div><small>HINZUGEFÜGTE PUNKTE</small><b>{optimization.added.toLocaleString('de-DE')}</b></div><div><small>ENTFERNTE ORIGINALPUNKTE</small><b>{(optimization.originalCount-optimization.retained).toLocaleString('de-DE')}</b></div></div>
                <p className="optimize-note">{settings.optimizationMethod==='auto'?`Dichte Abschnitte werden ausgedünnt. Lücken erhalten Punkte auf der aufgezeichneten Linie. Die maximale Abweichung an Originalpunkten beträgt ${fmt(settings.optimizationMin/5,1)} m.`:settings.optimizationMethod==='thin'?`Nur vorhandene Punkte werden ausgewählt. Zum Schutz von Kurven beträgt die zulässige Abweichung an Originalpunkten ${fmt(settings.optimizationMin/5,1)} m. Bei dünnen Aufzeichnungen können größere Lücken bleiben.`:settings.optimizationMethod==='exact'?'Alle für den Verlauf nötigen Eckpunkte bleiben erhalten.':'Die Punkte werden entlang der Strecke neu verteilt. Neue Verbindungen können Kurven abkürzen.'} Start, Ziel und Segmentgrenzen bleiben erhalten. An Endpunkten sind kürzere Restabstände möglich.</p>
                {(optimization.shortGaps>0||optimization.endpointExceptions>0)&&<div className="optimize-warning">{optimization.shortGaps>0?optimization.shortGaps+' Abstände unter dem Mindestwert durch notwendige Eckpunkte. ':''}{optimization.endpointExceptions>0?optimization.endpointExceptions+' kurze Restabstände an Segmentenden.':''}</div>}
                <button className="accent-button" disabled={!optimization.count||(optimization.added===0&&optimization.retained===optimization.originalCount)} onClick={applyOptimization}>{targets.length>1?targets.length+' Tracks optimieren':'Optimierung anwenden'}</button>
              </>}
            </div>);
  return <div className={'app '+(dark?'dark':'light')} ref={layoutRef}
    onDragOver={e=>{e.preventDefault();if(e.dataTransfer.types.includes('Files'))setIsDragging(true);}}
    onDragLeave={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node))setIsDragging(false);}}
    onDrop={e=>{e.preventDefault();setIsDragging(false);void importFiles(Array.from(e.dataTransfer.files));}}>
    {/* iPadOS may disable valid GPX files when accept uses an unregistered type. */}
    <input ref={fileInput} type="file" hidden multiple onChange={changeFile}/>
    <input ref={backupInput} type="file" hidden accept=".json,.trailforge.json" onChange={importBackup}/>
    <header className="topbar">
      <div className="brand"><div className="brand-mark"><Mountain size={21} strokeWidth={2.4}/></div><span>trail<span className="brand-accent">forge</span></span><b className="brand-badge">STUDIO</b></div>
      <div className="top-separator"/>
      <div className="project-name" title="Projekt umbenennen"><input aria-label="Projektname" value={project.name}
        onChange={e=>commit({...project,name:e.target.value})}/><ChevronDown size={13}/></div>
      <div className="top-spacer"/>
      <div className="save-status"><CloudOff size={13}/><span>100 % lokal</span></div>
      <button className="header-action secondary" onClick={()=>fileInput.current?.click()}><FileUp size={16}/> <span>GPX importieren</span></button>
      <button className="header-action primary" onClick={()=>{setPrepared(null);setModal('export');}} disabled={!project.tracks.length&&!project.waypoints.length}><Download size={16}/><span>Exportieren</span></button>
      <div className="top-separator"/>
      <IconButton title="Projekt speichern" onClick={()=>void saveNow()}><Save size={17}/></IconButton>
      <IconButton title="Projektverwaltung" onClick={()=>{void refreshProjects();setModal('projects');}}><FolderOpen size={18}/></IconButton>
      <IconButton title="Einstellungen" onClick={()=>setModal('settings')}><Settings2 size={18}/></IconButton>
      <IconButton title="Hilfe und Shortcuts" onClick={()=>setModal('help')}><CircleHelp size={18}/></IconButton>
    </header>
    <div className="mobile-nav">
      <button className={mobilePane==='tracks'?'active':''} onClick={()=>setMobilePane('tracks')}><Layers3 size={16}/> Tracks</button>
      <button className={mobilePane==='map'?'active':''} onClick={()=>setMobilePane('map')}><MapIcon size={16}/> Karte</button>
      <button className={mobilePane==='info'?'active':''} onClick={()=>setMobilePane('info')}><SlidersHorizontal size={16}/> Details</button>
    </div>
    <div className="workspace">
      {leftOpen&&<aside className={'sidebar left-sidebar '+(mobilePane==='tracks'?'mobile-visible':'')} style={{width:leftWidth}}>
        <div className="side-top"><div><div className="eyebrow">ARBEITSBEREICH</div><h2>Deine Tracks <span>{project.tracks.length}</span></h2></div>
          <IconButton title="GPX-Dateien hinzufügen" onClick={()=>fileInput.current?.click()}><Plus size={19}/></IconButton></div>
        {project.tracks.length>0 && <div className="bulk-tools" aria-label="Trackauswahl">
              <span aria-live="polite">{selectedTrackIds.length} von {project.tracks.length} ausgewählt</span>
              <div><button disabled={selectedTrackIds.length===project.tracks.length} onClick={()=>setCheckedIds([...new Set([...selectedTrackIds,...tracksById.keys()])])}>Alle auswählen</button>
              <button disabled={!selectedTrackIds.length} onClick={()=>setCheckedIds([])}>Alle abwählen</button></div>
              <button disabled={!selectedTrackIds.length} onClick={()=>setModal('optimize')}><SlidersHorizontal size={14}/> Auswahl optimieren</button>
              <button className="bulk-delete" onClick={()=>removeTracks([...tracksById.keys()], 'Alle '+project.tracks.length+' Tracks aus diesem Projekt löschen? Wegpunkte bleiben erhalten.')}>
                <Trash2 size={14}/> Alle Tracks löschen</button>
            </div>}
        <div className="sidebar-scroll">
          <div className="section-label"><span>TRACKS & ROUTEN</span><span>{project.tracks.length}</span></div>
          {!project.tracks.length?<div className="empty-tracks"><div className="empty-tracks-icon"><Waypoints size={24}/></div><b>Noch keine Tracks</b><p>Importiere eine GPX-Datei oder ziehe sie direkt auf die Karte.</p><button onClick={()=>fileInput.current?.click()}><Plus size={15}/> Datei auswählen</button></div>:<>
            <div className="track-list">
              {project.tracks.map(t=>{
                const selected=t.id===activeId,st=summaries.get(t.id)!.stats;
                return <div className={'track-card '+(selected?'selected':'')} key={t.id} onClick={()=>chooseTrack(t.id)}>
                  <div className="track-card-line"><input type="checkbox" title="Für gemeinsame Aktionen auswählen" aria-label={t.name+' auswählen'} checked={selectedTrackIds.includes(t.id)}
                    onClick={e=>e.stopPropagation()} onChange={e=>setCheckedIds(cur=>e.target.checked?[...cur,t.id]:cur.filter(x=>x!==t.id))}/>
                    <span className="track-color" style={{background:t.color}}/>
                    <div className="track-main">{renameId===t.id?<input autoFocus className="rename-input" value={t.name} onClick={e=>e.stopPropagation()}
                      onChange={e=>setTrack(t.id,{name:e.target.value})} onBlur={()=>setRenameId(null)} onKeyDown={e=>{if(e.key==='Enter')setRenameId(null);}}/>:
                      <b title="Doppelklick: umbenennen" onDoubleClick={e=>{e.stopPropagation();setRenameId(t.id);}}>{t.name}</b>}
                      <small>{fmt(st.meters/(settings.distanceUnit==='mi'?1609.344:1000),2)} {settings.distanceUnit} <span>·</span> {st.points.toLocaleString('de-DE')} Punkte</small></div>
                    <IconButton title={t.visible?'Track ausblenden':'Track einblenden'} onClick={()=>setTrack(t.id,{visible:!t.visible})}>{t.visible?<Eye size={16}/>:<EyeOff size={16}/>}</IconButton>
                  </div>
                  {selected&&<div className="track-actions" onClick={e=>e.stopPropagation()}>
                    <label className="color-picker" title="Trackfarbe"><input type="color" value={t.color} onChange={e=>setTrack(t.id,{color:e.target.value})}/><span style={{background:t.color}}/></label>
                    <IconButton title="Umbenennen" onClick={()=>setRenameId(t.id)}><PenLine size={15}/></IconButton>
                    <IconButton title="Duplizieren" onClick={()=>duplicateTrack(t.id)}><Copy size={15}/></IconButton>
                    <IconButton title="Track umkehren" onClick={()=>reverse(t.id)}><ArrowLeftRight size={15}/></IconButton>
                    <IconButton title="Auf Track zoomen" onClick={()=>{chooseTrack(t.id);setFocusVersion(v=>v+1);}}><Maximize size={15}/></IconButton>
                    <IconButton title="Track löschen" onClick={()=>removeTracks([t.id],'Track „'+t.name+'“ löschen?')}><Trash2 size={15}/></IconButton>
                  </div>}
                </div>;
              })}
            </div>
            {selectedTrackIds.length>=2&&<details className="merge-order"><summary>Reihenfolge beim Verbinden ({selectedTrackIds.length})</summary>{selectedTrackIds.map((id,i)=><div key={id}><span>{i+1}. {tracksById.get(id)?.name}</span><button disabled={i===0} onClick={()=>setCheckedIds(ids=>{const a=[...ids];[a[i-1],a[i]]=[a[i],a[i-1]];return a;})} title="Nach oben">↑</button><button disabled={i===selectedTrackIds.length-1} onClick={()=>setCheckedIds(ids=>{const a=[...ids];[a[i+1],a[i]]=[a[i],a[i+1]];return a;})} title="Nach unten">↓</button></div>)}</details>}
            <button className="merge-button" disabled={selectedTrackIds.length<2} onClick={merge}><GitMerge size={15}/> {selectedTrackIds.length>=2?selectedTrackIds.length+' Tracks verbinden':'Tracks auswählen & verbinden'}</button><button className="merge-button" disabled={project.tracks.length<2} onClick={()=>setModal('compare')}><ArrowLeftRight size={15}/> Tracks vergleichen</button>
          </>}
          <div className="section-label waypoints-label"><span>WEGPUNKTE</span><button onClick={()=>setMode('waypoint')} title="Wegpunkt per Kartenklick hinzufügen"><Plus size={16}/></button></div>
          {!project.waypoints.length?<div className="sidebar-hint">Keine Wegpunkte · Werkzeug <b>Wegpunkt</b> wählen, dann in die Karte klicken.</div>:
            <div className="waypoint-list">{project.waypoints.map(w=><button key={w.id} className={'waypoint-row '+(waypointId===w.id?'selected':'')}
              onClick={()=>{setWaypointId(w.id);setSelectedId(null);setSelectedIds([]);setMobilePane('info');}}>
              <MapPin size={15}/><span>{w.name||'Wegpunkt'}</span><small>{w.lat.toFixed(3)}°, {w.lon.toFixed(3)}°</small></button>)}</div>}
        </div>
        <div className="sidebar-bottom"><div className="storage-dot"/><span>Lokale Verarbeitung</span><span className="tiny-tag">PRIVAT</span></div>
      </aside>}
      {leftOpen&&<div className="resize-handle vertical" onPointerDown={e=>handleResize('left',e)}/>}
      <section className={'center-pane '+(mobilePane==='map'?'mobile-visible':'')}>
        <div className="map-topbar">
          <div className="tool-group">
            {([{key:'select',label:'Auswählen',icon:MousePointer2},{key:'add',label:'Punkt einfügen',icon:Plus},{key:'cut',label:'Track teilen',icon:Scissors},{key:'waypoint',label:'Wegpunkt setzen',icon:MapPin}] as const).map(t=>
              <button key={t.key} title={t.label} className={'tool-button '+(mode===t.key?'active':'')} onClick={()=>setMode(t.key)}><t.icon size={17}/><span>{t.label}</span></button>)}
          </div>
          <div className="map-top-spacer"/>
          <IconButton title="Rückgängig (Ctrl/⌘ Z)" onClick={undo} disabled={!timeline.current.past.length}><Undo2 size={18}/></IconButton>
          <IconButton title="Wiederholen (Ctrl/⌘ Shift Z)" onClick={redo} disabled={!timeline.current.future.length}><Redo2 size={18}/></IconButton>
          <div className="tool-divider"/>
          <button className="map-style-select" onClick={()=>updateSettings({mapStyle:settings.mapStyle==='osm'?'topo':settings.mapStyle==='topo'?'outdoor':'osm'})} title="Kartenstil umschalten"><Layers3 size={15}/><span>{settings.mapStyle==='osm'?'OSM-Straßenkarte':settings.mapStyle==='topo'?'Topografisch':'Geländekarte'}</span><ArrowLeftRight size={12}/></button>
        </div>
        <div className="map-wrap">
          <MapCanvas project={project} selectedTrackId={activeId} selectedPointId={selectedId} selectedIds={selectedIds}
            rangeIds={rangeIds} hoveredPointId={hoveredId} mode={mode} mapStyle={settings.mapStyle} settings={settings}
            fitVersion={fitVersion} focusVersion={focusVersion}
            onSelect={selectPoint} onMove={movePoint} onInsert={insertPoint} onCut={cutTrack}
            onAddWaypoint={addWaypoint} onWaypointMove={(id,lat,lon)=>editWaypoint(id,{lat,lon})}
            onWaypointSelect={id=>{setWaypointId(id);setSelectedId(null);setMobilePane('info');}}
            onMapFallback={()=>{notify('Kartenkachel nicht verfügbar. Prüfe die Internetverbindung oder wähle einen anderen Kartenstil.');}}
            onCoords={(lat,lon)=>setCoords([lat,lon])}/>
          {mode!=='select'&&<div className="mode-tip"><span className="pulse-dot"/>{mode==='add'?'Klicke auf die Tracklinie, um einen Punkt einzufügen.':mode==='cut'?'Klicke auf den Track, um ihn am nächsten Punkt zu teilen.':'Klicke auf die Karte, um einen Wegpunkt zu setzen.'}<button onClick={()=>setMode('select')}><X size={14}/></button></div>}
          {project.tracks.some(t=>t.visible)&&mode==='select'&&<div className="map-point-hint"><b>{project.tracks.filter(t=>t.visible).reduce((n,t)=>n+flat(t).length,0).toLocaleString('de-DE')} GPS-Punkte · alle dargestellt</b><span>Punkt anklicken → markierten Punkt ziehen{settings.directions?' · Pfeile: Start → Ziel':''}</span></div>}
          {active&&(point||waypoint)&&<button className="map-properties" onClick={showTrackProperties}><SlidersHorizontal size={15}/> Trackeigenschaften</button>}
          {coords && <div className="map-coordinate-chip">{Math.abs(coords[0]).toFixed(5)}° {coords[0]>=0?'N':'S'} &nbsp; {Math.abs(coords[1]).toFixed(5)}° {coords[1]>=0?'E':'W'}</div>}
          <div className="map-float-controls">
            <IconButton title={settings.directions?'Fahrtrichtung ausblenden':'Fahrtrichtung anzeigen'} active={settings.directions} onClick={()=>updateSettings({directions:!settings.directions})}><ArrowUpRight size={18}/></IconButton>
            <IconButton title="Alle Tracks einpassen (F)" onClick={()=>setFitVersion(v=>v+1)}><Maximize size={17}/></IconButton>
            <IconButton title="Kartenbereich im Vollbild" onClick={()=>{const elem=layoutRef.current;if(!document.fullscreenElement&&elem?.requestFullscreen)void elem.requestFullscreen().catch(()=>notify('Vollbild wird von diesem Browser nicht unterstützt.'));else if(document.fullscreenElement)void document.exitFullscreen();else notify('Vollbild wird von diesem Browser nicht unterstützt.');}}><Move size={17}/></IconButton>
          </div>
        </div>
        {bottomOpen?<><div className="resize-handle horizontal" onPointerDown={e=>handleResize('bottom',e)}/>
          <div className="bottom-pane" style={{height:chartHeight}}>
            <ChartPanel track={active} settings={settings} profile={profile} setProfile={setProfile}
              selectedId={selectedId} hover={setHoveredId} select={id=>{if(activeId)selectPoint(activeId,id);}}
              range={range} setRange={setRange} collapse={()=>setBottomOpen(false)}/>
          </div></>:<button className="show-analysis" onClick={()=>setBottomOpen(true)}><PanelBottomOpen size={16}/> Analyse öffnen <ChevronDown size={14}/></button>}
      </section>
      {rightOpen&&<div className="resize-handle vertical right-grip" onPointerDown={e=>handleResize('right',e)}/>}
      {rightOpen&&<aside className={'sidebar right-sidebar '+(mobilePane==='info'?'mobile-visible':'')} style={{width:rightWidth}}>
        <div className="side-top details-top"><div><div className="eyebrow">INSPEKTOR</div><h2>{waypoint?'Wegpunkt':point?'GPS-Punkt':'Eigenschaften'}</h2></div><SlidersHorizontal size={18} className="muted-icon"/></div>
        {active&&(point||waypoint)&&<button className="inspector-back" onClick={showTrackProperties}><ChevronLeft size={16}/> Zurück zu den Trackeigenschaften</button>}
        <div ref={inspectorScroll} className="sidebar-scroll inspector-scroll">
          {waypoint?<div className="inspector-section">
            <div className="section-label">WEGPUNKT BEARBEITEN</div>
            <Field label="Name" value={waypoint.name||''} onChange={v=>editWaypoint(waypoint.id,{name:v})}/>
            <Field label="Beschreibung" value={waypoint.desc||''} onChange={v=>editWaypoint(waypoint.id,{desc:v})}/>
            <div className="form-grid"><NumberField label="Breitengrad" value={waypoint.lat} onChange={v=>editWaypoint(waypoint.id,{lat:v})}/>
              <NumberField label="Längengrad" value={waypoint.lon} onChange={v=>editWaypoint(waypoint.id,{lon:v})}/></div>
            <div className="field"><label>Symbol</label><select value={waypoint.sym||'Flag'} onChange={e=>editWaypoint(waypoint.id,{sym:e.target.value})}>
              {['Flag','Waypoint','Summit','Water','Camp','Parking','Food','Bike'].map(s=><option key={s}>{s}</option>)}</select></div>
            <button className="danger-outline" onClick={deleteSelected}><Trash2 size={15}/> Wegpunkt löschen</button>
          </div>:point&&active?<div className="inspector-section">
            <div className="point-banner"><span className="point-indicator"/> AUSGEWÄHLTER GPS-PUNKT <b>#{flat(active).findIndex(p=>p.id===point.id)+1}</b></div>
            <div className="section-label">POSITION</div>
            <div className="form-grid"><NumberField label="Breitengrad" value={point.lat} onChange={v=>movePoint(active.id,point.id,v,point.lon)}/>
              <NumberField label="Längengrad" value={point.lon} onChange={v=>movePoint(active.id,point.id,point.lat,v)}/></div>
            <div className="section-label info-gap">AUFZEICHNUNG</div>
            <NumberField label="Höhe (m)" value={point.ele} onChange={v=>commit(editPoint(project,active.id,point.id,{ele:v,estimatedElevation:false}))} allowEmpty
              onEmpty={()=>commit(editPoint(project,active.id,point.id,{ele:undefined,estimatedElevation:false}))}/>
            <Field label="Zeitstempel (ISO 8601)" value={point.time||''} placeholder="Kein Zeitstempel" onChange={v=>{try{commit(editPoint(project,active.id,point.id,{time:v||undefined,estimatedTime:false}));}catch(e){notify(String(e));}}}/>
            {point.estimatedElevation&&<div className="notice-small">Diese Höhe wurde interpoliert (Schätzung).</div>}
            {point.estimatedTime&&<div className="notice-small">Dieser Zeitstempel wurde interpoliert (Schätzung).</div>}
            <div className="selected-actions"><button onClick={()=>setFocusVersion(v=>v+1)}><MapPin size={15}/> Zentrieren</button>
              <button onClick={deleteSelected}><Trash2 size={15}/> {selectedIds.length>1?selectedIds.length+' Punkte löschen':'Punkt löschen'}</button></div>
            <div className="info-rows"><InfoRow label="Distanz im Track" value={pointSample?fmt(pointSample.dist/(settings.distanceUnit==='mi'?1609.344:1000),3)+' '+settings.distanceUnit:'—'}/><InfoRow label="Geschwindigkeit" value={pointSample?.speed===undefined?'—':fmt(pointSample.speed*(settings.speedUnit==='mph'?.621371:1))+' '+(settings.speedUnit==='mph'?'mph':'km/h')}/></div>
            <div className="section-label info-gap">TRACK ZUSCHNEIDEN</div>
            <div className="two-actions">
              <button onClick={()=>{const all=flat(active);commit(deletePoints(project,active.id,all.slice(0,all.findIndex(p=>p.id===point.id)).map(p=>p.id)));}}>Vor Punkt entfernen</button>
              <button onClick={()=>{const all=flat(active);commit(deletePoints(project,active.id,all.slice(all.findIndex(p=>p.id===point.id)+1).map(p=>p.id)));}}>Nach Punkt entfernen</button>
            </div>
            <button className="quiet-wide" onClick={()=>cutTrack(active.id,point.id)}><Split size={15}/> Track an diesem Punkt teilen</button>
          </div>:<div className="track-inspector">
            {active?<><div className="inspector-track-heading"><span className="large-color" style={{background:active.color}}/><div><b>{active.name}</b><small>{active.kind==='route'?'GPS-Route':'GPS-Track'}</small></div></div>
              <div className="stat-hero"><div className="stat-label">GESAMTDISTANZ</div><div className="stat-main">{distLabel}<span>{settings.distanceUnit}</span></div><div className="stat-line"><span><Mountain size={13}/> {stats?.points.toLocaleString('de-DE')} Punkte</span><span><Clock3 size={13}/> {formatDuration(stats?.duration)}</span></div></div>
              <div className="section-label">HÖHENPROFIL</div>
              <div className="stats-grid"><Stat label="Aufstieg" value={stats?.elevationAvailable?'+'+fmt(stats.gain*eleFactor,0):'—'} unit={settings.elevationUnit} accent="green"/>
                <Stat label="Abstieg" value={stats?.elevationAvailable?'−'+fmt(stats.loss*eleFactor,0):'—'} unit={settings.elevationUnit} accent="orange"/>
                <Stat label="Min. Höhe" value={stats?.minEle===undefined?'—':fmt(stats.minEle*eleFactor,0)} unit={settings.elevationUnit}/>
                <Stat label="Max. Höhe" value={stats?.maxEle===undefined?'—':fmt(stats.maxEle*eleFactor,0)} unit={settings.elevationUnit}/></div>
              <div className="section-label info-gap">ZEIT & BEWEGUNG</div>
              <div className="info-rows">
                <InfoRow label="Gesamtdauer" value={formatDuration(stats?.duration)}/>
                <InfoRow label="Bewegungszeit" value={formatDuration(stats?.moving)}/>
                <InfoRow label="Standzeit" value={formatDuration(stats?.stopped)}/><InfoRow label="Segmentpausen (unbekannt)" value={stats?.duration===undefined?'—':formatDuration(Math.max(0,stats.duration-(stats.moving??0)-(stats.stopped??0)))}/>
                <InfoRow label="Ø Geschwindigkeit" value={stats?.avgSpeed===undefined?'—':fmt(stats.avgSpeed*(settings.speedUnit==='mph'?.621371:1))+' '+(settings.speedUnit==='mph'?'mph':'km/h')}/>
                <InfoRow label="Ø Bewegung" value={stats?.movingSpeed===undefined?'—':fmt(stats.movingSpeed*(settings.speedUnit==='mph'?.621371:1))+' '+(settings.speedUnit==='mph'?'mph':'km/h')}/>
                <InfoRow label="Max. Geschwindigkeit" value={stats?.maxSpeed===undefined?'—':fmt(stats.maxSpeed*(settings.speedUnit==='mph'?.621371:1))+' '+(settings.speedUnit==='mph'?'mph':'km/h')}/>
                <InfoRow label="Ø Steigung" value={stats?.avgGrade===undefined?'—':fmt(stats.avgGrade)+' %'}/>
                <InfoRow label={'Max. Steigung ('+settings.gradeWindow+' m)'} value={stats?.maxGrade===undefined?'—':fmt(stats.maxGrade)+' %'}/>
              </div>
              <div className="section-label info-gap">STRECKE</div><div className="info-rows">
                <InfoRow label="Bergauf" value={stats?.elevationAvailable?fmt(stats.uphill/(settings.distanceUnit==='mi'?1609.344:1000),2)+' '+settings.distanceUnit:'—'}/>
                <InfoRow label="Bergab" value={stats?.elevationAvailable?fmt(stats.downhill/(settings.distanceUnit==='mi'?1609.344:1000),2)+' '+settings.distanceUnit:'—'}/>
                <InfoRow label="Flach (±1,5 %)" value={stats?.elevationAvailable?fmt(stats.flat/(settings.distanceUnit==='mi'?1609.344:1000),2)+' '+settings.distanceUnit:'—'}/>
                <InfoRow label="Start" value={flat(active)[0]?flat(active)[0].lat.toFixed(5)+', '+flat(active)[0].lon.toFixed(5):'—'}/>
                <InfoRow label="Ziel" value={flat(active).at(-1)?flat(active).at(-1)!.lat.toFixed(5)+', '+flat(active).at(-1)!.lon.toFixed(5):'—'}/>
              </div><div className="section-label info-gap">DARSTELLUNG</div>
              <div className="field"><label>Linienbreite: {active.width??settings.width} px</label><input type="range" min="2" max="12" step="1" value={active.width??settings.width} onChange={e=>setTrack(active.id,{width:+e.target.value})}/></div>
              <div className="field"><label>Transparenz: {Math.round((active.opacity??.92)*100)} %</label><input type="range" min="0.1" max="1" step=".05" value={active.opacity??.92} onChange={e=>setTrack(active.id,{opacity:+e.target.value})}/></div>
              <button className="inspector-primary" onClick={calcOutliers}><SlidersHorizontal size={16}/> GPS-Daten bearbeiten <ChevronRight size={15}/></button>
            </>:<div className="inspector-empty"><Activity size={32}/><b>Kein Track ausgewählt</b><span>Track importieren oder links auswählen.</span></div>}
          </div>}
        </div>
        <div className="inspector-bottom"><div className="mini-stat"><span>KARTE</span><b>{settings.mapStyle==='osm'?'OpenStreetMap':settings.mapStyle==='topo'?'Topografisch':'Geländekarte'}</b></div><span className="status-online"/><small>Bereit</small></div>
      </aside>}
    </div>
    {rangeValid&&<div className="range-floating"><span>{rangePoints.length} Punkte im Abschnitt</span>
      <button onClick={()=>rangeAction('extract')}><Copy size={14}/> Separater Track</button>
      <button onClick={()=>rangeAction('keep')}>Nur Abschnitt behalten</button>
      <button onClick={()=>rangeAction('delete')}><Trash2 size={14}/> Entfernen</button>
      <button onClick={()=>exportFile('range')}><Download size={14}/> GPX</button>
      <IconButton title="Auswahl aufheben" onClick={()=>setRange(null)}><X size={15}/></IconButton></div>}
    {toast&&<div className="toast" role="status" aria-live="polite"><Check size={17}/>{toast}<button onClick={()=>setToast('')}><X size={14}/></button></div>}
    {isDragging&&<div className="drop-overlay"><div><FileUp size={39}/><b>GPX-Dateien hier ablegen</b><span>Mehrere Tracks gleichzeitig importieren</span></div></div>}
    {modal&&<div className="modal-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)setModal(null);}}>
      <div className={'modal '+(modal==='settings'||modal==='compare'?'wide-modal':'')} role="dialog" aria-modal="true">
        <div className="modal-header"><div><div className="eyebrow">TRAILFORGE STUDIO</div><h2>{modal==='settings'?'Einstellungen':modal==='projects'?'Projektverwaltung':modal==='optimize'?'Auswahl optimieren':modal==='cleanup'?'GPS-Daten bearbeiten':modal==='help'?'Tastenkombinationen':modal==='compare'?'Tracks vergleichen':'GPX exportieren'}</h2></div><IconButton title="Schließen" onClick={()=>setModal(null)}><X size={20}/></IconButton></div>
        <div className="modal-content">
          {modal==='compare'&&<div className="comparison-scroll"><table className="comparison"><thead><tr><th>Track</th><th>Distanz</th><th>Aufstieg</th><th>Dauer</th><th>Ø Tempo</th></tr></thead><tbody>{project.tracks.map(t=>{const st=summaries.get(t.id)!.stats;return <tr key={t.id}><td style={{color:t.color}}>{t.name}</td><td>{fmt(st.meters/(settings.distanceUnit==='mi'?1609.344:1000),2)} {settings.distanceUnit}</td><td>{st.elevationAvailable?fmt(st.gain*eleFactor,0)+' '+settings.elevationUnit:'—'}</td><td>{formatDuration(st.duration)}</td><td>{st.avgSpeed===undefined?'—':fmt(st.avgSpeed*(settings.speedUnit==='mph'?.621371:1))+' '+(settings.speedUnit==='mph'?'mph':'km/h')}</td></tr>})}</tbody></table></div>}
          {modal==='export'&&<div className="export-options">
            {prepared&&preparedUrl&&<div className="prepared-file"><Check size={22}/><b>Deine GPX-Datei ist bereit</b><span>{prepared.name} · {Math.ceil(new Blob([prepared.xml]).size/1024)} KB</span><a className="header-action primary" href={preparedUrl} download={prepared.name}><Download size={17}/> GPX herunterladen</a><details><summary>GPX-XML prüfen</summary><textarea readOnly aria-label="Erzeugtes GPX-XML" value={prepared.xml}/></details></div>}
            <p>Wähle aus, welche Daten als standardkonforme GPX-1.1-Datei gespeichert werden. Höhe, Zeiten und Segmente bleiben erhalten.</p>
            {([{key:'all',name:'Gesamtes Projekt',desc:project.tracks.length+' Tracks und '+project.waypoints.length+' Wegpunkte',icon:Layers3},
              {key:'selected',name:'Ausgewählten Track',desc:active?.name||'Kein Track ausgewählt',icon:Waypoints},
              {key:'range',name:'Ausgewählten Abschnitt',desc:rangeValid?rangePoints.length+' Punkte':'Abschnitt im Profil markieren',icon:Scissors}] as const).map(o=>
                <button key={o.key} className="export-option" disabled={o.key==='selected'&&!active||o.key==='range'&&!rangeValid} onClick={()=>exportFile(o.key)}>
                  <span className="export-icon"><o.icon size={20}/></span><span><b>{o.name}</b><small>{o.desc}</small></span><Download size={17}/></button>)}
            <button className="quiet-wide" disabled={!project.waypoints.length} onClick={()=>{setPrepared({xml:exportGPX({...project,tracks:[]}),name:safeName(project.name)+'-wegpunkte.gpx'});}}><MapPin size={15}/> Nur Wegpunkte exportieren</button>
            <div className="notice-small">GPX-Export enthält Trackdaten und Wegpunkte; die vollständige Projektdatei mit Trackfarben findest du in der Projektverwaltung.</div>
          </div>}
          {modal==='projects'&&<div className="project-modal">
            <div className="project-toolbar"><button onClick={()=>{newProject();}}><FilePlus size={16}/> Neues Projekt</button>
              <button onClick={()=>void saveNow()}><Save size={16}/> Speichern</button>
              <button onClick={backup}><FileDown size={16}/> Sicherung exportieren</button>
              <button onClick={()=>backupInput.current?.click()}><FileUp size={16}/> Sicherung öffnen</button></div>
            <div className="section-label">ZULETZT GESPEICHERT</div>
            {!savedProjects.length?<div className="modal-placeholder">Noch keine Projekte gespeichert.</div>:
              savedProjects.map(item=><div key={item.id} className={'saved-row '+(item.id===project.id?'current':'')}>
                <div className="saved-icon"><FolderOpen size={19}/></div><div><b>{item.name}</b><small>{item.tracks.length} Tracks · {new Date(item.updatedAt).toLocaleString('de-DE')}</small></div>
                <button title="Projekt öffnen" onClick={()=>void openProject(item.id)}><FolderOpen size={17}/></button>
                <button title="Projekt umbenennen" onClick={()=>{const name=prompt('Neuer Projektname',item.name);if(name?.trim()){const renamed={...item,name:name.trim()};void saveProject(renamed).then(refreshProjects);if(item.id===project.id)commit({...project,name:name.trim()});}}}><PenLine size={17}/></button>
                <button title="Projekt duplizieren" onClick={()=>{const copy={...deepCopy(item),id:uid(),name:item.name+' (Kopie)'};void saveProject(copy).then(refreshProjects);}}><Copy size={17}/></button>
                <button title="Projekt löschen" onClick={()=>{if(confirm('Projekt „'+item.name+'“ dauerhaft aus diesem Browser löschen?'))void deleteProject(item.id).then(()=>{if(item.id===project.id){updateSettings({autosave:false});notify('Aktuelles Projekt gelöscht · automatische Speicherung ausgeschaltet.');}return refreshProjects();});}}><Trash2 size={17}/></button>
              </div>)}
          </div>}
          {modal==='optimize'&&optimizationPanel}
          {modal==='cleanup'&&active&&<div className="cleanup-modal">
            <p className="modal-intro">{selectedTracks.length ? 'Die Optimierung gilt für die angehakten Tracks. Alle anderen Werkzeuge bearbeiten '+active.name+'.' : 'Die Werkzeuge bearbeiten '+active.name+'.'}</p>
            <div className="cleanup-block"><div><b>GPS-Ausreißer prüfen</b><small>Positionssprünge, unplausible Geschwindigkeit und Höhenfehler.</small></div>
              <div className="field"><label>Geschwindigkeitsgrenze: {settings.outlierSpeed} km/h</label><input type="range" min="20" max="200" step="5" value={settings.outlierSpeed} onChange={e=>updateSettings({outlierSpeed:+e.target.value})}/></div>
              <div className="candidate-list">{outlierIds.map(id=>{const p=flat(active).find(q=>q.id===id);return p?<label key={id}><input type="checkbox" checked={selectedIds.includes(id)} onChange={e=>setSelectedIds(cur=>e.target.checked?[...cur,id]:cur.filter(q=>q!==id))}/><span>{p.lat.toFixed(5)}, {p.lon.toFixed(5)} · {p.ele??'—'} m</span></label>:null;})}</div><div className="action-line"><button onClick={calcOutliers}>Erneut prüfen</button><span>{outlierIds.length} Kandidaten</span><button className="accent-button" disabled={!selectedIds.length} onClick={()=>applyCleanup('outlier')}>Auswahl entfernen</button></div></div>
            {optimizationPanel}
            <div className="cleanup-block"><div><b>GPS-Punkte reduzieren</b><small>Douglas-Peucker · Originaldaten bleiben per Undo verfügbar.</small></div>
              <div className="field"><label>Toleranz: {settings.tolerance} m</label><input type="range" min="1" max="100" value={settings.tolerance} onChange={e=>updateSettings({tolerance:+e.target.value})}/></div>
              <div className="preview-count">{flat(active).length.toLocaleString('de-DE')} → {reducedCount.toLocaleString('de-DE')} Punkte · {flat(active).length?Math.round((1-reducedCount/flat(active).length)*100):0}% weniger</div>
              <button className="accent-button" onClick={()=>applyCleanup('reduce')}>Reduzierung anwenden</button></div>
            <div className="cleanup-block"><div><b>Doppelte Punkte entfernen</b><small>Nahezu identische aufeinanderfolgende Positionen.</small></div>
              <div className="field"><label>Toleranz: {settings.duplicateTolerance} m</label><input type="range" min=".5" max="10" step=".5" value={settings.duplicateTolerance} onChange={e=>updateSettings({duplicateTolerance:+e.target.value})}/></div><button className="accent-button" onClick={()=>applyCleanup('duplicate')}>Duplikate entfernen</button></div>
            <div className="cleanup-block"><div><b>Zeitstempel korrigieren</b><small>Fehlende Werte zwischen gültigen Zeitpunkten werden als Schätzung markiert.</small></div>
              <button onClick={()=>applyCleanup('interpolate')}>Fehlende Zeiten interpolieren</button>
              <div className="form-grid"><NumberField label="Zeitversatz (Stunden)" value={timeOffset} onChange={setTimeOffset}/><button className="accent-button align-bottom" onClick={()=>applyCleanup('offset')}>Zeitversatz anwenden</button></div><div className="form-grid"><div className="field"><label>Neues Startdatum (UTC)</label><input type="date" value={trackDate} onChange={e=>setTrackDate(e.target.value)}/></div><button className="accent-button align-bottom" disabled={!trackDate} onClick={()=>applyCleanup('date')}>Datum verschieben</button></div></div>
            <div className="notice-small">Höhenkorrektur aus einem Geländemodell ist ohne konfigurierten Höhendatendienst nicht verfügbar.</div>
          </div>}
          {modal==='settings'&&<div className="settings-content">
            <div className="setting-group"><h3>Darstellung</h3><div className="setting-grid">
              <SelectField label="Design" value={settings.theme} choices={[['light','Hell'],['dark','Dunkel'],['system','System']]} onChange={v=>updateSettings({theme:v as AppSettings['theme']})}/>
              <SelectField label="Kartenstil" value={settings.mapStyle} choices={[['osm','OpenStreetMap (terrestris)'],['topo','TopPlusOpen (BKG)'],['outdoor','Geländekarte']]} onChange={v=>updateSettings({mapStyle:v as MapStyle})}/>
              <div className="field"><label>Standardfarbe für neue Tracks</label><input type="color" value={settings.defaultColor} onChange={e=>updateSettings({defaultColor:e.target.value})}/></div>
              <SelectField label="Track einfärben nach" value={settings.colorBy} choices={[["track","Trackfarbe"],["elevation","Höhe"],["speed","Geschwindigkeit"]]} onChange={v=>updateSettings({colorBy:v as AppSettings['colorBy']})}/>
              <label className="setting-toggle"><span>Richtungspfeile</span><input type="checkbox" checked={settings.directions} onChange={e=>updateSettings({directions:e.target.checked})}/></label>
              <RangeField label="Tracklinienbreite" value={settings.width} min={2} max={12} unit="px" onChange={v=>updateSettings({width:v})}/>
              <RangeField label="GPS-Punktgröße" value={settings.pointSize} min={4} max={16} unit="px" onChange={v=>updateSettings({pointSize:v})}/>
            </div></div>
            <div className="notice-small">Satellitenbilder sind ohne konfigurierten Kartenanbieter nicht verfügbar. Kartenkacheln werden vom gewählten Anbieter geladen; GPX-Dateien bleiben auf deinem Gerät.</div>
            <div className="setting-group"><h3>Einheiten</h3><div className="setting-grid">
              <SelectField label="Entfernung" value={settings.distanceUnit} choices={[['km','Kilometer'],['mi','Meilen']]} onChange={v=>updateSettings({distanceUnit:v as AppSettings['distanceUnit']})}/>
              <SelectField label="Höhe" value={settings.elevationUnit} choices={[['m','Meter'],['ft','Fuß']]} onChange={v=>updateSettings({elevationUnit:v as AppSettings['elevationUnit']})}/>
              <SelectField label="Geschwindigkeit" value={settings.speedUnit} choices={[['kmh','km/h'],['mph','mph']]} onChange={v=>updateSettings({speedUnit:v as AppSettings['speedUnit']})}/>
            </div></div>
            <div className="setting-group"><h3>GPS-Analyse</h3><div className="setting-grid">
              <RangeField label="Höhenfilter" value={settings.elevationFilter} min={0} max={15} unit="m" onChange={v=>updateSettings({elevationFilter:v})}/>
              <RangeField label="Steigungsfenster" value={settings.gradeWindow} min={10} max={500} step={10} unit="m" onChange={v=>updateSettings({gradeWindow:v})}/>
              <RangeField label="Bewegungsschwelle" value={settings.movingThreshold} min={0} max={10} step={.5} unit="km/h" onChange={v=>updateSettings({movingThreshold:v})}/>
            </div></div>
            <div className="setting-group"><h3>Speicherung</h3><label className="setting-toggle"><span>Automatisch lokal speichern<small>Änderungen bleiben im Browser erhalten.</small></span><input type="checkbox" checked={settings.autosave} onChange={e=>updateSettings({autosave:e.target.checked})}/></label>
              <button className="danger-outline" onClick={()=>{if(confirm('Alle lokal gespeicherten Projekte wirklich löschen? Dieser Vorgang ist nicht rückgängig zu machen.'))void clearProjects().then(()=>{setSavedProjects([]);updateSettings({autosave:false});notify('Gespeicherte Projekte gelöscht · automatisches Speichern ausgeschaltet.');});}}><Trash2 size={15}/> Gespeicherte Projekte löschen</button>
            </div>
          </div>}
          {modal==='help'&&<div className="shortcuts">
            {[['Strg/⌘ + O','GPX-Datei öffnen'],['Strg/⌘ + S','Projekt speichern'],['Strg/⌘ + Z','Rückgängig'],
              ['Strg/⌘ + Shift + Z','Wiederholen'],['Entf / Backspace','Auswahl löschen'],['Esc','Auswahl aufheben'],
              ['F','Alle Tracks einpassen'],['V','Auswahlwerkzeug'],['P','Punkt einfügen'],['C','Track schneiden']].map(([key,action])=>
              <div key={key}><span>{action}</span><kbd>{key}</kbd></div>)}
            <p className="notice-small">Tipp: Halte beim Anklicken eines zweiten Trackpunktes Shift gedrückt, um den Abschnitt zwischen beiden Punkten zu markieren. Ein Abschnitt kann über die Griffe unter dem Höhenprofil ausgewählt werden.</p>
          </div>}
        </div>
      </div>
    </div>}
  </div>;
}
function Field({label,value,onChange,placeholder}:{label:string;value:string;onChange:(v:string)=>void;placeholder?:string}){
  const [draft,setDraft]=useState(value);useEffect(()=>setDraft(value),[value]);
  return <div className="field"><label>{label}</label><input aria-label={label} value={draft} placeholder={placeholder} onChange={e=>setDraft(e.target.value)} onBlur={()=>{if(draft!==value)onChange(draft);}} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();}}/></div>;
}
function NumberField({label,value,onChange,allowEmpty,onEmpty}:{label:string;value?:number;onChange:(v:number)=>void;allowEmpty?:boolean;onEmpty?:()=>void}){
  const [draft,setDraft]=useState(value===undefined?'':String(value));useEffect(()=>setDraft(value===undefined?'':String(value)),[value]);
  return <div className="field"><label>{label}</label><input aria-label={label} type="number" step="any" value={draft} onChange={e=>setDraft(e.target.value)} onBlur={()=>{
    if(draft===''&&allowEmpty){onEmpty?.();return;}const n=Number(draft);if(draft!==''&&Number.isFinite(n)&&n!==value)onChange(n);
  }} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();}}/></div>;
}
function Stat({label,value,unit,accent}:{label:string;value:string;unit?:string;accent?:string}){
  return <div className="stat-tile"><span>{label}</span><b className={accent||''}>{value} <small>{unit}</small></b></div>;
}
function InfoRow({label,value}:{label:string;value:string}){return <div className="info-row"><span>{label}</span><b>{value}</b></div>;}
function SelectField({label,value,choices,onChange}:{label:string;value:string;choices:[string,string][];onChange:(v:string)=>void}){
  return <div className="field"><label>{label}</label><select value={value} onChange={e=>onChange(e.target.value)}>{choices.map(([k,n])=><option key={k} value={k}>{n}</option>)}</select></div>;
}
function RangeField({label,value,min,max,step=1,unit,onChange}:{label:string;value:number;min:number;max:number;step?:number;unit:string;onChange:(v:number)=>void}){
  return <div className="field"><label>{label}: <b>{value} {unit}</b></label><input aria-label={label} type="range" value={value} min={min} max={max} step={step} onChange={e=>onChange(+e.target.value)}/></div>;
}

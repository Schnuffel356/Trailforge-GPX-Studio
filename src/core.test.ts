import {beforeEach,describe,expect,it} from 'vitest';
import 'fake-indexeddb/auto';
import sample from './fixtures/tour.gpx?raw';
import {parseGPX,exportGPX} from './gpx';
import {DEFAULT_SETTINGS,emptyProject,uid,deepCopy,Project} from './types';
import {analyze,distance,outlierIndices,simplifyIndices,removeDuplicates} from './geo';
import {editPoint,deletePoints,splitTrack,reverseTrack,mergeTracks,interpolateTimes} from './edit';
import {History} from './history';
import {PointIndex} from './spatial';
import {validateProject} from './validation';
import {sectionTrack,insertPoint} from './edit';
import {getProjects,saveProject,loadProject,deleteProject} from './storage';
const fixture=():Project=>{
  const parsed=parseGPX(sample,'tour.gpx');
  return {...emptyProject(),name:'Gravelrunde',tracks:parsed.tracks,waypoints:parsed.waypoints,metadata:parsed.metadata,namespaceAttrs:parsed.namespaceAttrs};
};
describe('GPX-Import und Export',()=>{
  it('liest Track, Route, Wegpunkt, Metadaten und zwei Segmente',()=>{
    const p=fixture();
    expect(p.tracks).toHaveLength(2);expect(p.tracks[0].segments).toHaveLength(2);
    expect(p.tracks[0].segments.flat()).toHaveLength(8);expect(p.tracks[1].kind).toBe('route');
    expect(p.waypoints).toHaveLength(1);expect(p.waypoints[0].name).toBe('Startpunkt');
    expect(p.tracks[0].segments[0][0].extensions).toContain('TrackPointExtension');
  });
  it('erhält Koordinaten, Zeiten, Höhen, Tracksegmente und Garmin-Erweiterung im Roundtrip',()=>{
    const p=fixture(),xml=exportGPX(p),parsed=parseGPX(xml,'roundtrip.gpx');
    expect(parsed.tracks).toHaveLength(2);expect(parsed.tracks[0].segments).toHaveLength(2);
    expect(parsed.tracks[0].segments[0][0].ele).toBe(245);
    expect(parsed.tracks[0].segments[0][0].time).toBe('2026-10-18T09:00:00Z');
    expect(parsed.tracks[0].segments[0][0].extensions).toContain('gpxtpx:hr');
    expect(parsed.waypoints[0].desc).toBe('Treffpunkt');
  });
  it('weist ungültiges XML und ungültige Koordinaten zurück',()=>{
    expect(()=>parseGPX('<gpx><trk>','broken.gpx')).toThrow();
    expect(()=>parseGPX('<gpx><wpt lat="120" lon="7"/></gpx>')).toThrow();
  });
  it('exportiert nur den gewählten Track, behält Wegpunkte',()=>{
    const p=fixture(),out=parseGPX(exportGPX(p,[p.tracks[0].id]));
    expect(out.tracks).toHaveLength(1);expect(out.waypoints).toHaveLength(1);
  });
});
describe('Trackbearbeitung und Statistik',()=>{
  it('berechnet Distanz und bereinigte Höhenmeter',()=>{
    const t=fixture().tracks[0],a=analyze(t,DEFAULT_SETTINGS).stats;
    expect(a.meters).toBeGreaterThan(2200);expect(a.meters).toBeLessThan(4000);
    expect(a.points).toBe(8);expect(a.gain).toBe(25);expect(a.loss).toBe(24);
    expect(a.duration).toBe(600);expect(a.avgSpeed).toBeGreaterThan(0);
  });
  it('verschiebt, fügt ein und löscht GPS-Punkte',()=>{
    let p=fixture(),t=p.tracks[0],point=t.segments[0][1];
    p=editPoint(p,t.id,point.id,{lat:49.5,lon:7.9});expect(p.tracks[0].segments[0][1].lat).toBe(49.5);
    const inserted={id:uid(),lat:49.45,lon:7.8};
    p.tracks[0].segments[0].splice(2,0,inserted);expect(p.tracks[0].segments[0]).toHaveLength(5);
    p=deletePoints(p,t.id,[inserted.id]);expect(p.tracks[0].segments[0]).toHaveLength(4);
  });
  it('teilt einen Track und verbindet seine Teile wieder',()=>{
    const p=fixture(),t=p.tracks[0],selected=t.segments[0][2].id;
    const split=splitTrack(p,t.id,selected);
    expect(split.tracks).toHaveLength(3);
    expect(split.tracks[0].segments.flat().length).toBe(3);
    expect(split.tracks[1].segments.flat().length).toBe(6);
    const merged=mergeTracks(split,[split.tracks[0].id,split.tracks[1].id]);
    expect(merged.tracks).toHaveLength(2);
    expect(merged.tracks.at(-1)?.segments.length).toBe(3);
  });
  it('kehrt den Track um, ohne Zeitstempel zu verändern',()=>{
    const p=fixture(),t=p.tracks[0],last=t.segments.at(-1)!.at(-1)!;
    const out=reverseTrack(p,t.id).tracks[0];
    expect(out.segments[0][0].lat).toBe(last.lat);expect(out.segments[0][0].time).toBe(last.time);
  });
  it('vereinfacht und entfernt Duplikate, hält Endpunkte fest',()=>{
    const t=fixture().tracks[0],points=t.segments[0];
    const reduced=simplifyIndices(points,200);
    expect(reduced[0]).toBe(0);expect(reduced.at(-1)).toBe(3);
    expect(removeDuplicates([points[0],{...points[0],id:uid()},points[1]],1)).toHaveLength(2);
  });
  it('interpoliert fehlende Zeitstempel mit Kennzeichnung',()=>{
    const pts=deepCopy(fixture().tracks[0].segments[0]);delete pts[1].time;
    const out=interpolateTimes(pts);expect(out[1].estimatedTime).toBe(true);
    expect(Date.parse(out[1].time!)).toBeGreaterThan(Date.parse(out[0].time!));
  });
  it('führt tatsächliche Undo-/Redo-Übergänge aus und verwirft den Redo-Zweig',()=>{
    const original=fixture(),history=new History<Project>();
    history.push(original);
    const changed=editPoint(original,original.tracks[0].id,original.tracks[0].segments[0][0].id,{lat:50});
    const restored=history.undo(changed)!;
    expect(restored.tracks[0].segments[0][0].lat).toBe(49.4441);
    expect(history.redo(restored)?.tracks[0].segments[0][0].lat).toBe(50);
    history.undo(changed);history.push(restored);expect(history.redo(restored)).toBeUndefined();
  });
});
describe('Lokale Projekte',()=>{
  it('speichert, lädt und löscht mit IndexedDB',async()=>{
    const p=fixture();await saveProject(p);
    expect((await loadProject(p.id))?.tracks).toHaveLength(2);
    expect((await getProjects()).some(t=>t.id===p.id)).toBe(true);
    await deleteProject(p.id);expect(await loadProject(p.id)).toBeUndefined();
  });
});

describe('Datenintegrität und große Tracks',()=>{
  it('zählt kleine stetige Anstiege trotz Höhenfilter',()=>{
    const t=fixture().tracks[0];t.segments=[[0,1,2,3,4,5,6].map((i)=>({id:String(i),lat:49+i*.001,lon:7,ele:100+i}))];
    expect(analyze(t,DEFAULT_SETTINGS).stats.gain).toBe(6);
  });
  it('kennzeichnet Höhen und Zeiten ohne Messwerte als nicht verfügbar',()=>{
    const t=fixture().tracks[0];t.segments=t.segments.map(s=>s.map(p=>({...p,ele:undefined,time:undefined})));
    const st=analyze(t,DEFAULT_SETTINGS).stats;expect(st.elevationAvailable).toBe(false);expect(st.minEle).toBeUndefined();expect(st.duration).toBeUndefined();expect(st.maxGrade).toBeUndefined();
  });
  it('addiert keine Distanz zwischen getrennten Segmenten',()=>{
    const t=fixture().tracks[0];t.segments=[[{id:'a',lat:0,lon:0}],[{id:'b',lat:80,lon:80}]];
    expect(analyze(t,DEFAULT_SETTINGS).stats.meters).toBe(0);
  });
  it('gibt für rückwärts laufende Zeitstempel keine Dauer aus',()=>{
    const p=fixture(),t=p.tracks[0];expect(analyze(reverseTrack(p,t.id).tracks[0],DEFAULT_SETTINGS).stats.duration).toBeUndefined();
  });
  it('behält Abschnittsgrenzen und fügt Punkte ohne erfundene Messwerte ein',()=>{
    const p=fixture(),t=p.tracks[0],ids=t.segments.flat().slice(2,6).map(p=>p.id);
    expect(sectionTrack(t,ids).segments).toHaveLength(2);
    const added=insertPoint(p,t.id,0,1,{id:'new',lat:49,lon:7});
    expect(added.tracks[0].segments[0][1].time).toBeUndefined();expect(added.tracks[0].segments[0][1].ele).toBeUndefined();
  });
  it('erhält Route-Erweiterungen in GPX-konformer Reihenfolge',()=>{
    const p=fixture(),route=p.tracks[1];route.extensions='<extensions xmlns="http://www.topografix.com/GPX/1/1"><test xmlns="urn:test">x</test></extensions>';
    const doc=new DOMParser().parseFromString(exportGPX(p),'application/xml');const rte=doc.querySelector('rte')!;
    expect(rte.lastElementChild?.localName).toBe('extensions');
  });
  it('erhält zusätzliche GPX-Punktdaten und Segment-Erweiterungen',()=>{
    const xml='<gpx xmlns="http://www.topografix.com/GPX/1/1" version="1.1"><trk><trkseg><trkpt lat="49" lon="7"><sat>9</sat><hdop>1.2</hdop></trkpt><extensions><test xmlns="urn:test">abc</test></extensions></trkseg></trk></gpx>';
    const p={...emptyProject(),...parseGPX(xml)};const out=exportGPX(p);expect(out).toContain('<sat>9</sat>');expect(out).toContain('abc');expect(parseGPX(out).tracks[0].segmentExtensions?.[0]).toContain('abc');
  });
  it('weist ungültige Sicherungsdateien und Zeitstempel zurück',()=>{
    expect(()=>validateProject({tracks:[],waypoints:[]})).toThrow();const p=fixture();p.tracks[0].segments[0][0].time='keine Zeit';expect(()=>exportGPX(p)).toThrow();
    expect(()=>parseGPX('<gpx><wpt lat="49" lon="7"><time>morgen</time></wpt></gpx>')).toThrow();
  });
  it('findet den richtigen Punkt in einem räumlichen Index mit 50.000 Punkten',()=>{
    const points=Array.from({length:50000},(_,i)=>({id:String(i),lat:49+i*.00001,lon:7+i*.00001}));
    const index=new PointIndex(points);expect(index.nearest({lat:points[31415].lat+.000001,lon:points[31415].lon})?.id).toBe('31415');
  });
});

describe('Export und Segmentdetails',()=>{
  it('schreibt Routen vor Tracks entsprechend GPX 1.1',()=>{
    const doc=new DOMParser().parseFromString(exportGPX(fixture()),'application/xml');
    expect(Array.from(doc.documentElement.children).map(n=>n.localName)).toEqual(['metadata','wpt','rte','trk']);
  });
  it('erhält die Kennzeichnung geschätzter Zeitstempel im GPX-Roundtrip',()=>{
    const p=fixture();p.tracks[0].segments[0][1].estimatedTime=true;
    expect(parseGPX(exportGPX(p)).tracks[0].segments[0][1].estimatedTime).toBe(true);
    p.tracks[0].segments[0][1].estimatedTime=false;
    expect(parseGPX(exportGPX(p)).tracks[0].segments[0][1].estimatedTime).toBe(false);
  });
  it('behält Segmenterweiterungen beim Löschen des ersten Segments zugeordnet',()=>{
    const p=fixture(),t=p.tracks[0];t.segmentExtensions=['first','second'];
    const out=deletePoints(p,t.id,t.segments[0].map(p=>p.id));
    expect(out.tracks[0].segmentExtensions).toEqual(['second']);
  });
  it('analysiert 50.001 Punkte ohne Veränderung der Originaldaten',()=>{
    const t=fixture().tracks[0];t.segments=[Array.from({length:50001},(_,i)=>({id:String(i),lat:49+i*.000001,lon:7,ele:100+i*.001}))];
    const result=analyze(t,DEFAULT_SETTINGS);expect(result.samples).toHaveLength(50001);expect(result.stats.meters).toBeGreaterThan(5500);
    expect(t.segments[0][50000].ele).toBe(150);expect(result.stats.gain).toBeGreaterThan(45);
  });
});

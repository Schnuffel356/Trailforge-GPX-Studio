import {describe,it,expect} from 'vitest';
import {optimizeTrack,OptimizeOptions} from './optimize';
import {GPSPoint,GPXTrack,emptyProject} from './types';
import {distance} from './geo';
import {exportGPX,parseGPX} from './gpx';
import {directionMarks} from './TrackOverlay';
const DEG=111195.0802335329;
const point=(x:number,y=0,i=0):GPSPoint=>({id:'p'+i,lat:y/DEG,lon:x/DEG});
const track=(points:GPSPoint[][]):GPXTrack=>({id:'track',name:'Testtrack',color:'#ff653f',kind:'track',visible:true,segments:points});
const options:OptimizeOptions={minSpacing:10,maxSpacing:500,preserveShape:false,interpolateValues:true};
const straight=(length=1600,step=5)=>Array.from({length:Math.round(length/step)+1},(_,i)=>point(i*step,0,i));
const curve=()=>Array.from({length:91},(_,i)=>{const a=i*Math.PI/90;return point(30*Math.cos(a),30*Math.sin(a),i);});
describe('Krümmungsabhängige Trackoptimierung',()=>{
  it('setzt auf einer langen Geraden 500-m-Abstände mit unveränderten Endpunkten',()=>{
    const source=track([straight()]),result=optimizeTrack(source,options),pts=result.track.segments[0];
    expect(pts).toHaveLength(5);expect(pts[0]).toEqual(source.segments[0][0]);expect(pts.at(-1)).toEqual(source.segments[0].at(-1));
    for(let i=1;i<pts.length-1;i++)expect(distance(pts[i-1],pts[i])).toBeCloseTo(500,4);
    expect(distance(pts.at(-2)!,pts.at(-1)!)).toBeCloseTo(100,4);expect(result.maxDeviation).toBeLessThan(.001);
  });
  it('legt in engen Kurven deutlich mehr Punkte an und hält 10 m zwischen inneren Punkten ein',()=>{
    const result=optimizeTrack(track([curve()]),options),pts=result.track.segments[0];
    expect(pts.length).toBeGreaterThanOrEqual(8);
    for(let i=1;i<pts.length-1;i++){expect(distance(pts[i-1],pts[i])).toBeGreaterThanOrEqual(10-1e-6);expect(distance(pts[i-1],pts[i])).toBeLessThan(25);}
    expect(result.maxDeviation).toBeGreaterThan(0);expect(result.maxDeviation).toBeLessThan(3);
  });
  it('erhält im Exaktmodus sämtliche notwendigen Kurvenstützpunkte und ihre Messdaten',()=>{
    const source=track([curve().map((p,i)=>({...p,ele:100+i,time:new Date(Date.UTC(2026,0,1)+i*10000).toISOString(),extensions:'<extensions xmlns="http://www.topografix.com/GPX/1/1"><sensor xmlns="urn:test">x</sensor></extensions>'}))]);
    const result=optimizeTrack(source,{...options,preserveShape:true});
    for(const p of source.segments[0])expect(result.track.segments[0].find(q=>q.id===p.id)).toEqual(p);
    expect(result.maxDeviation).toBeLessThan(.000001);expect(result.shortGaps).toBeGreaterThan(0);
  });
  it('entfernt im Exaktmodus nur geometrisch redundante Punkte einer Geraden',()=>{
    const result=optimizeTrack(track([straight()]),{...options,preserveShape:true});
    expect(result.count).toBe(5);expect(result.maxDeviation).toBeLessThan(.000001);
  });
  it('erhält auch eine Umkehr an kollinearen Punkten im Exaktmodus',()=>{
    const source=track([[point(0,0,0),point(100,0,1),point(0,0,2)]]);
    const result=optimizeTrack(source,{...options,preserveShape:true});expect(result.track.segments[0].some(p=>p.id==='p1')).toBe(true);expect(result.maxDeviation).toBeLessThan(.000001);
  });
  it('wendet beide Abstandseinstellungen an',()=>{
    expect(optimizeTrack(track([straight()]),{...options,maxSpacing:800}).count).toBe(3);
    const dense=optimizeTrack(track([curve()]),{...options,minSpacing:5}),sparse=optimizeTrack(track([curve()]),{...options,minSpacing:20});expect(dense.count).toBeGreaterThan(sparse.count);
  });
  it('erhält Segmentgrenzen, Einzelpunkte, Metadaten und die Quelldaten unverändert',()=>{
    const source=track([straight(1000),[],[point(10000,0,1000)],straight(1000).map(p=>({...p,id:p.id+'-b',lat:.5}))]);source.segmentExtensions=['first',undefined,'third','fourth'];
    const before=structuredClone(source),result=optimizeTrack(source,options);expect(source).toEqual(before);expect(result.track.segments).toHaveLength(4);expect(result.track.segments[1]).toHaveLength(0);expect(result.track.segments[2]).toHaveLength(1);expect(result.track.segmentExtensions).toEqual(source.segmentExtensions);
  });
  it('behält kurze Segmentenden und kennzeichnet die Ausnahme',()=>{
    const source=track([[point(0,0,0),point(4,0,1)]]),out=optimizeTrack(source,options);expect(out.count).toBe(2);expect(out.endpointExceptions).toBe(1);expect(out.minGap).toBeCloseTo(4,5);
  });
  it('kommt mit identischen Positionen und einem leeren Track zurecht',()=>{
    expect(optimizeTrack(track([]),options).count).toBe(0);expect(optimizeTrack(track([[point(0,0,0),point(0,0,1)]]),options).count).toBe(2);
  });
  it('interpoliert nur vorhandene Werte und exportiert beide Schätzungskennzeichen',()=>{
    const source=track([[{...point(0,0,0),ele:100,time:'2026-01-01T00:00:00Z'},{...point(1000,0,1),ele:200,time:'2026-01-01T01:00:00Z'}]]);
    const out=optimizeTrack(source,options),p=out.track.segments[0][1];expect(p.ele).toBeCloseTo(150,5);expect(p.time).toBe('2026-01-01T00:30:00.000Z');expect(p.estimatedTime).toBe(true);expect(p.estimatedElevation).toBe(true);
    const parsed=parseGPX(exportGPX({...emptyProject(),tracks:[out.track]}));expect(parsed.tracks[0].segments[0][1].estimatedElevation).toBe(true);expect(parsed.tracks[0].segments[0][1].estimatedTime).toBe(true);
    delete source.segments[0][1].ele;delete source.segments[0][1].time;
    const missing=optimizeTrack(source,options).track.segments[0][1];expect(missing.ele).toBeUndefined();expect(missing.time).toBeUndefined();
  });
  it('fügt auf Wunsch keine geschätzten Höhen und Zeiten hinzu',()=>{
    const source=track([[{...point(0,0,0),ele:100,time:'2026-01-01T00:00:00Z'},{...point(1000,0,1),ele:200,time:'2026-01-01T01:00:00Z'}]]);
    const p=optimizeTrack(source,{...options,interpolateValues:false}).track.segments[0][1];expect(p.ele).toBeUndefined();expect(p.time).toBeUndefined();
  });
  it('weist ungültige Abstandsgrenzen zurück',()=>{
    for(const patch of [{minSpacing:0},{minSpacing:600},{maxSpacing:NaN},{maxSpacing:10001}])expect(()=>optimizeTrack(track([straight()]),{...options,...patch})).toThrow();
  });
  it('optimiert 50.001 Originalpunkte und hält die Endpositionen exakt fest',()=>{
    const source=track([straight(50000,1)]),out=optimizeTrack(source,options);expect(out.count).toBe(101);expect(out.track.segments[0][0]).toEqual(source.segments[0][0]);expect(out.track.segments[0].at(-1)).toEqual(source.segments[0].at(-1));
  });
});
describe('Richtungspfeile',()=>{
  it('verteilt Pfeile nach Bildschirmabstand statt nach Punktzahl',()=>{
    const dense=Array.from({length:501},(_,i)=>({x:i,y:0}));expect(directionMarks(dense)).toEqual(directionMarks([{x:0,y:0},{x:500,y:0}]));
    expect(directionMarks(dense)).toHaveLength(5);expect(directionMarks(dense).every(a=>a.angle===0)).toBe(true);
  });
  it('kehrt die Pfeile beim Umkehren der Strecke um und ignoriert Duplikate',()=>{
    expect(Math.abs(directionMarks([{x:500,y:0},{x:500,y:0},{x:0,y:0}])[0].angle)).toBeCloseTo(Math.PI);expect(directionMarks([{x:0,y:0},{x:0,y:0}])).toHaveLength(0);
  });
});
describe('Enge Abstandsgrenzen',()=>{
  it('hält auch gleiche Minimal- und Maximalwerte auf einer gebogenen Strecke ein',()=>{
    const pts=Array.from({length:361},(_,i)=>{const a=i*Math.PI/360;return point(500*Math.cos(a),500*Math.sin(a),i);});
    const out=optimizeTrack(track([pts]),{...options,minSpacing:100,maxSpacing:100}).track.segments[0];
    for(let i=1;i<out.length-1;i++)expect(distance(out[i-1],out[i])).toBeCloseTo(100,5);
    expect(out.length).toBeGreaterThan(12);
  });
});
describe('Pfeildarstellung bei hohem Zoom',()=>{
  it('berechnet auf sehr langen Strecken nur die im Ausschnitt sichtbaren Pfeile',()=>{
    const marks=directionMarks([{x:-100000000,y:50},{x:100000000,y:50}],110,{width:800,height:600});
    expect(marks.length).toBeGreaterThan(5);expect(marks.length).toBeLessThan(10);expect(marks.every(p=>p.x>=-15&&p.x<=815)).toBe(true);
  });
});

describe('Ausdünnen vorhandener Messpunkte',()=>{
  it('behält auf Geraden nur Originalpunkte mit ihren Messwerten',()=>{
    const original=straight().map((p,i)=>({...p,ele:i,extensions:'sensor-'+i}));
    const result=optimizeTrack(track([original]),{...options,originalOnly:true});
    expect(result.added).toBe(0);
    expect(result.track.segments[0]).toEqual([0,100,200,300,320].map(i=>original[i]));
  });
  it('lässt spärliche Messungen und Segmentgrenzen bestehen',()=>{
    const source=track([[point(0),point(1500)],[point(1800)]]);
    expect(optimizeTrack(source,{...options,originalOnly:true}).track.segments).toEqual(source.segments);
  });
  it('dünnt eine Haarnadel aus und begrenzt die geometrische Abweichung',()=>{
    const source=curve(),result=optimizeTrack(track([source]),{...options,originalOnly:true});
    expect(result.count).toBeLessThan(source.length);
    expect(result.maxDeviation).toBeLessThanOrEqual(options.minSpacing/5);
    for(const p of result.track.segments[0])expect(p).toEqual(source.find(q=>q.id===p.id));
    expect(optimizeTrack(track([source]),{...options,preserveShape:true,originalOnly:true}).track.segments[0]).toEqual(source);
  });
});

describe('Automatische Optimierung',()=>{
  const mixed={...options,automatic:true};
  it('entfernt Punkte in einer dichten Kurve und ergänzt dieselbe Aufzeichnung auf einer langen Geraden',()=>{
    const bend=curve();
    const end=point(-2050,0,1200);
    const source=track([[...bend,end]]);
    const before=structuredClone(source);
    const result=optimizeTrack(source,mixed);
    expect(result.added).toBeGreaterThan(0);
    expect(result.retained).toBeLessThan(result.originalCount);
    expect(result.count).toBe(result.retained+result.added);
    expect(result.maxDeviation).toBeLessThanOrEqual(2);
    expect(result.maxGap).toBeLessThanOrEqual(500.0001);
    expect(source).toEqual(before);
    expect(result.track.segments[0].at(-1)).toEqual(end);
  });
  it('bewahrt kurze dünne Abschnitte, trennt Segmente und interpoliert neue Messwerte nur auf Wunsch',()=>{
    const line=[{...point(0,0,0),time:'2026-01-01T00:00:00Z',ele:10},{...point(1500,0,1),time:'2026-01-01T01:00:00Z',ele:40}];
    const source=track([line,[point(3000,0,3),point(3300,0,4)]]);
    const out=optimizeTrack(source,mixed);
    expect(out.track.segments[0]).toHaveLength(4);
    expect(out.track.segments[0][1]).toMatchObject({estimatedTime:true,estimatedElevation:true});
    expect(out.track.segments[1]).toEqual(source.segments[1]);
    expect(optimizeTrack(source,{...mixed,interpolateValues:false}).track.segments[0][1].time).toBeUndefined();
    expect(optimizeTrack(source,{...mixed,interpolateValues:false}).track.segments[0][1].ele).toBeUndefined();
  });
  it('nutzt auf dichten Geraden Originalpunkte ohne künstliche Doppelung am Abstandsgrenzwert',()=>{
    const points=Array.from({length:211},(_,i)=>point(i*7,0,i));
    const out=optimizeTrack(track([points]),mixed);
    expect(out.added).toBe(0);
    expect(out.minGap).toBeGreaterThan(450);
    expect(out.maxGap).toBeLessThanOrEqual(500.0001);
  });
});

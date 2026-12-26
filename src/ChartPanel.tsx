import {tr} from './i18n';
import {useMemo,useState,useEffect} from 'react';
import {Area,AreaChart,Brush,CartesianGrid,Line,LineChart,ReferenceArea,ReferenceLine,ResponsiveContainer,Tooltip,XAxis,YAxis} from 'recharts';
import {Activity,ChevronDown,Mountain,TrendingUp} from 'lucide-react';
import {AppSettings,GPXTrack,ProfileType} from './types';
import {sectionTrack} from './edit';
import {analyze,formatDuration,Sample} from './geo';

type Props={track?:GPXTrack;settings:AppSettings;profile:ProfileType;setProfile:(p:ProfileType)=>void;
  selectedId:string|null;hover:(id:string|null)=>void;select:(id:string)=>void;
  range:[number,number]|null;setRange:(r:[number,number]|null)=>void;collapse:()=>void;};
const round=(v:number)=>Math.round(v*10)/10;
export function ChartPanel({track,settings,profile,setProfile,selectedId,hover,select,range,setRange,collapse}:Props){
const profiles:{key:ProfileType;label:string}[]=[
  {key:'elevation',label:tr("Höhenprofil")},{key:'speed',label:tr("Geschwindigkeit")},
  {key:'grade',label:tr("Steigung")},{key:'speedTime',label:tr("Tempo / Zeit")},{key:'elevationTime',label:tr("Höhe / Zeit")}];
  const [zoom,setZoom]=useState<[number,number]|null>(null);useEffect(()=>setZoom(null),[track?.segments,profile]);
  const analysis=useMemo(()=>track?analyze(track,settings):null,[track,settings]);
  const data=useMemo(()=>{
    if(!analysis)return [];
    const all=analysis.samples,step=Math.max(1,Math.ceil(all.length/1000));
    return all.map((s,i)=>({s,i})).filter(({s,i})=>i%step===0||i===all.length-1||s.index===0||all[i+1]?.seg!==s.seg).map(({s,i})=>({
      index:i,seg:s.seg,id:s.point.id,dist:s.dist/(settings.distanceUnit==='mi'?1609.344:1000),
      ele:s.ele===undefined?null:round(s.ele*(settings.elevationUnit==='ft'?3.28084:1)),
      speed:s.speed===undefined?null:round(s.speed*(settings.speedUnit==='mph'?.621371:1)),
      grade:s.grade===undefined?null:round(s.grade),time:s.time,seconds:s.time!==undefined&&all[0].time!==undefined?(s.time-all[0].time)/60000:null
    })).flatMap((row,i,rows)=>i>0&&row.seg!==rows[i-1].seg?[{...row,id:'',ele:null,speed:null,grade:null},row]:[row]);
  },[analysis,settings.distanceUnit,settings.elevationUnit,settings.speedUnit]);
  const xTime=profile==='speedTime'||profile==='elevationTime',xKey=xTime?'seconds':'dist';
  const yKey=profile==='elevation'||profile==='elevationTime'?'ele':profile==='grade'?'grade':'speed';
  const yUnit=yKey==='ele'?(settings.elevationUnit==='ft'?'ft':'m'):yKey==='speed'?(settings.speedUnit==='mph'?'mph':'km/h'):'%';
  const label=profiles.find(x=>x.key===profile)?.label;
  const selected=analysis?.samples.find(s=>s.point.id===selectedId);
  const selectedX=selected?(xTime?(selected.time&&analysis?.samples[0]?.time?(selected.time-analysis.samples[0].time)/60000:null):selected.dist/(settings.distanceUnit==='mi'?1609.344:1000)):null;
  const rangeX=range&&analysis?range.map(i=>{
    const s=analysis.samples[Math.min(i,analysis.samples.length-1)];
    return xTime?(s?.time&&analysis.samples[0]?.time?(s.time-analysis.samples[0].time)/60000:0):s?.dist/(settings.distanceUnit==='mi'?1609.344:1000);
  }):null;
  const section=range&&analysis?(()=>{
    const samples=analysis.samples.slice(range[0],range[1]+1);if(samples.length<2)return null;
    const segment=analyze(sectionTrack(track!,samples.map(s=>s.point.id)),settings).stats;
    return segment;
  })():null;
  const hasTime=analysis?.stats.duration!==undefined;
  return <div className="chart-shell">
    <div className="chart-header">
      <div className="chart-heading"><span className="chart-heading-icon"><Activity size={16}/></span><b>{tr("Streckenanalyse")}</b><span className="minor-text">/ {track?.name||tr("Kein Track gewählt")}</span></div>
      <div className="chart-controls">
        {zoom&&<button className="text-button" onClick={()=>{setZoom(null);setRange(null);}}>{tr("Zoom zurücksetzen")}</button>}
        <select value={profile} onChange={e=>setProfile(e.target.value as ProfileType)} aria-label={tr("Diagrammart")}>
          {profiles.map(p=><option key={p.key} value={p.key}>{p.label}</option>)}
        </select>
        <button className="icon-btn" onClick={collapse} title={tr("Analyse einklappen")}><ChevronDown size={18}/></button>
      </div>
    </div>
    {!track?<div className="chart-empty"><Mountain size={23}/><span>{tr("Importiere einen GPX-Track, um sein Profil zu analysieren.")}</span></div>:
      <div className="chart-body">
        <div className="chart-area">
          <div className="chart-axis-label">{label} <span>({yUnit})</span></div>
          {(xTime&&!hasTime)?<div className="chart-empty">{tr("Für diese Ansicht sind vollständige, chronologische Zeitstempel erforderlich.")}</div>:
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data} margin={{top:7,right:18,bottom:2,left:-22}}
              onMouseMove={state=>{const i=state.activeTooltipIndex;const d=i===undefined?undefined:data[Number(i)];hover(d?.id||null);}}
              onMouseLeave={()=>hover(null)}
              onClick={state=>{const i=state.activeTooltipIndex;const d=i===undefined?undefined:data[Number(i)];if(d?.id)select(d.id);}}>
              <defs><linearGradient id="profile-fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#e77a57" stopOpacity=".25"/><stop offset="100%" stopColor="#e77a57" stopOpacity=".015"/></linearGradient></defs>
              <CartesianGrid stroke="var(--line)" strokeDasharray="3 5" vertical={false} opacity={.5}/>
              <XAxis dataKey={xKey} type="number" domain={['dataMin','dataMax']} tick={{fontSize:10,fill:'var(--muted)'}} axisLine={false} tickLine={false}
                tickFormatter={n=>String(round(n))} allowDuplicatedCategory={false}/>
              <YAxis tick={{fontSize:10,fill:'var(--muted)'}} axisLine={false} tickLine={false} width={48} domain={['auto','auto']}/>
              <Tooltip cursor={{stroke:'#ed7752',strokeDasharray:'3 3'}} content={({active,payload})=>{
                if(!active||!payload?.length)return null;
                const row=payload[0].payload;
                return <div className="profile-tooltip"><b>{row[yKey]??'—'} {yUnit}</b><span>{round(row.dist)} {settings.distanceUnit} {tr("· Punkt")} {row.index+1}</span></div>;
              }}/>
              <Area type="linear" dataKey={yKey} stroke="#e7764f" strokeWidth={2.2} fill="url(#profile-fill)"
                dot={false} activeDot={{r:4,fill:'#e7764f',stroke:'#fff',strokeWidth:2}} connectNulls={false} isAnimationActive={false}/>
              {selectedX!==null&&<ReferenceLine x={selectedX} stroke="#0d9488" strokeDasharray="3 3"/>}
              {rangeX&&<ReferenceArea x1={rangeX[0]} x2={rangeX[1]} fill="#0d9488" fillOpacity={.12} strokeOpacity={0}/>}
              <Brush startIndex={zoom?.[0]??0} endIndex={zoom?.[1]??Math.max(0,data.length-1)} dataKey={xKey} height={19} stroke="#c5a58b" travellerWidth={8} fill="var(--soft)"
                onChange={r=>{if(!r||r.startIndex===undefined||r.endIndex===undefined)return;
                  setZoom([r.startIndex,r.endIndex]);const a=data[r.startIndex],b=data[r.endIndex];if(a&&b&&a.index!==b.index)setRange([a.index,b.index]);}}/>
            </AreaChart>
          </ResponsiveContainer>}
        </div>
        <div className="chart-side">
          <div className="chart-side-label"><TrendingUp size={14}/> {tr("ABSCHNITT")}</div>
          {section?<><div className="section-length">{(section.meters/(settings.distanceUnit==='mi'?1609.344:1000)).toFixed(2)} <small>{settings.distanceUnit}</small></div>
            <div className="section-line"><span>{tr("Aufstieg")}</span><b>{section.elevationAvailable?'+'+Math.round(section.gain*(settings.elevationUnit==='ft'?3.28084:1)):'—'} {settings.elevationUnit}</b></div>
            <div className="section-line"><span>{tr("Abstieg")}</span><b>{section.elevationAvailable?'−'+Math.round(section.loss*(settings.elevationUnit==='ft'?3.28084:1)):'—'} {settings.elevationUnit}</b></div>
            <div className="section-line"><span>{tr("Ø Steigung")}</span><b>{section.avgGrade?.toFixed(1)??'—'} %</b></div>
            <div className="section-line"><span>{tr("Ø Tempo")}</span><b>{section.avgSpeed===undefined?'—':(section.avgSpeed*(settings.speedUnit==='mph'?.621371:1)).toFixed(1)+' '+(settings.speedUnit==='mph'?'mph':'km/h')}</b></div>
            <div className="section-line"><span>{tr("Dauer")}</span><b>{formatDuration(section.duration)}</b></div>
            <button className="text-button" onClick={()=>{setRange(null);setZoom(null);}}>{tr("Auswahl aufheben")}</button>
          </>:<><p className="side-explainer">{tr("Ziehe die Griffe unten am Diagramm, um einen Abschnitt zu untersuchen.")}</p>
            <div className="chart-tip">{tr("Klicke auf das Profil, um den passenden GPS-Punkt auf der Karte auszuwählen.")}</div></>}
        </div>
      </div>}
  </div>;
}

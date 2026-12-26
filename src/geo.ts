import {GPSPoint,GPXTrack,AppSettings} from './types';
import {distance as turfDistance} from '@turf/turf';
const RAD=Math.PI/180;
export function distance(a:GPSPoint,b:GPSPoint){return turfDistance([a.lon,a.lat],[b.lon,b.lat],{units:'meters'});}
export interface Sample {
  point:GPSPoint; dist:number; ele?:number; speed?:number; grade?:number;
  time?:number; seg:number; index:number;
}
export interface Stats {
  meters:number; points:number; elevationAvailable:boolean; minEle?:number; maxEle?:number; gain:number; loss:number;
  duration?:number; moving?:number; stopped?:number; avgSpeed?:number; movingSpeed?:number; maxSpeed?:number;
  avgGrade?:number; maxGrade?:number; uphill:number; downhill:number; flat:number;
}
export function analyze(track:GPXTrack,settings:Pick<AppSettings,'elevationFilter'|'movingThreshold'|'gradeWindow'>):{stats:Stats,samples:Sample[]}{
  const samples:Sample[]=[],stats:Stats={meters:0,points:0,gain:0,loss:0,uphill:0,downhill:0,flat:0,elevationAvailable:false};
  let movingMeters=0,moving=0,maxSpeed=0,pairElapsed=0,gradeSum=0,gradeLength=0,maxGrade=0;
  let allTimes=true,previousTime:number|undefined,firstTime:number|undefined,lastTime:number|undefined;
  for(let s=0;s<track.segments.length;s++){
    const seg=track.segments[s];let previous:GPSPoint|undefined,anchor:number|undefined;
    const local:Sample[]=[];let windowStart=0;
    for(let i=0;i<seg.length;i++){
      const p=seg[i],t=p.time?Date.parse(p.time):NaN;
      if(!Number.isFinite(t))allTimes=false;
      else{if(previousTime!==undefined&&t<previousTime)allTimes=false;firstTime??=t;lastTime=t;previousTime=t;}
      const sm:Sample={point:p,dist:stats.meters,ele:p.ele,time:Number.isFinite(t)?t:undefined,seg:s,index:i};stats.points++;
      if(p.ele!==undefined){stats.minEle=Math.min(stats.minEle??Infinity,p.ele);stats.maxEle=Math.max(stats.maxEle??-Infinity,p.ele);}
      if(previous){
        const d=distance(previous,p);stats.meters+=d;sm.dist=stats.meters;
        if(p.ele!==undefined&&previous.ele!==undefined){
          stats.elevationAvailable=true;
          anchor??=previous.ele;
          const filteredDiff=p.ele-anchor;
          if(Math.abs(filteredDiff)>=settings.elevationFilter){if(filteredDiff>0)stats.gain+=filteredDiff;else stats.loss-=filteredDiff;anchor=p.ele;}
          const diff=p.ele-previous.ele;
          if(d>=1){const grade=diff/d*100;gradeSum+=diff;gradeLength+=d;
            if(grade>1.5)stats.uphill+=d;else if(grade< -1.5)stats.downhill+=d;else stats.flat+=d;}
        }else anchor=undefined;
        const prevTime=previous.time?Date.parse(previous.time):NaN,dt=(t-prevTime)/1000;
        if(Number.isFinite(dt)&&dt<=0&&d>0)allTimes=false;
        if(Number.isFinite(dt)&&dt>0){const speed=d/dt*3.6;sm.speed=speed;maxSpeed=Math.max(maxSpeed,speed);pairElapsed+=dt;
          if(speed>=settings.movingThreshold){moving+=dt;movingMeters+=d;}}
      }
      local.push(sm);
      while(windowStart<i&&sm.dist-local[windowStart+1].dist>=settings.gradeWindow)windowStart++;
      const base=local[windowStart],length=sm.dist-base.dist;
      if(length>=settings.gradeWindow&&sm.ele!==undefined&&base.ele!==undefined){sm.grade=(sm.ele-base.ele)/length*100;maxGrade=Math.max(maxGrade,Math.abs(sm.grade));}
      samples.push(sm);previous=p;
    }
  }
  stats.avgGrade=gradeLength?gradeSum/gradeLength*100:undefined;
  stats.maxGrade=samples.some(s=>s.grade!==undefined)?maxGrade:undefined;
  if(stats.points>=2&&allTimes&&firstTime!==undefined&&lastTime!==undefined){
    stats.duration=(lastTime-firstTime)/1000;stats.moving=moving;stats.stopped=Math.max(0,pairElapsed-moving);
    stats.avgSpeed=stats.duration?stats.meters/stats.duration*3.6:undefined;
    stats.movingSpeed=moving?movingMeters/moving*3.6:undefined;stats.maxSpeed=maxSpeed;
  }
  return {stats,samples};
}
export function simplifyIndices(points:GPSPoint[],tolerance:number):number[]{
  if(points.length<3)return points.map((_,i)=>i);
  const keep=new Set<number>([0,points.length-1]),stack:[[number,number]]|[number,number][]=[[0,points.length-1]];
  while(stack.length){
    const [start,end]=stack.pop()!,a=points[start],b=points[end];
    const cos=Math.cos((a.lat+b.lat)*RAD/2);
    const ax=a.lon*111320*cos,ay=a.lat*111320,bx=b.lon*111320*cos,by=b.lat*111320;
    const dx=bx-ax,dy=by-ay,len=dx*dx+dy*dy;
    let max=-1,idx=-1;
    for(let i=start+1;i<end;i++){
      const px=points[i].lon*111320*cos,py=points[i].lat*111320;
      const t=len?Math.max(0,Math.min(1,((px-ax)*dx+(py-ay)*dy)/len)):0;
      const error=Math.hypot(px-ax-t*dx,py-ay-t*dy);
      if(error>max){max=error;idx=i;}
    }
    if(max>tolerance&&idx>start){keep.add(idx);stack.push([start,idx],[idx,end]);}
  }
  return [...keep].sort((a,b)=>a-b);
}
export function removeDuplicates(points:GPSPoint[],tolerance:number){
  if(!points.length)return points;
  const result=[points[0]];
  for(let i=1;i<points.length;i++){
    if(distance(result[result.length-1],points[i])>tolerance)result.push(points[i]);
  }
  return result;
}
export function outlierIndices(points:GPSPoint[],maxKmh:number,eleJump=50):number[]{
  const indices:number[]=[];
  for(let i=1;i<points.length-1;i++){
    const a=points[i-1],p=points[i],b=points[i+1],d1=distance(a,p),d2=distance(p,b),shortcut=distance(a,b);
    const dt=a.time&&p.time?(Date.parse(p.time)-Date.parse(a.time))/3600000:NaN;
    const speed=dt>0?d1/1000/dt:0;
    const elevationSpike=p.ele!==undefined&&a.ele!==undefined&&b.ele!==undefined&&Math.abs(p.ele-(a.ele+b.ele)/2)>eleJump;
    if((d1<0.5)||(speed>maxKmh)||(d1>100&&d2>100&&shortcut<(d1+d2)*0.3)||elevationSpike)indices.push(i);
  }
  return indices;
}
export function formatDuration(sec?:number){
  if(sec===undefined)return '—';
  const s=Math.round(sec),h=Math.floor(s/3600),m=Math.floor(s%3600/60);
  return h?`${h} h ${String(m).padStart(2,'0')} min`:`${m} min ${String(s%60).padStart(2,'0')} s`;
}

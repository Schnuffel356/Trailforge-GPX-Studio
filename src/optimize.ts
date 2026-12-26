import {tr} from './i18n';
import {GPSPoint,GPXTrack,deepCopy,uid} from './types';
import {distance} from './geo';

export interface OptimizeOptions {
  automatic?:boolean; originalOnly?:boolean; minSpacing:number; maxSpacing:number; preserveShape:boolean; interpolateValues:boolean;
}
export interface Optimization {
  track:GPXTrack; originalCount:number; count:number; added:number; retained:number;
  minGap?:number; maxGap?:number; shortGaps:number; endpointExceptions:number; maxDeviation:number;
}
const RAD=Math.PI/180, EARTH=6378137;
type XY={x:number;y:number};
const project=(p:GPSPoint):XY=>({x:p.lon*RAD*EARTH,y:Math.log(Math.tan(Math.PI/4+Math.max(-89.999999,Math.min(89.999999,p.lat))*RAD/2))*EARTH});
const inverse=(p:XY)=>({lat:(2*Math.atan(Math.exp(p.y/EARTH))-Math.PI/2)/RAD,lon:p.x/EARTH/RAD});
const lerp=(a:number,b:number,t:number)=>a+(b-a)*t;
const EPS=1e-7;
function chordDistance(p:XY,a:XY,b:XY){const dx=b.x-a.x,dy=b.y-a.y,l=dx*dx+dy*dy,t=l?Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/l)):0;return Math.hypot(p.x-lerp(a.x,b.x,t),p.y-lerp(a.y,b.y,t));}
// Work exclusively with source indices so retained measurements, IDs and extensions
// travel with the exact point recorded by the device.
function thinSegment(points: GPSPoint[], xy: XY[], cumulative: number[], spacingAt: (s:number)=>number,
  options: OptimizeOptions, output: Optimization): GPSPoint[] {
  const last = points.length - 1;
  const retained = new Set<number>([0, last]);
  let previous = 0;
  let density = 0;
  for (let i = 1; i <= last; i++) {
    if(options.automatic && cumulative[i]-cumulative[previous]>options.maxSpacing+1e-5 && i>previous+1){
      previous=i-1;
      retained.add(previous);
      density=0;
    }
    if(i===last)break;
    const length = cumulative[i] - cumulative[i-1];
    density += length / spacingAt((cumulative[i] + cumulative[i-1]) / 2);
    if (density < 1 - 1e-8 || distance(points[previous], points[i]) < options.minSpacing - 1e-6) continue;
    if (cumulative[last] - cumulative[i] < options.minSpacing) continue;
    retained.add(i);
    previous = i;
    density = 0;
  }

  // Refine intervals wherever removing a vertex would cut a corner too closely.
  const tolerance = options.preserveShape ? 1e-6 : options.minSpacing / 5;
  // A reversal on a straight line can lie on the chord yet change travel order.
  let previousDistinct = 0;
  for (let i=1; i<last; i++) {
    if (cumulative[i] === cumulative[previousDistinct]) continue;
    let next = i+1;
    while (next<last && cumulative[next]===cumulative[i]) next++;
    const dx = xy[i].x-xy[previousDistinct].x;
    const dy = xy[i].y-xy[previousDistinct].y;
    if (dx*(xy[next].x-xy[i].x)+dy*(xy[next].y-xy[i].y)<0) retained.add(i);
    previousDistinct = i;
  }
  const initial = [...retained].sort((a,b)=>a-b);
  const pending = initial.slice(1).map((end,i)=>[initial[i],end]);
  while (pending.length) {
    const [start,end] = pending.pop()!;
    let worst = 0;
    let corner = start;
    for (let i = start+1; i < end; i++) {
      const deviation = chordDistance(xy[i],xy[start],xy[end]) * Math.cos(points[i].lat*RAD);
      if (deviation > worst) { worst = deviation; corner = i; }
    }
    if (worst > tolerance) {
      retained.add(corner);
      pending.push([start,corner],[corner,end]);
    } else {
      output.maxDeviation = Math.max(output.maxDeviation,worst);
    }
  }
  const indices = [...retained].sort((a,b)=>a-b);
  for (let i=1; i<indices.length; i++) {
    const gap = distance(points[indices[i-1]],points[indices[i]]);
    output.minGap = Math.min(output.minGap ?? Infinity,gap);
    output.maxGap = Math.max(output.maxGap ?? 0,gap);
    if (gap < options.minSpacing-1e-5) {
      if (i===indices.length-1) output.endpointExceptions++;
      else output.shortGaps++;
    }
  }
  output.count += indices.length;
  output.retained += indices.length;
  return indices.map(i=>points[i]);
}

function intermediatePoint(a:GPSPoint,b:GPSPoint,fraction:number,position:XY,interpolate:boolean):GPSPoint {
  const coordinate=inverse(position);
  const point:GPSPoint={id:uid(),lat:coordinate.lat,lon:((coordinate.lon+180)%360+360)%360-180};
  if(!interpolate)return point;
  if(a.ele!==undefined && b.ele!==undefined){
    point.ele=lerp(a.ele,b.ele,fraction);
    point.estimatedElevation=true;
  }
  const start=Date.parse(a.time??''), end=Date.parse(b.time??'');
  if(Number.isFinite(start)&&end>start){
    point.time=new Date(lerp(start,end,fraction)).toISOString();
    point.estimatedTime=true;
  }
  return point;
}

// Build optional intermediate candidates only inside sparse original edges.
// Dense original intervals enter the same thinning pass without synthetic samples.
function optimizeMixedSegment(points:GPSPoint[],xy:XY[],cumulative:number[],target:(s:number)=>number,
  options:OptimizeOptions,output:Optimization):GPSPoint[] {
  const candidates=[points[0]], coordinates=[xy[0]], stations=[0];
  const generated=new Set<GPSPoint>();
  for(let i=1;i<points.length;i++){
    const start=cumulative[i-1],length=cumulative[i]-start;
    if(length>options.minSpacing){
      const cells=Math.ceil(length/Math.max(options.minSpacing/2,length/20000));
      const mass=[0];
      for(let cell=0;cell<cells;cell++){
        const middle=start+length*(cell+.5)/cells;
        mass.push(mass[cell]+length/cells/target(middle));
      }
      const totalMass=mass[cells];
      const pieces=Math.max(1,Math.floor(totalMass+1e-8),Math.ceil(length/options.maxSpacing-1e-8));
      let previous=0,cell=1;
      for(let piece=1;piece<=pieces;piece++){
        const requested=totalMass*piece/pieces;
        while(cell<cells && mass[cell]<requested)cell++;
        const fraction=piece===pieces?1:(cell-1+(requested-mass[cell-1])/(mass[cell]-mass[cell-1]))/cells;
        const fill=Math.max(1,Math.ceil((fraction-previous)*length/options.maxSpacing-1e-8));
        for(let j=1;j<=fill;j++){
          if(piece===pieces && j===fill)break;
          const f=lerp(previous,fraction,j/fill);
          const position={x:lerp(xy[i-1].x,xy[i].x,f),y:lerp(xy[i-1].y,xy[i].y,f)};
          const point=intermediatePoint(points[i-1],points[i],f,position,options.interpolateValues);
          candidates.push(point); coordinates.push(position); stations.push(start+length*f); generated.add(point);
        }
        previous=fraction;
      }
    }
    candidates.push(points[i]); coordinates.push(xy[i]); stations.push(cumulative[i]);
  }
  const selected=thinSegment(candidates,coordinates,stations,target,options,output);
  const added=selected.filter(point=>generated.has(point)).length;
  output.added+=added;
  output.retained-=added;
  return selected;
}

/** Resample along the original polyline. Only explicit spacing mode may cut corners. */
export function optimizeTrack(track:GPXTrack,options:OptimizeOptions):Optimization{
  const {minSpacing:min,maxSpacing:max,preserveShape,interpolateValues}=options;
  if(!Number.isFinite(min)||!Number.isFinite(max)||min<1||max<min||max>10000)throw Error(tr("Punktabstände müssen zwischen 1 und 10.000 m liegen; der größte Abstand darf nicht kleiner sein als der kleinste."));
  const out:Optimization={track:{...track,segments:[]},originalCount:0,count:0,added:0,retained:0,shortGaps:0,endpointExceptions:0,maxDeviation:0};
  for(const points of track.segments){
    out.originalCount+=points.length;
    if(points.length<2){out.track.segments.push(deepCopy(points));out.count+=points.length;out.retained+=points.length;continue;}
    const xy=points.map(project);
    // Unwrap longitudes for segments crossing the date line.
    for(let i=1;i<xy.length;i++){while(xy[i].x-xy[i-1].x>Math.PI*EARTH)xy[i].x-=2*Math.PI*EARTH;while(xy[i].x-xy[i-1].x< -Math.PI*EARTH)xy[i].x+=2*Math.PI*EARTH;}
    const cumulative=[0];for(let i=1;i<points.length;i++)cumulative.push(cumulative[i-1]+distance(points[i-1],points[i]));
    const total=cumulative.at(-1)!;
    if(total<EPS && !options.originalOnly && !options.automatic){out.track.segments.push(deepCopy(points));out.count+=points.length;out.retained+=points.length;out.shortGaps+=Math.max(0,points.length-2);out.endpointExceptions++;continue;}
    const locate=(s:number)=>{let lo=0,hi=cumulative.length-1;while(lo<hi){const mid=(lo+hi)>>1;if(cumulative[mid]<s)lo=mid+1;else hi=mid;}return lo;};
    const position=(s:number):XY=>{const b=locate(s);if(b===0)return xy[0];const a=b-1,t=(s-cumulative[a])/(cumulative[b]-cumulative[a]||1);return {x:lerp(xy[a].x,xy[b].x,t),y:lerp(xy[a].y,xy[b].y,t)};};
    const window=40;
    const target=(s:number)=>{
      const center=position(s),a=position(Math.max(0,s-window)),b=position(Math.min(total,s+window));
      const ux=center.x-a.x,uy=center.y-a.y,vx=b.x-center.x,vy=b.y-center.y;
      if(Math.hypot(ux,uy)<EPS||Math.hypot(vx,vy)<EPS)return max;
      const angle=Math.atan2(Math.abs(ux*vy-uy*vx),ux*vx+uy*vy);
      if(angle<=Math.PI/180)return max;
      // Straight portions use the large spacing; heading change tightens it smoothly.
      return Math.min(max,Math.max(min*1.01,max/(1+(angle/(Math.PI/18))**3)));
    };
    if(options.automatic){
      out.track.segments.push(optimizeMixedSegment(points,xy,cumulative,target,options,out));
      continue;
    }
    if(options.originalOnly){
      out.track.segments.push(thinSegment(points,xy,cumulative,target,options,out));
      continue;
    }
    const step=Math.max(Math.min(min/2,10),total/200000);
    const stations=new Set<number>([0,total]);
    for(let s=step;s<total;s+=step)stations.add(s);
    // Preserve local curvature evaluation around sharp corners, including sparse recordings.
    for(const s of cumulative){stations.add(s);stations.add(Math.max(0,s-window));stations.add(Math.min(total,s+window));}
    const ordered=[...stations].sort((a,b)=>a-b),samples=[0];let mass=0;
    for(let i=1;i<ordered.length;i++){
      let start=ordered[i-1];const end=ordered[i],spacing=target((start+end)/2);
      while(mass+(end-start)/spacing>=1-1e-12){const next=start+(1-mass)*spacing;if(next>samples.at(-1)!+EPS)samples.push(Math.min(total,next));start=next;mass=0;if(end-start<EPS)break;}
      mass+=(end-start)/spacing;
    }
    if(preserveShape){
      // A collinear vertex is redundant; every actual turn remains, including U-turns.
      let previous=0;
      for(let i=1;i<points.length-1;i++){
        if(cumulative[i]-cumulative[previous]<EPS)continue;
        let next=i+1;while(next<points.length-1&&cumulative[next]-cumulative[i]<EPS)next++;
        const a=xy[previous],b=xy[i],c=xy[next],cos=Math.cos(points[i].lat*RAD);
        const dot=(b.x-a.x)*(c.x-b.x)+(b.y-a.y)*(c.y-b.y);
        if(chordDistance(b,a,c)*cos>1e-6||dot<0){samples.push(cumulative[i]);previous=i;}
      }
    }
    samples.push(total);samples.sort((a,b)=>a-b);
    let positions=samples.filter((s,i)=>i===0||s-samples[i-1]>EPS);
    if(!preserveShape){
      const spaced=[positions[0]];
      for(let i=1;i<positions.length-1;i++){
        let s=positions[i];const last=spaced.at(-1)!;if(s<=last+EPS)continue;
        const from={id:'',...inverse(position(last))};
        const gap=(at:number)=>distance(from,{id:'',...inverse(position(at))});
        if(gap(s)<min-1e-7){
          // Advance slightly along the source rather than dropping every second curve point.
          let lo=0,hi=ordered.length-1;while(lo<hi){const mid=(lo+hi)>>1;if(ordered[mid]<=s)lo=mid+1;else hi=mid;}
          let left=s,found=false;
          for(let j=lo;j<ordered.length;j++){
            const right=ordered[j];if(gap(right)>=min){let a=left,b=right;for(let n=0;n<35;n++){const mid=(a+b)/2;if(gap(mid)<min)a=mid;else b=mid;}s=b;found=true;break;}left=right;
          }
          if(!found)break;
        }
        if(s<total-EPS)spaced.push(s);
      }
      spaced.push(total);positions=spaced;
    }
    const result:GPSPoint[]=positions.map(s=>{
      const b=locate(s);
      if(Math.abs(cumulative[b]-s)<EPS){out.retained++;return deepCopy(points[b]);}
      const a=Math.max(0,b-1),t=(s-cumulative[a])/(cumulative[b]-cumulative[a]);
      out.added++;
      return intermediatePoint(points[a],points[b],t,position(s),interpolateValues);
    });
    // Keep both original segment endpoints, including their measurements and extensions.
    result[0]=deepCopy(points[0]);result[result.length-1]=deepCopy(points.at(-1)!);
    for(let i=1;i<positions.length;i++){
      const gap=distance(result[i-1],result[i]);out.minGap=Math.min(out.minGap??Infinity,gap);out.maxGap=Math.max(out.maxGap??0,gap);
      if(gap<min-1e-5){if(i===positions.length-1)out.endpointExceptions++;else out.shortGaps++;}
    }
    let k=1;
    for(let i=0;i<points.length;i++){
      while(k<positions.length-1&&positions[k]<cumulative[i]-EPS)k++;
      const deviation=chordDistance(xy[i],position(positions[k-1]),position(positions[k]))*Math.cos(points[i].lat*RAD);
      out.maxDeviation=Math.max(out.maxDeviation,deviation);
    }
    out.track.segments.push(result);out.count+=result.length;
  }
  return out;
}

import L from 'leaflet';
import {GPSPoint,GPXTrack} from './types';
import {projectPoint} from './spatial';
type DrawPoint={point:GPSPoint;x:number;y:number};
type DrawTrack={track:GPXTrack;segments:DrawPoint[][]};
export type XY={x:number;y:number};
export interface DirectionMark extends XY {angle:number}
/** Place arrows by screen distance, so their density stays legible after zooming. */
export function directionMarks(points:XY[],spacing=110,bounds?:{width:number;height:number}):DirectionMark[]{
  const marks:DirectionMark[]=[];let travelled=0,next=spacing/2,total=0;
  for(let i=1;i<points.length;i++)total+=Math.hypot(points[i].x-points[i-1].x,points[i].y-points[i-1].y);
  if(total<25)return marks;if(total<next)next=total/2;
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i],length=Math.hypot(b.x-a.x,b.y-a.y);if(length<1e-9)continue;
    let low=0,high=1;
    if(bounds)for(const [v,d,min,max] of [[a.x,b.x-a.x,-15,bounds.width+15],[a.y,b.y-a.y,-15,bounds.height+15]]){
      if(Math.abs(d)<1e-12){if(v<min||v>max){low=1;high=0;break;}}
      else{const t1=(min-v)/d,t2=(max-v)/d;low=Math.max(low,Math.min(t1,t2));high=Math.min(high,Math.max(t1,t2));}
    }
    if(low<=high){let at=next+Math.max(0,Math.ceil((travelled+low*length-next)/spacing))*spacing;
      for(;at<=travelled+high*length;at+=spacing){const t=(at-travelled)/length;marks.push({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,angle:Math.atan2(b.y-a.y,b.x-a.x)});}}
    next+=Math.max(0,Math.floor((travelled+length-next)/spacing)+1)*spacing;
    travelled+=length;
  }return marks;
}
/** One canvas for every point; no per-point DOM nodes and no point sampling. */
export class TrackOverlay extends L.Layer {
  private map?:L.Map;private canvas?:HTMLCanvasElement;private rows:DrawTrack[]=[];
  private trackId:string|null=null;private selected=new Set<string>();private pointSize=7;private directions=true;
  onAdd(map:L.Map):this{
    this.map=map;this.canvas=L.DomUtil.create('canvas','track-points-canvas leaflet-zoom-hide');
    this.canvas.style.pointerEvents='none';this.canvas.setAttribute('aria-hidden','true');map.getPane('overlayPane')!.appendChild(this.canvas);
    this.draw();return this;
  }
  onRemove():this{this.canvas?.remove();this.canvas=undefined;this.map=undefined;return this;}
  getEvents(){return {moveend:this.draw,zoomend:this.draw,resize:this.draw,viewreset:this.draw};}
  setTracks(tracks:GPXTrack[]){
    this.rows=tracks.filter(t=>t.visible).map(track=>({track,segments:track.segments.map(seg=>seg.map(point=>{const p=projectPoint(point);return {point,x:p.x,y:p.y};}))}));this.draw();
  }
  setAppearance(trackId:string|null,ids:string[],pointSize:number,directions:boolean){this.trackId=trackId;this.selected=new Set(ids);this.pointSize=pointSize;this.directions=directions;this.draw();}
  private draw=()=>{
    const map=this.map,canvas=this.canvas;if(!map||!canvas)return;
    const size=map.getSize(),ratio=window.devicePixelRatio||1,topLeft=map.containerPointToLayerPoint([0,0]);
    L.DomUtil.setPosition(canvas,topLeft);canvas.style.width=size.x+'px';canvas.style.height=size.y+'px';canvas.width=Math.round(size.x*ratio);canvas.height=Math.round(size.y*ratio);
    const ctx=canvas.getContext('2d');if(!ctx)return;ctx.scale(ratio,ratio);
    const origin=map.getPixelOrigin().add(topLeft),scale=256*2**map.getZoom();let total=0,rendered=0,arrows=0;
    for(const row of this.rows){
      const active=row.track.id===this.trackId,radius=active?this.pointSize/2:Math.max(2,this.pointSize/2-.5);
      ctx.strokeStyle=row.track.color;ctx.fillStyle='#fff';ctx.lineWidth=active?1.7:1.1;ctx.beginPath();
      for(const segment of row.segments)for(const q of segment){total++;const x=q.x*scale-origin.x,y=q.y*scale-origin.y;if(x< -radius||y< -radius||x>size.x+radius||y>size.y+radius)continue;
        rendered++;ctx.moveTo(x+radius,y);ctx.arc(x,y,radius,0,Math.PI*2);}
      ctx.fill();ctx.stroke();
      if(this.directions)for(const segment of row.segments){
        const screen=segment.map(q=>({x:q.x*scale-origin.x,y:q.y*scale-origin.y}));
        for(const a of directionMarks(screen,110,{width:size.x,height:size.y})){if(a.x< -15||a.x>size.x+15||a.y< -15||a.y>size.y+15)continue;arrows++;
          ctx.save();ctx.translate(a.x,a.y);ctx.rotate(a.angle);ctx.beginPath();ctx.moveTo(8,0);ctx.lineTo(-5,-5);ctx.lineTo(-2,0);ctx.lineTo(-5,5);ctx.closePath();ctx.strokeStyle='#fff';ctx.lineWidth=3;ctx.lineJoin='round';ctx.stroke();ctx.fillStyle=row.track.color;ctx.fill();ctx.restore();}
      }
      // Selection stays visible above direction arrows, even in a dense recording.
      for(const segment of row.segments)for(const q of segment)if(active&&this.selected.has(q.point.id)){
        const x=q.x*scale-origin.x,y=q.y*scale-origin.y;if(x< -10||y< -10||x>size.x+10||y>size.y+10)continue;
        ctx.beginPath();ctx.arc(x,y,this.pointSize/2+1,0,Math.PI*2);ctx.fillStyle='#0d9488';ctx.fill();ctx.strokeStyle='#fff';ctx.lineWidth=2;ctx.stroke();
      }
    }
    canvas.dataset.totalPoints=String(total);canvas.dataset.renderedPoints=String(rendered);canvas.dataset.directionArrows=String(arrows);
  };
}

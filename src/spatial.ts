import {GPSPoint} from './types';
type Node={point:GPSPoint;x:number;y:number;axis:number;left?:Node;right?:Node};
export const projectPoint=(p:{lat:number;lon:number})=>{
  const sin=Math.sin(Math.max(-85.05112878,Math.min(85.05112878,p.lat))*Math.PI/180);
  return {x:(p.lon+180)/360,y:.5-Math.log((1+sin)/(1-sin))/(4*Math.PI)};
};
/** A balanced kd-tree in Web Mercator world coordinates. Zoom-independent. */
export class PointIndex{
  private root?:Node;
  constructor(points:GPSPoint[]){
    const build=(rows:Node[],depth:number):Node|undefined=>{
      if(!rows.length)return;const axis=depth%2;rows.sort((a,b)=>axis?a.y-b.y:a.x-b.x);const m=rows.length>>1;
      return {...rows[m],axis,left:build(rows.slice(0,m),depth+1),right:build(rows.slice(m+1),depth+1)};
    };
    this.root=build(points.map(point=>({...projectPoint(point),point,axis:0})),0);
  }
  nearest(p:{lat:number;lon:number}):GPSPoint|undefined{
    const q=projectPoint(p);let best=Infinity,result:GPSPoint|undefined;
    const visit=(n:Node|undefined)=>{if(!n)return;
      const d=(q.x-n.x)**2+(q.y-n.y)**2;if(d<best){best=d;result=n.point;}
      const delta=n.axis?q.y-n.y:q.x-n.x;
      visit(delta<0?n.left:n.right);if(delta*delta<=best)visit(delta<0?n.right:n.left);
    };visit(this.root);return result;
  }
}

'use strict';
// Project the two targets in camera space. Behind-camera points must not
// reverse their bearing when the homogeneous coordinate crosses zero.
let edgeItems=[];
function edgeVector(m,target){
  const t=m.transform,[lng,lat]=target,w=t.width,h=t.height,M=t._pixelMatrix3D;
  const merc=maplibregl.MercatorCoordinate.fromLngLat([lng,Math.max(-85,Math.min(85,lat))]);
  const x=merc.x*t.worldSize,y=merc.y*t.worldSize;
  const z=m.terrain&&inside(...target)?(m.queryTerrainElevation(target)??0):0;
  let dx,dy;
  if(M){
    const d=M[3]*x+M[7]*y+M[11]*z+M[15];
    dx=M[0]*x+M[4]*y+M[8]*z+M[12]-w*d/2;
    dy=M[1]*x+M[5]*y+M[9]*z+M[13]-h*d/2;
    if(d>0&&Math.abs(dx)<w*d/2&&Math.abs(dy)<h*d/2)return null;
    if(d<=0){
      const c=maplibregl.MercatorCoordinate.fromLngLat(t.center),a=t.bearing*Math.PI/180;
      const u=merc.x-c.x,v=merc.y-c.y;
      dx=u*Math.cos(a)+v*Math.sin(a);
      dy=(v*Math.cos(a)-u*Math.sin(a))*Math.cos(t.pitch*Math.PI/180)
    }
  }else{
    const p=m.project(target);
    dx=p.x-w/2;dy=p.y-h/2;
    if(Math.abs(dx)<w/2&&Math.abs(dy)<h/2)return null
  }
  if(!Number.isFinite(dx+dy)||Math.abs(dx)+Math.abs(dy)<1e-12)return null;
  return Math.atan2(dy,dx)
}
// Read control rectangles only on layout changes, not once per rendered frame.
let obstacles=null;
const blockers=[...document.querySelectorAll('#left>.bar,#right>.bar,aside,#north,#stats,#point,#fixbar,#sources,#scale')];
function placeEdge(a,w,h,occupied){
  const cx=w/2,cy=h/2,u=Math.cos(a),v=Math.sin(a);
  const xMax=Math.max(1,cx-26),yMax=Math.max(1,cy-26);
  const radius=Math.min(xMax/Math.max(1e-9,Math.abs(u)),yMax/Math.max(1e-9,Math.abs(v)));
  if(!obstacles)obstacles=blockers.map(b=>b.getBoundingClientRect()).filter(b=>b.width&&b.height);
  // Pick the closest parallel lane that clears the controls. Separate co-directed targets.
  for(let d=0;d<radius;d+=5){
    const x=Math.round(cx+(radius-d)*u),y=Math.round(cy+(radius-d)*v);
    if(occupied&&Math.hypot(x-occupied.x,y-occupied.y)<45)continue;
    if(obstacles.some(r=>x>=r.left-24&&x<=r.right+24&&y>=r.top-24&&y<=r.bottom+24))continue;
    return {x,y,angle:a}
  }
  return {x:Math.round(cx+radius*u),y:Math.round(cy+radius*v),angle:a}
}
const edgeObserver=new ResizeObserver(()=>{
  obstacles=null;
  if(map&&(selected||fix))updateEdges();
});
for(const b of blockers)edgeObserver.observe(b);
edgeObserver.observe(document.body);
window.addEventListener('resize',()=>{obstacles=null});
function updateEdges(){
  if(!map)return;
  const w=map.transform.width,h=map.transform.height;
  edgeItems=[];
  for(const [key,p] of [['pinEdge',selected],['gpsEdge',fix&&[fix.lon,fix.lat]]]){
    const el=$(key);
    const angle=p?edgeVector(map,p):null;
    if(angle===null){el.hidden=true;continue}
    const entry=placeEdge(angle,w,h,edgeItems[0]);
    const stale=key==='gpsEdge'&&fix.status==='stale';
    entry.color=key==='pinEdge'?'#d84d21':stale?'#63717a':'#1169d8';
    entry.key=key;
    edgeItems.push(entry);
    el.hidden=false;
    el.style.backgroundColor=entry.color;
    el.style.transform='translate3d('+entry.x+'px,'+entry.y+'px,0) translate(-50%,-50%) rotate('+angle+'rad)';
    el.title=key==='pinEdge'?'返回标记点':stale?'返回上次定位':'返回我的位置'
  }
}
function drawEdgeCapture(ctx,r){
  for(const e of edgeItems){
    ctx.save();ctx.scale(r,r);ctx.translate(e.x,e.y);ctx.rotate(e.angle);
    ctx.fillStyle=e.color;ctx.strokeStyle='#fff';ctx.lineWidth=2;ctx.beginPath();ctx.arc(0,0,19,0,2*Math.PI);ctx.fill();ctx.stroke();
    ctx.fillStyle='#fff';ctx.fill(new Path2D('M12 0L-9 -10L-5 0L-9 10Z'));ctx.restore()
  }
}
function goToEdge(p){
  if(!p||!map)return;
  if(!inside(...p))return notify('目标在地图包范围外');
  closePanels();setFollow(false);map.easeTo({center:p,duration:450})
}
$('pinEdge').onclick=()=>goToEdge(selected);
$('gpsEdge').onclick=()=>goToEdge(fix&&[fix.lon,fix.lat]);


'use strict';
// Cache by the full camera tuple. Clip-space W is the forward camera distance in pixels.
let fogState;
function fogParams(t,settings){
  const z=t.worldSize,lat=t.center.lat,p=t.pitch,h=t.cameraToCenterDistance;
  const on=settings.fog&&settings.three;
  if(fogState&&fogState.z===z&&fogState.lat===lat&&fogState.p===p&&fogState.h===h&&fogState.on===on)return fogState.value;
  const metres=40075016.686*Math.cos(lat*Math.PI/180)/z;
  const span=h*metres;
  const blend=Math.max(0,Math.min(1,(p-20)/48));
  const pitch=blend*blend*(3-2*blend);
  const value=new Float32Array(16);
  const depth=Math.hypot(span*1.21,6200);
  value[0]=metres/depth;value[1]=span*.96/depth;
  value[2]=on?pitch*.83:0;
  fogState={z,lat,p,h,on,value};
  return value;
}
globalThis.yanFogParams=t=>fogParams(t,pref);

// One cached range per sub-tile. Expand for bilinear support and skirts.
const ranges=new WeakMap();
globalThis.yanInvalidate=dem=>ranges.delete(dem);
globalThis.yanBounds=(source,id,factor)=>{
  const dem=source.dem,c=id.canonical,parent=source.tileID.canonical;
  let cache=ranges.get(dem);
  if(!cache){cache=new Map();ranges.set(dem,cache)}
  let range=cache.get(id.key);
  if(!range){
    const n=2**(c.z-parent.z),w=dem.dim/n;
    const x=(c.x-parent.x*n)*w,y=(c.y-parent.y*n)*w;
    let lo=Infinity,hi=-Infinity;
    for(let j=Math.max(-1,Math.floor(y)-1),b=Math.min(dem.dim+1,Math.ceil(y+w)+1);j<b;j++)
      for(let i=Math.max(-1,Math.floor(x)-1),r=Math.min(dem.dim+1,Math.ceil(x+w)+1);i<r;i++){
        const v=dem.get(i,j);if(v<lo)lo=v;if(v>hi)hi=v;
      }
    if(!Number.isFinite(lo)){
      lo=Math.min(lo,dem.min);hi=Math.max(hi,dem.max)
    }
    range=[lo-2,hi+2];cache.set(id.key,range)
  }
  return {minElevation:range[0]*factor,maxElevation:range[1]*factor}
};
function refreshComparison(){
  document.title='山里灵活 0.7.1 · '+archive.name;
  $('fog').checked=pref.fog;
  $('lightMode').value=pref.shade?pref.lightMode:'off';
}
function setupComparison(){
  const views=[
    {center:[115.8858265,39.981882],zoom:13.3,pitch:61,bearing:-14},
    {center:[115.880,40.0089],zoom:13.15,pitch:59,bearing:3},
    {center:[115.45423,40.03091],zoom:15.7,pitch:60,bearing:26}
  ];
  for(const b of document.querySelectorAll('[data-scene]'))b.onclick=()=>{
    if(!map)return;
    const view=views[Number(b.dataset.scene)];
    if(!inside(...view.center))return notify('当前地图不含此地点');
    closePanels();removePin();setFollow(false);
    if(!pref.three)dimension(true);
    map.stop();map.jumpTo(view);
  };
  $('fog').onchange=()=>{
    pref.fog=$('fog').checked;map.triggerRepaint();save();
  };
  $('lightMode').onchange=()=>{
    pref.shade=$('lightMode').value!=='off';
    if(pref.shade)pref.lightMode=$('lightMode').value;
    map.setPaintProperty('light','hillshade-exaggeration',lighting[pref.lightMode]);
    map.setLayoutProperty('light','visibility',pref.shade?'visible':'none');
    map.terrain?.tileManager.freeRtt();map.triggerRepaint();save();
  };
}

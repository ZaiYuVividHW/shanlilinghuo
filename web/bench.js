'use strict';
// The exact same harness runs on both builds. No capture or disk I/O in timed frames.
globalThis.YanBench=(()=>{
 const poses={
  pass:[115.88,40.0089,13.15,59,3],behind:[115.89,39.986,12.75,68,-14],
  far:[115.8858265,39.981882,11.85,67,-14],ridge:[115.8858265,39.981882,13.3,61,-14],
  near:[115.45423,40.03091,16.95,63,26],night:[115.8858265,39.981882,12.95,68,-14],
  arrows:[116.02447,39.90284,14,58,-21]};
 const camera=([x,y,zoom,pitch,bearing])=>({center:[x,y],zoom,pitch,bearing});
 const route=[
  ['orbit',poses.ridge,[115.8905,39.985,13.3,67,42]],
  ['zoom',[115.8858265,39.981882,12.15,60,-14],[115.8858265,39.981882,16.92,60,-14]],
  ['close',poses.near,[115.4556,40.03144,16.95,64,73]]
 ];

 let busy=false,cancel=false;
 function paint(fn){
  return new Promise((resolve,reject)=>{
   const m=map,timeout=setTimeout(()=>{m.off('render',finish);reject(Error('画面未响应，请保持地图在前台'))},9000);
   function finish(){
    clearTimeout(timeout);
    try{resolve(fn?.())}catch(e){reject(e)}
   }
   m.once('render',finish);m.triggerRepaint();
  })
 }
 async function settle(){
  const begin=performance.now();
  let stable=0;
  while(stable<3){
   await paint();
   stable=map.loaded()&&!ioStats.wait?stable+1:0;
   if(performance.now()-begin>10000)throw Error('地形加载超时');
  }
 }
 function capture(){
  return paint(()=>{
   const source=map.getCanvas(),c=document.createElement('canvas');
   c.width=source.width;c.height=source.height;
   const ctx=c.getContext('2d');
   ctx.fillStyle=getComputedStyle(document.body).backgroundColor;ctx.fillRect(0,0,c.width,c.height);
   ctx.drawImage(source,0,0);
   if(!$('sections').hidden)ctx.drawImage($('sections'),0,0,c.width,c.height);
   if(typeof drawEdgeCapture==='function')drawEdgeCapture(ctx,c.width/map.transform.width);
   if(selected&&marker){
    const p=map.project(selected),r=c.width/map.transform.width;
    ctx.save();ctx.scale(r,r);ctx.fillStyle='#dc582d';ctx.strokeStyle='white';ctx.lineWidth=2;
    ctx.beginPath();ctx.arc(p.x,p.y,7,0,2*Math.PI);ctx.fill();ctx.stroke();ctx.restore()
   }
   return c.toDataURL('image/png')
  });
 }
 async function scene(name){
  const theme=name==='night'?'night':'autumn';
  if(pref.theme!==theme){pref.theme=theme;applyStyle();await settle()}
  map.jumpTo(camera(poses[name]));await settle();
  if(name==='arrows'){
   await pin(116.085,39.925,'测试点');
   fix={lon:115.96,lat:39.89,status:'fix',accuracyM:10,ageMs:0};drawFix();await settle()
  }
  return capture()
 }
 const round=x=>Math.round(x*100)/100;
 const sum=(a,k)=>a.reduce((s,f)=>s+f[k],0);
 function stats(a){
  const ds=a.map(f=>f.dt).sort((a,b)=>a-b),n=a.length;
  return {frames:n,fps:round(1000*n/sum(a,'dt')),medianMs:ds[Math.ceil(n*.5)-1],p95Ms:ds[Math.ceil(n*.95)-1],worstMs:ds[n-1],
   over33:ds.filter(x=>x>33.34).length,over50:ds.filter(x=>x>50).length,
   trianglesPerFrame:Math.round(sum(a,'tri')/n),drawsPerFrame:round(sum(a,'draw')/n),mipmap:sum(a,'mip'),readMB:round(sum(a,'bytes')/1e6),
   tunnelMs:round(sum(a,'overlay')/n),cpuMs:round(sum(a,'cpu')/n),cameraMs:round(sum(a,'move')/n)}
 }
 const pos=()=>({center:map.getCenter().toArray(),pitch:map.getPitch(),bearing:map.getBearing(),zoom:map.getZoom()});
 async function run(mode='standard',progress=()=>{}){
  if(busy||!map||!map.loaded())throw Error('请等待地图加载完成');
  if(!pref.three||!route.every(([,a])=>inside(...a)))throw Error('请启用京津冀地图与 3D');
  if(selected)throw Error('请先关闭地图选点再运行基准');
  if(watch!=null||fix||!$('fixbar').hidden)throw Error('请先关闭定位再运行基准');
  const m=map,g=m.painter.context.gl,old={...pref,...pos()},samples=[],summary={},count=60;
  const viewport=[innerWidth,innerHeight];
  const info={viewport,route:'yan-1',version:document.title,size:[m.getCanvas().width,m.getCanvas().height],renderer:g.getParameter(g.getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL||g.RENDERER),
   browser:navigator.userAgent,mode,packBytes:archive.size,timestamp:new Date().toISOString(),pixelRatio:m.getPixelRatio()};
  let tri=0,draw=0,mip=0,cpu=0;
  const orig=g.drawElements,gen=g.generateMipmap,render=m._render;
  let overlay=0;
  const listeners=m._listeners.render,idx=listeners.findIndex(f=>String(f).includes('showProfiles')),original= listeners[idx];
  if(original)listeners[idx]=function(...args){const t=performance.now();try{return original.apply(this,args)}finally{overlay+=performance.now()-t}};
  const errors=[],onError=e=>errors.push(String(e.error));
  busy=true;cancel=false;m.on('error',onError);
  try{
   g.drawElements=function(...args){draw++;if(args[0]===g.TRIANGLES)tri+=args[1]/3;return orig.apply(this,args)};
   g.generateMipmap=function(...args){mip++;return gen.apply(this,args)};
   m._render=function(...args){const t=performance.now();try{return render.apply(this,args)}finally{cpu+=performance.now()-t}};
   const styleChange=['theme','factor','contours','lightMode','shade','heights'].some(k=>pref[k]!==defaults[k]);
   Object.assign(pref,{theme:'autumn',factor:1.5,contours:'auto',lightMode:'B',shade:true,heights:true,fog:mode!=='clear',fps:120,meter:false});
   if(styleChange)applyStyle();refresh();closePanels();
   info.settings={...pref,center:undefined,zoom:undefined,bearing:undefined,pitch:undefined};
   for(const [name,a,b] of route){
    progress(name,samples.length,3*count);
    m.stop();m.jumpTo(camera(a));await settle();
    let last=performance.now(),bytes=ioStats.bytes;
    for(let i=1;i<=count;i++){
     if(cancel||document.hidden||m!==map||innerWidth!==viewport[0]||innerHeight!==viewport[1])throw Error('基准已停止');
     const u=i/count,t=u*u*(3-2*u),target=camera(a.map((x,j)=>x+(b[j]-x)*t));
     tri=draw=mip=cpu=overlay=0;
     const start=performance.now();m.jumpTo(target);
     const move=performance.now()-start;
     await paint();
     const now=performance.now();
     samples.push({name,i,dt:round(now-last),overlay:round(overlay),cpu:round(cpu),move:round(move),draw,tri:Math.round(tri),mip,
      bytes:ioStats.bytes-bytes,wait:ioStats.wait,center:m.getCenter().toArray(),tiles:m.terrain?.tileManager.getRenderableTiles().length,zoom:round(m.getZoom()),pitch:round(m.getPitch()),bearing:round(m.getBearing())});
     last=now;bytes=ioStats.bytes;
    }
    summary[name]=stats(samples.slice(-count));
   }
   summary.all=stats(samples);
   return {info,route,summary,errors,samples};
  }finally{
   if(original)listeners[idx]=original;
   m.off('error',onError);g.drawElements=orig;g.generateMipmap=gen;m._render=render;
   const reset=['theme','factor','contours','lightMode','shade','heights'].some(k=>pref[k]!==old[k]);
   busy=false;Object.assign(pref,old);
   if(map===m){if(reset)applyStyle();m.jumpTo(old);refresh();save()}
  }
 }
 return {run,scene,capture,stop:()=>cancel=true,get busy(){return busy}}
})();

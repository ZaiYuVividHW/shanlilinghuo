'use strict';
const $=id=>document.getElementById(id);
const home={center:[116.02447,39.90284],zoom:12.45,bearing:-21,pitch:55};
const defaults={...home,theme:'autumn',heights:true,shade:true,fog:true,lightMode:'B',three:true,contours:'auto',fps:60,meter:false,factor:1.5,quality:'auto'};
let pref={...defaults},map,archive,marker,pointSeq=0,selected,lastPitch=55,notifyTimer,saveTimer,fix,watch=null,following=false,shownError=false;
try{Object.assign(pref,JSON.parse(localStorage.getItem('view06')||'{}'))}catch{}
setupComparison();
const notify=(s,ms=3500)=>{clearTimeout(notifyTimer);$('toast').textContent=s;$('toast').hidden=false;notifyTimer=setTimeout(()=>$('toast').hidden=true,ms)};
const inside=(x,y)=>(archive.packs||[archive]).some(a=>covers(a,x,y));
function minZoomAt(lat){
  return Math.log2((innerWidth<480?75:110)*40075016.686*Math.cos(lat*Math.PI/180)/(512*2000.1));
}
function clampScale(){
  const limit=minZoomAt(map.getCenter().lat);
  if(Math.abs(limit-map.getMinZoom())>.00001){
    const atLimit=Math.abs(map.getZoom()-map.getMinZoom())<.00001;
    map.setMinZoom(limit);
    if(atLimit&&map.getZoom()>limit+.00001)map.setZoom(limit);
  }
  scale();
}
function save(){
  if(!map||globalThis.YanBench?.busy)return;
  Object.assign(pref,{center:map.getCenter().toArray(),zoom:map.getZoom(),pitch:map.getPitch(),bearing:map.getBearing()});
  try{localStorage.setItem('view06',JSON.stringify(pref))}catch{}
}
function ratio(){return Math.min(devicePixelRatio,{low:1,auto:1.45,high:2.5}[pref.quality])}
function refresh(){
  refreshComparison();
  for(const id of ['meter','heights'])$(id).checked=!!pref[id];
  $('stats').hidden=!pref.meter;
  document.body.classList.toggle('dark',pref.theme==='night');
  for(const id of ['theme','quality','fps','factor','contours'])$(id).value=pref[id];
  $('times').textContent=pref.factor+'×';$('factor').disabled=!pref.three;
  $('mode').textContent=pref.three?'3D':'2D';
  $('mode').setAttribute('aria-pressed',String(pref.three));
}
function closePanels(){
  $('options').hidden=true;$('results').hidden=true;
  $('q').blur();
}
function bearing(){
  $('needle').style.transform='rotate('+(-map.getBearing())+'deg)';
  const pitch=Math.round(map.getPitch());
  if(+$('pitch').value===pitch&&$('degrees').textContent===pitch+'°')return;
  $('pitch').value=pitch;
  $('degrees').textContent=$('pitch').value+'°';
}
function scale(){
  const center=map.getCenter();
  $('coverage').hidden=archive.resolution(center.lng,center.lat)!=null||archive.isOcean(center.lng,center.lat);
  const w=map.transform.width,target=w<480?75:110;
  const metres=Math.abs(map.getZoom()-map.getMinZoom())<1e-5?2000:target*40075016.686*Math.cos(map.getCenter().lat*Math.PI/180)/(512*2**map.getZoom());
  const exp=10**Math.floor(Math.log10(metres));
  const len=[5,2,1].find(m=>m*exp<=metres)*exp;
  const label=len>=1000?(len/1000)+' 公里':len+' 米';
  if($('scale').textContent!==label)$('scale').textContent=label;
  $('scale').style.width=Math.round(target*len/metres)+'px';
}
// Throttle map paints only, while GL still coalesces events into a frame.
function capFrames(m){
  const request=m.triggerRepaint.bind(m);
  let last=-Infinity,waiting=false;
  m.on('render',()=>{last=document.timeline?.currentTime??performance.now()});
  m.triggerRepaint=()=>{
    if(waiting||document.hidden||m!==map)return;
    const ms=1000/pref.fps-(performance.now()-last)-9;
    if(ms<1)request();
    else{
      waiting=true;
      setTimeout(()=>{waiting=false;if(m===map&&!document.hidden)request()},ms);
    }
  };
}
function applyStyle(){
  if(!map)return;
  map.setStyle(mapStyle(pref,archive),{diff:false});
  save();refresh();
}
function dimension(on){
  if(!map?.getLayer('paper'))return;
  if(on===pref.three)return;
  if(!on && map.getPitch()>5)lastPitch=map.getPitch();
  pref.three=on;
  map.setStyle(mapStyle(pref,archive),{diff:false});
  map.setMaxPitch(on?68:0);
  map.easeTo({pitch:on?lastPitch:0,duration:320});
  refresh();save();
}
function removePin(){
  pointSeq++;marker?.remove();marker=null;selected=null;$('point').hidden=true;$('pinEdge').hidden=true;
}
async function pin(lon,lat,title,detail=''){
  removePin();
  if(!inside(lon,lat))return notify('已超出地图范围');
  const serial=pointSeq;
  selected=[lon,lat];
  marker=new maplibregl.Marker({color:'#dc582d',scale:.82}).setLngLat(selected).addTo(map);
  $('trailInfo').hidden=!detail;$('trailInfo').textContent=detail;
  $('spot').textContent=title||'地图选点';
  $('coords').textContent=lon.toFixed(5)+'° E   ·   '+lat.toFixed(5)+'° N';
  $('point').hidden=false;obstacles=null;updateEdges();$('alt').textContent='正在读取高程…';
  try{
    const h=await archive.elevation(lon,lat);
    if(serial!==pointSeq)return;
    const res=archive.resolution(lon,lat);
    $('alt').innerHTML=archive.isOcean(lon,lat)?'渤海海面 · 按 0 米显示，无水深数据':h==null?'此处暂无高程数据':'<b>'+h+'</b> 米 · 采样约 '+res+' 米';
  }catch{if(serial===pointSeq)$('alt').textContent='无法读取高程'}
}
function locate([name,x,y,k]){
  closePanels();$('q').value='';setFollow(false);
  map.easeTo({center:[x,y],zoom:Math.max(minZoomAt(y),k===0?10:k===2?12:k===3?13:14),duration:650});
  pin(x,y,name,name==='京蔚高速隧道'?'隧道附近 · 下方为地表海拔':'');
}
const shortcuts=['潭柘寺','清水尖','东灵山','天津市','石家庄市','张家口市','承德市','秦皇岛市'];
let matches=[];
function showResults(){
  $('options').hidden=true;
  if(!archive)return;
  const s=$('q').value.trim().toLowerCase(),box=$('results');
  box.hidden=false;box.replaceChildren();
  matches=s?archive.catalog.filter(a=>a[0].toLowerCase().includes(s))
    .sort((a,b)=>Number(b[3]===0&&b[0]===s+'市')-Number(a[3]===0&&a[0]===s+'市')||a[0].length-b[0].length||a[3]-b[3]).slice(0,8):
    shortcuts.map(n=>archive.catalog.find(a=>a[0]===n)).filter(Boolean);
  if(hasProfiles(archive)&&inside(115.88,40.009)&&'京蔚高速隧道'.includes(s)){
    matches.unshift(['京蔚高速隧道',115.879,40.0089,3]);matches.length=Math.min(8,matches.length);
  }
  const title=document.createElement('p');title.textContent=s?(matches.length?'离线搜索结果':'未找到地名，试试山峰或村庄名'):archive.name+' · 常用地点';
  box.append(title);
  for(const a of matches){
    const btn=document.createElement('button');
    btn.innerHTML='<svg><use href="#'+(a[3]===3?'peak':'glass')+'"/></svg><span></span><small></small>';
    btn.querySelector('span').textContent=a[0];
    btn.querySelector('small').textContent=a[1].toFixed(2)+'°  '+a[2].toFixed(2)+'°';
    btn.onclick=()=>locate(a);box.append(btn);
  }
}
function setFollow(v){
  following=v;$('follow').classList.toggle('active',v);
  $('follow').textContent=v?'跟随中':'跟随';
}
function drawFix(){
  const src=map?.getSource('position');
  if(src)src.setData(locationFeatureCollection(fix||{}));
}
function stopGPS(){
  if(window.YanGPS)YanGPS.stop();
  if(watch!=null)navigator.geolocation.clearWatch(watch);
  $('gpsEdge').hidden=true;watch=null;fix=null;setFollow(false);drawFix();
  $('fixbar').hidden=true;$('gps').classList.remove('active');
}
window.gpsUpdate=e=>{
  if(!map || document.hidden || $('fixbar').hidden)return;
  if(['fix','stale'].includes(e.status)){
    if(!Number.isFinite(e.lon)||!Number.isFinite(e.lat)||Math.abs(e.lat)>90||Math.abs(e.lon)>180)return;
    if(!inside(e.lon,e.lat)){
      fix=e;setFollow(false);drawFix();updateEdges();
      $('fixbar').querySelector('span').textContent='定位在地图范围外';return
    }
    const first=!fix||!inside(fix.lon,fix.lat);fix=e;drawFix();
    if((first||following)&&e.status==='fix')map.easeTo({center:[e.lon,e.lat],zoom:first?Math.max(map.getZoom(),14):map.getZoom(),duration:340});
    $('fixbar').querySelector('span').textContent=e.status==='stale'?'信号中断':'精度 ±'+Math.round(e.accuracyM)+' 米';
  }else if(e.status!=='searching'){
    stopGPS();notify(({denied:'未获定位权限',disabled:'请打开系统卫星定位',timeout:'等待卫星超时',stopped:'已停止定位'})[e.status]||'设备暂时无法定位');
  }
};
function startGPS(){
  if(!$('fixbar').hidden){stopGPS();return}
  closePanels();
  $('gps').classList.add('active');$('fixbar').hidden=false;
  $('fixbar').querySelector('span').textContent='正在定位…';
  if(window.YanGPS)YanGPS.start();
  else if(navigator.geolocation){
    watch=navigator.geolocation.watchPosition(p=>gpsUpdate({status:'fix',lon:p.coords.longitude,lat:p.coords.latitude,
      accuracyM:p.coords.accuracy,ageMs:Date.now()-p.timestamp}),e=>gpsUpdate({status:['','denied','error','timeout'][e.code]}),
      {enableHighAccuracy:true,timeout:25000,maximumAge:0});
  }else gpsUpdate({status:'error'});
}
function attachMeter(m){
  const stats=$('stats'),times=[];
  let expanded=false,last=0,prev=0,idle=true,observer,blocks=0,worst=0;
  function monitor(){
    observer?.disconnect();
    if(pref.meter&&window.PerformanceObserver?.supportedEntryTypes?.includes('longtask')){
      observer=new PerformanceObserver(list=>{
        for(const e of list.getEntries()){blocks++;worst=Math.max(worst,e.duration)}
      });
      observer.observe({type:'longtask'});
    }
    paint();
  }
  m.on('remove',()=>observer?.disconnect());
  $('meter').onchange=()=>{pref.meter=$('meter').checked;refresh();save();monitor()};
  const mean=a=>a.length?(a.reduce((s,x)=>s+x,0)/a.length).toFixed(2):'—';
  function paint(){
    const frames=times.slice().sort((a,b)=>a-b);
    const pct=p=>frames.length?frames[Math.ceil(p*frames.length)-1].toFixed(1):'—';
    const text=[(idle?'静止':'交互')+(times.length?' · '+Math.round(1000/mean(times))+' FPS':'')+(expanded?'  ▴':'  ▾')];
    if(expanded){
      text.push('帧间隔 中位 / P95   '+pct(.5)+' / '+pct(.95)+' ms',
        '内置包读取   '+mean(ioStats.native)+' ms',
        '读取含排队   '+mean(ioStats.read)+' ms',
        '矢量解压   '+mean(ioStats.gzip)+' ms',
        '累计读取 '+(ioStats.bytes/1e6).toFixed(2)+' MB · 在途 '+ioStats.wait,
        '高程缓存命中 '+ioStats.hit+' 次');
      if(observer)text.push('主线程长任务 '+blocks+' 次 · 最长 '+Math.round(worst)+' ms');
      if(performance.memory)text.push('JS 堆约 '+Math.round(performance.memory.usedJSHeapSize/1e6)+' MB');
    }
    stats.textContent=text.join('\n');
  }
  stats.onclick=()=>{expanded=!expanded;paint()};
  m.on('movestart',()=>{prev=0;idle=false});
  m.on('render',()=>{
    if(!pref.meter||!m.isMoving()){prev=0;return}
    const now=performance.now();
    if(prev&&now>prev){times.push(now-prev);if(times.length>90)times.shift()}
    prev=now;
    if(now-last>300){paint();last=now}
  });
  m.on('idle',()=>{idle=true;prev=0;if(pref.meter)paint()});
  monitor();
}
// Both terrain sources refer to the same lossless tiles. Coalesce decode
// and worker preparation, cloning only the mutable DEM halo and sample array.
function shareDEM(elevation,shade){
  if(!elevation||!shade||elevation.yanShared)return;
  const queue=new Map();
  for(const src of [elevation,shade]){
    const load=src.loadTile.bind(src);
    src.yanShared=true;
    src.loadTile=async function(tile){
      const key=tile.tileID.canonical.key;
      const previous=queue.get(key);
      if(previous){
        const dem=await previous.catch(()=>null);
        if(tile.aborted){tile.state='unloaded';return}
        if(dem){
          tile.neighboringTiles=src._getNeighboringTiles(tile.tileID);
          tile.dem=Object.assign(Object.create(Object.getPrototypeOf(dem)),dem,{uid:tile.uid,data:dem.data.slice()});
          tile.needsTerrainPrepare=tile.needsHillshadePrepare=true;tile.state='loaded';return
        }
      }
      const task=load(tile).then(()=>{
        const d=tile.dem;
        return d&&!tile.aborted?Object.assign(Object.create(Object.getPrototypeOf(d)),d,{data:d.data.slice()}):null
      });
      if(queue.size>=24)queue.delete(queue.keys().next().value);
      queue.set(key,task);
      try{await task}finally{if(!tile.dem&&queue.get(key)===task)queue.delete(key)}
    }
  }
}
function mount(a){
  closePanels();removePin();
  if(map){stopGPS();map.remove();map=null}
  archive=a;
  $('packinfo').textContent=a.name+' · '+(a.size/1e6).toFixed(2)+' MB · '+a.catalog.length.toLocaleString('en-US')+' 个地名';
  if(!inside(...pref.center))Object.assign(pref,home,{center:centerOf(a.packs?.[0]||a)});
  const minZoom=minZoomAt(pref.center[1]);
  pref.zoom=Math.max(pref.zoom,minZoom);
  refresh();
  maplibregl.setWorkerCount(2);
  map=new maplibregl.Map({container:'map',style:mapStyle(pref,a),center:pref.center,zoom:pref.zoom,
    bearing:pref.bearing,pitch:pref.three?pref.pitch:0,minZoom,bearingSnap:0,maxZoom:17,maxPitch:pref.three?68:0,
    maxBounds:a.bounds,attributionControl:false,renderWorldCopies:false,
    pixelRatio:ratio(),maxTileCacheZoomLevels:2,fadeDuration:0,refreshExpiredTiles:false,
    canvasContextAttributes:{antialias:false,preserveDrawingBuffer:false},
    transformRequest:url=>{if(!url.startsWith('yan://'))throw Error('地图只读取本地资源');return {url}}
  });
  capFrames(map);
  const m=map;
  attachMeter(m);
  const pickTunnel=tunnelOverlay(m,a);
  m.on('render',()=>{if(selected||fix||edgeItems.length)updateEdges()});
  $('sampling').textContent=a.fine?.ocean?.length&&a.fine.full?'京津冀陆地原图采样约 30 米，边界外部分区域约 240 米':a.fine?.full?'原始高程采样间距约 30 米':'原始高程采样间距约 30–240 米';
  shownError=false;
  map.on('error',e=>{console.error(e.error);if(!shownError){notify('地图加载异常 · '+e.error.message,6000);shownError=true}});
  map.on('webglcontextlost',()=>notify('图形上下文中断，正在恢复'));
  map.on('movestart',e=>{if(e.originalEvent){closePanels();setFollow(false)}});
  map.on('move',()=>{bearing();scale()});
  map.on('moveend',()=>{clearTimeout(saveTimer);saveTimer=setTimeout(save,180)});
  m.on('moveend',clampScale);m.on('resize',clampScale);
  m.on('style.load',()=>{
    // Use the same sampling level on neighbouring meshes in ordinary views.
    // At grazing angles the native variable zoom culls distant detail.
    const elevation=m.getSource('elevation');
    if(elevation)elevation.calculateTileZoom=(z,dist,vertical,span)=>{
      const distance=Math.hypot(dist,vertical)/Math.max(span,1e-10);
      // Snap only the distant mesh. Keep scaled roads sampled at full resolution nearby.
      return Math.max(Math.min(z,12),Math.floor(z)-Math.max(0,Math.floor(Math.log2(distance/0.86))));
    };
    const shade=m.getSource('shade');
    shareDEM(elevation,shade);
    if(shade)shade.calculateTileZoom=z=>Math.min(12,z);
    drawFix();
  });
  // Avoid flushing every cached terrain texture on every zoom input event.
  let refreshTimer,paintZoom=m.getZoom();
  const redraw=()=>{
    if(m!==map||!m.terrain)return;
    m.terrain.tileManager.freeRtt();paintZoom=m.getZoom();m.triggerRepaint()
  };
  m.on('zoom',()=>{
    if(Math.floor(paintZoom)!==Math.floor(m.getZoom())||Math.abs(paintZoom-m.getZoom())>.22)redraw()
  });
  m.on('zoomend',()=>{
    clearTimeout(refreshTimer);
    if(Math.abs(paintZoom-m.getZoom())>.001)refreshTimer=setTimeout(redraw,125)
  });
  m.on('remove',()=>clearTimeout(refreshTimer));
  map.on('click',e=>{
    if(!map.getLayer('city'))return;
    closePanels();
    const {x,y}=e.point,d=window.YanGPS?8:5;
    const hit=pickTunnel(x,y,d+2);
    if(hit){pin(...hit);return}
    const near=m.queryRenderedFeatures([[x-d,y-d],[x+d,y+d]],{layers:['steps','cart','walk','cycle','horse','path-known','path-mid','path-faint','path-unknown','tunnel','street','county','artery','main','express']});
    const place=m.queryRenderedFeatures(e.point,{layers:['city','town','peaks','poi','village']})[0];
    const road=near.find(f=>f.properties.p||f.properties.t)||(!place&&near[0]);
    if(road){
      const {p,v,k,t,n,restricted}=road.properties;
      const kind=['','山径','人行道','机耕道等','台阶','自行车道','马道'][p]||(k===6?'未分类小道':'道路');
      const details=[kind];
      if(p===1)details.push('路迹'+(['未知','非常清晰','清晰','一般','难辨','极难辨','无迹'][v]||'未知'));
      if(restricted)details.push('标有限行或私人通行');
      if(t)details.push('隧道投影，海拔为地表值');
      pin(e.lngLat.lng,e.lngLat.lat,n||kind,details.slice(n?0:1).join(' · '));
    }else if(place)pin(...place.geometry.coordinates.slice(0,2),place.properties.n);
    else pin(e.lngLat.lng,e.lngLat.lat);
  });
  map.on('idle',()=>{document.body.dataset.ready='true'});
  $('welcome').hidden=true;$('hud').hidden=false;
  bearing();scale();
}
maplibregl.addProtocol('yan',async({url},ctrl)=>{
  if(ctrl.signal.aborted)throw new DOMException('Aborted','AbortError');
  const data=await archive.tile(url.slice(6));
  if(ctrl.signal.aborted)throw new DOMException('Aborted','AbortError');
  return {data};
});
function report(e){
  console.error(e);
  const msg=String(e.message).includes('WebGL')?'请启用浏览器硬件加速和 WebGL 2 后重试':e.message;
  if($('welcome').hidden)notify(msg);else $('intro').textContent=msg;
}
window.yanBack=()=>{
  if(YanBench.busy){YanBench.stop();return true}
  const dlg=document.querySelector('dialog[open]');if(dlg){dlg.close();return true}
  if(!$('options').hidden||!$('results').hidden){closePanels();return true}
  if(!$('point').hidden){removePin();return true}
  if(!$('fixbar').hidden){stopGPS();return true}
  return false;
};
$('q').oninput=$('q').onfocus=showResults;
$('search').onsubmit=e=>{e.preventDefault();if($('results').hidden)showResults();else if(matches.length)locate(matches[0])};
$('settings').onclick=()=>{const open=$('options').hidden;closePanels();$('options').hidden=!open};
$('home').onclick=()=>{closePanels();removePin();setFollow(false);if(!pref.three)dimension(true);map.easeTo({...home,center:centerOf((archive.packs||[archive]).find(a=>covers(a,...home.center))||archive.packs?.[0]||archive),duration:650})};
$('guide').onclick=$('legendBtn').onclick=()=>{closePanels();$('legend').showModal()};
$('manage').onclick=()=>{closePanels();drawShelf();$('maps').showModal()};
$('north').onclick=()=>map.resetNorth({duration:350});
$('plusBtn').onclick=()=>map.zoomIn({duration:240});
$('minusBtn').onclick=()=>map.zoomOut({duration:240});
$('gps').onclick=startGPS;$('stop').onclick=stopGPS;
$('follow').onclick=()=>{setFollow(!following);if(following&&fix&&inside(fix.lon,fix.lat))map.easeTo({center:[fix.lon,fix.lat]})};
$('dismiss').onclick=removePin;
$('mode').onclick=()=>{closePanels();dimension(!pref.three)};
$('pitch').oninput=()=>{const p=+$('pitch').value;if(!pref.three)dimension(true);map.stop();map.jumpTo({pitch:p})};
$('factor').oninput=()=>$('times').textContent=$('factor').value+'×';
$('factor').onchange=()=>{pref.factor=+$('factor').value;if(pref.three){map.setTerrain(null);map.setTerrain({source:'elevation',exaggeration:pref.factor})}save()};
for(const id of ['theme','contours','fps','quality'])$(id).onchange=()=>{
  pref[id]=id==='fps'?+$(id).value:$(id).value;
  if(id==='quality')map.setPixelRatio(ratio());
  if(id==='theme'||id==='contours')applyStyle();else save();
};
$('heights').onchange=()=>{
  pref.heights=$('heights').checked;
  map.setLayoutProperty('heights','visibility',pref.heights&&pref.contours!=='off'?'visible':'none');save();
};
$('about').onclick=$('sources').onclick=()=>{closePanels();$('help').showModal()};
document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>{closePanels();b.closest('dialog')?.close()});
document.querySelectorAll('.load').forEach(b=>b.onclick=()=>$('file').click());
$('file').onchange=()=>{install($('file').files[0]);$('file').value=''};
window.addEventListener('dragover',e=>e.preventDefault());
window.addEventListener('drop',e=>{e.preventDefault();install(e.dataTransfer.files[0])});
window.addEventListener('keydown',e=>{if(e.key==='Escape'&&!document.querySelector('dialog[open]')){closePanels();removePin()}});
window.addEventListener('pagehide',()=>{save();stopGPS()});
document.addEventListener('visibilitychange',()=>{
  if(document.hidden){save();stopGPS();map?.stop()}else map?.triggerRepaint();
});
(async()=>{
  try{
    if(location.protocol!=='file:')$('intro').textContent='正在读取本地地图…';
    if(!window.DecompressionStream)throw Error('请使用支持 gzip 解压的新版 Edge、Chrome 或 Android WebView');
    await openShelf();
  }catch(e){report(e)}
})();

if(location.hostname==='127.0.0.1'){
  setInterval(()=>fetch('tick').catch(()=>notify('地图读取器已关闭，请重新启动山里灵活')),45000);
}

window.yanPause=()=>{save();stopGPS();map?.stop()};
window.yanPermission=granted=>{
  const resume=()=>{
    if(document.hidden)return;
    document.removeEventListener('visibilitychange',resume);
    if(!granted){stopGPS();notify('请在定位权限中允许精确位置');return}
    $('gps').classList.add('active');$('fixbar').hidden=false;
    $('fixbar').querySelector('span').textContent='正在定位…';
    window.YanGPS.start();
  };
  if(document.hidden)document.addEventListener('visibilitychange',resume);
  else resume();
};


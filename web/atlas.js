'use strict';
// The first enabled archive owning a tile wins. A shared tile is never concatenated.
let shelf=[],editingShelf=false;
function covers(a,x,y){
  const [w,s,e,n]=a.bounds;return x>=w&&x<=e&&y>=s&&y<=n;
}
function assemble(list){
  const packs=list.filter(r=>r.enabled).map(r=>r.a);
  if(!packs.length)throw Error('请至少启用一张地图');
  if(packs.length===1)return packs[0];
  const owner=(x,y)=>packs.find(p=>covers(p,x,y))||packs[0];
  const catalog=[],seen=new Set();
  for(const a of packs)for(const item of a.catalog){
    const key=item.slice(0,3).join('|');
    if(!seen.has(key)){catalog.push(item);seen.add(key)}
  }
  return {tunnels:packs.flatMap(p=>(p.tunnels||[]).filter(r=>owner(...r[2][0])===p)),name:packs.length+' 个地图包',catalog,packs,
    bounds:[0,1,2,3].map(i=>(i<2?Math.min:Math.max)(...packs.map(p=>p.bounds[i]))),
    size:packs.reduce((s,p)=>s+p.size,0),fine:{full:packs.every(p=>p.fine?.full)},
    tile:key=>packs.find(p=>p.tiles[key])?.tile(key)??Promise.resolve(new ArrayBuffer(0)),
    isOcean:(x,y)=>owner(x,y).isOcean?.(x,y)??false,
    elevation:(x,y)=>owner(x,y).elevation(x,y),resolution:(x,y)=>owner(x,y).resolution(x,y)};
}
function centerOf(a){
  const [w,s,e,n]=a.bounds;
  return covers(a,...home.center)?home.center:[(w+e)/2,(s+n)/2];
}
async function openShelf(){
  const saved=await stored().catch(()=>null);
  let failed=false;
  if(location.protocol!=='file:'){
    try{shelf.push({a:await (await Archive.local()).open(),enabled:saved?.builtin!==false})}
    catch{failed=true}
  }
  for(const {file,enabled} of (saved?.imports||[]).slice().reverse()){
    try{shelf.unshift({file,enabled,a:await Archive.file(file).open()})}
    catch{failed=true}
  }
  if(shelf.length){
    if(!shelf.some(r=>r.enabled))shelf[0].enabled=true;
    mount(assemble(shelf));
    if(failed)notify('部分地图读取失败，请检查原文件');
  }else if(failed)throw Error('未能读取地图，请重新选择本地文件');
}
async function commitShelf(next){
  if(editingShelf)return;
  if(!next.some(r=>r.enabled)){
    $('storageNote').textContent='请至少启用一张地图。';drawShelf();return;
  }
  editingShelf=true;
  try{
    save();
    const a=assemble(next);
    mount(a);shelf=next;drawShelf();save();
    const state={builtin:next.find(r=>!r.file)?.enabled??true,
      imports:next.filter(r=>r.file).map(({file,enabled})=>({file,enabled}))};
    try{await stored(state);$('storageNote').textContent='已保存选择。删除仅移除导入副本，原文件不受影响。'}
    catch{
      const msg='本次可用，未能保存选择，请检查存储空间。';
      $('storageNote').textContent=msg;notify(msg);
    }
  }finally{editingShelf=false;drawShelf()}
}
async function install(file){
  if(!file||editingShelf)return;
  $('maps').close();
  try{
    const a=await Archive.file(file).open();
    if(shelf.some(r=>r.a.name===a.name&&r.a.size===a.size&&JSON.stringify(r.a.tiles)===JSON.stringify(a.tiles))){
      notify('列表里已有相同地图，请在地图管理中勾选');return;
    }
    await commitShelf([{a,file,enabled:true},...shelf]);
  }catch(e){report(e)}
}
function drawShelf(){
  const list=$('packList');list.replaceChildren();
  for(const r of shelf.slice().sort((a,b)=>Number(b.enabled)-Number(a.enabled))){
    const row=document.createElement('div');
    const ck=document.createElement('input'),name=document.createElement('button');
    ck.type='checkbox';ck.checked=r.enabled;ck.disabled=editingShelf;
    ck.setAttribute('aria-label','启用'+r.a.name);
    const tag=r.a.name==='京津冀'?(r.a.revision===6?'（试包）':r.a.revision===7?'（陆地 30 米）':''):r.a.revision<4?'（旧版）':'';
    name.textContent=r.a.name+tag+' · '+(r.a.size/1e6).toFixed(2)+' MB'+(r.file?'':' · 内置');
    name.disabled=!r.enabled||editingShelf;
    name.onclick=()=>{$('maps').close();removePin();setFollow(false);map.jumpTo({center:centerOf(r.a),zoom:12.45})};
    ck.onchange=()=>commitShelf(shelf.map(x=>x===r?{...x,enabled:ck.checked}:x)).catch(report);
    row.append(ck,name);
    if(r.file){
      const del=document.createElement('button');del.textContent='删除';del.disabled=editingShelf;
      del.onclick=()=>{
        if(del.textContent==='删除'){del.textContent='确认删除';setTimeout(()=>del.textContent='删除',4000);return}
        commitShelf(shelf.filter(x=>x!==r)).catch(report);
      };row.append(del);
    }
    list.append(row);
  }
}

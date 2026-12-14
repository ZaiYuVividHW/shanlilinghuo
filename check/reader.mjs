// Exercise the production Windows read path without needing a browser or network.
import fs from 'node:fs';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {VectorTile} from '../node_modules/@mapbox/vector-tile/index.js';
import Pbf from '../node_modules/pbf/index.js';
import {validateStyleMin} from '../node_modules/@maplibre/maplibre-gl-style-spec/dist/index.mjs';
process.chdir(fileURLToPath(new URL('../',import.meta.url)));
const viewer=spawn('YanShan.exe',['--check'],{windowsHide:true});
const read=f=>fs.readFileSync(f,'utf8');
const timer=setTimeout(()=>{viewer.kill();process.exit(2)},20000);
try{
  const url=String((await once(viewer.stdout,'data'))[0]).trim();
  const request=p=>fetch(new URL(p,url),{signal:AbortSignal.timeout(4500)});
  const get=async f=>{
    const s=await (await request(f)).text();assert.equal(s,read('web/'+f));return s
  };
  const Archive=Function('fetch',(await get('pack.js'))+';return Archive')(request);
  const style=Function((await get('tunnels.js'))+'\n'+(await get('layers.js'))+';return mapStyle')();
  const html=await get('index.html');
  const app=await get('compare.js')+'\n'+await get('atlas.js')+'\n'+await get('app.js');
  for(const [,id] of app.matchAll(/\$\('([\w-]+)'\)/g))assert(html.includes('id="'+id+'"'),id);
  new Function(await get('location.js')+'\n'+app);
  const fog=Function((await get('compare.js'))+';return fogParams')();
  const t={center:{lng:116,lat:40},pitch:60,cameraToCenterDistance:1000,worldSize:4194304};
  let prev;
  for(let k=0;k<=600;k++){
    t.worldSize=512*2**(11+k*.01);
    const f=fog(t,{three:true,fog:true});
    assert(f.every(Number.isFinite));
    const d=Math.max(0,3200*f[0]-f[1]),factor=d*d/(1+d*d)*f[2];
    if(prev!==undefined)assert(Math.abs(factor-prev)<.005);
    prev=factor;
  }
  assert.equal(fog(t,{three:true,fog:false})[2],0);
  for(const file of ['bench.js','edges.js','lab.js']){
    const script=await get(file);new Function(script);
    for(const [,id] of script.matchAll(/\$\('([\w-]+)'\)/g))assert(html.includes('id="'+id+'"'),id);
  }
  const pack=await (await Archive.local()).open();
  assert.equal(pack.revision,7);
  assert.equal(pack.fine.full,true);
  assert.equal(pack.isOcean(119.12,38.98),true);
  assert.equal(await pack.elevation(119.12,38.98),0);
  assert.equal(pack.resolution(119.12,38.98),null);
  assert.equal(pack.isOcean(119.12,39.02),false);
  const required=JSON.parse(read('check/required.json'));
  assert.equal(required.length,39);
  for(const {x,y} of required)assert.equal(pack.resolution(x+.5,y+.5),30);
  assert(Number.isFinite(parseFloat((await request('region?at=0&size=8')).headers.get('X-Yan-Read'))));
  assert.equal(pack.size,fs.statSync('京津冀.bjmap').size);
  assert(pack.catalog.length>80000);
  for(const mode of 'ABC')for(const theme of ['autumn','ink','meadow','linen','night'])for(const three of [true,false])for(const contours of ['auto','off','major','dense']){
    const errors=validateStyleMin(style({theme,three,contours,factor:1.5,lightMode:mode},pack));
    assert.deepEqual(errors.map(e=>e.message),[]);
  }
  assert(!Object.keys(pack.tiles).some(k=>k.startsWith('h/')));
  assert(pack.tunnels.some(r=>r[0].includes('京蔚')));
  const report={landTiles:required.length,sea:pack.fine.ocean,profiles:pack.tunnels.length,bytes:pack.size,labels:pack.catalog.length,styles:120,locations:[]};
  for(const name of ['潭柘寺','东灵山','天安门','密云水库','慕田峪长城','清水尖','马鞍山','北京市','天津市','石家庄市','秦皇岛市','邯郸市','保定市','承德市','张家口市','廊坊市','唐山市','沧州市','衡水市','邢台市']){
    const item=pack.catalog.find(i=>i[0]===name);
    if(!item)continue;
    const [,x,y]=item;
    const key=(t,z)=>[t,z,Math.floor((x+180)/360*2**z),Math.floor((1-Math.asinh(Math.tan(y*Math.PI/180))/Math.PI)*2**(z-1))].join('/');
    const [dem,vector,lines]=await Promise.all([pack.tile(key('d',12)),pack.tile(key('v',13)),pack.tile(key('c',12))]);
    const signature=new DataView(dem);
    assert(signature.getUint32(0)===0x89504e47||(signature.getUint32(0)===0x52494646&&signature.getUint32(8)===0x57454250));
    const layers=new VectorTile(new Pbf(new Uint8Array(vector))).layers;
    const iso=new VectorTile(new Pbf(new Uint8Array(lines))).layers.iso;
    for(const l of Object.values(layers))l.feature(0).loadGeometry();
    report.locations.push({name,x,y,spacing:pack.resolution(x,y),features:Object.fromEntries(Object.entries(layers).map(([k,l])=>[k,l.length])),contours:iso?.length||0});
  }
  assert(report.locations.filter(i=>i.name.endsWith('市')&&i.features.road).length===13);
  assert(report.locations.filter(i=>i.name.endsWith('市')).every(i=>i.spacing===30));
  const types=new Set(),vis=new Set();
  let jingwei=false;
  // Scan the packaged road tiles, stopping once all variants are represented.
  const raw=fs.readFileSync('京津冀.bjmap');
  const {gunzipSync}=await import('node:zlib');
  for(const [k,[offset,n]] of Object.entries(pack.tiles)){
    if(!k.startsWith('v/13/'))continue;
    const start=pack.base+offset;
    const layer=new VectorTile(new Pbf(gunzipSync(raw.subarray(start,start+n)))).layers.road;
    if(!layer)continue;
    for(let j=0;j<layer.length;j++){
      const {p,v,n,t}=layer.feature(j).properties;
      if(p)types.add(p);
      if(p===1)vis.add(v||0);
      if(t&&n?.includes('京蔚'))jingwei=true;
    }
    if(jingwei&&types.size===6&&vis.size===7)break;
  }
  assert(jingwei&&types.size===6&&vis.size===7);
  report.roads={types:[...types].sort(),visibility:[...vis].sort(),jingwei};
  const assemble=Function(await get('atlas.js')+';return assemble')();
  const other={...pack,name:'sample',tiles:{'v/13/1/1':[0,1]},tile:async()=>new Uint8Array([23])};
  const test=assemble([{a:other,enabled:true},{a:pack,enabled:true}]);
  assert.equal((await test.tile('v/13/1/1'))[0],23);
  assert.equal(test.catalog.length,pack.catalog.length);
  assert.equal(assemble([{a:other,enabled:false},{a:pack,enabled:true}]),pack);
  assert.throws(()=>assemble([{a:pack,enabled:false}]));
  report.shelf='tile lookup, dedup, disable, last active guard';
  fs.writeFileSync('check/reader.json',JSON.stringify(report,null,2));console.log(report);
}finally{clearTimeout(timer);viewer.kill()}


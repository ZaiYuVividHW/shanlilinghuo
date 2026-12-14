// Geographic buckets avoid keeping a full tri-province vector index in memory.
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createInterface} from 'node:readline';
import {gzipSync} from 'node:zlib';
import {GeoJSONVT} from '../node_modules/@maplibre/geojson-vt/dist/geojson-vt.mjs';
import {fromGeojsonVt} from '../node_modules/@maplibre/vt-pbf/dist/index.es.js';
process.chdir(fileURLToPath(new URL('../build/',import.meta.url)));
const bounds=[113.4,36,120,42.7];
const groups={land:[8],river:[8,12],rail:[10],place:[7,7,9,10,11,12,13],road:[7,8,9,10,12,13,12]};
const lines=path=>createInterface({input:fs.createReadStream(path),crlfDelay:Infinity});
const px=(lon,z)=>(lon+180)/360*2**z;
const py=(lat,z)=>(1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)*2**(z-1);
const range=z=>[Math.floor(px(bounds[0],z)),Math.floor(py(bounds[3],z)),Math.floor(px(bounds[2],z)),Math.floor(py(bounds[1],z))];
const [w,n,e,s]=range(9);
fs.mkdirSync('buckets',{recursive:true});
const bins=new Map();
function save(id,str){
  if(!bins.has(id))bins.set(id,{fd:fs.openSync('buckets/'+id,'w'),s:''});
  const b=bins.get(id);b.s+=str;
  if(b.s.length>131072){fs.writeSync(b.fd,b.s);b.s=''}
}
for(const [name,zooms] of Object.entries(groups)){
  for await(const line of lines(name+'.ndjson')){
    const [p,g]=line.split('\t'),tags=JSON.parse(p),geo=JSON.parse(g);
    const min=zooms[tags.k];
    if(!min)continue;
    const record=name+'\t'+min+'\t'+line+'\n';
    if(min<=8)save('over',record);
    let a=180,b=90,c=-180,d=-90;
    function walk(pt){
      if(typeof pt[0]==='number'){a=Math.min(a,pt[0]);b=Math.min(b,pt[1]);c=Math.max(c,pt[0]);d=Math.max(d,pt[1]);}
      else for(const q of pt)walk(q);
    }
    walk(geo.coordinates);
    const left=Math.max(w,Math.floor(px(a,9)-.025)),right=Math.min(e,Math.floor(px(c,9)+.025));
    const upper=Math.max(n,Math.floor(py(d,9)-.025)),lower=Math.min(s,Math.floor(py(b,9)+.025));
    for(let x=left;x<=right;x++)for(let y=upper;y<=lower;y++)save(x+'_'+y,record);
  }
  console.log('split',name);
}
for(const b of bins.values()){fs.writeSync(b.fd,b.s);fs.closeSync(b.fd);b.s=''}
const index={},fd=fs.openSync('vectors.dat','w');let pos=0;
for(const id of bins.keys()){
  const grouped={},over=id==='over',[bx,by]=id.split('_').map(Number);
  for await(const line of lines('buckets/'+id)){
    const [name,min,p,g]=line.split('\t');
    (grouped[name+'_'+min]??=[]).push({type:'Feature',properties:JSON.parse(p),geometry:JSON.parse(g)});
  }
  const sources=Object.entries(grouped).map(([key,features])=>{
    const [name,min]=key.split('_');
    return {name,min:+min,store:new GeoJSONVT({type:'FeatureCollection',features},{maxZoom:over?8:13,indexMaxZoom:5,buffer:96,tolerance:name==='road'?2:4,extent:4096})};
  });
  for(let z=over?7:9;z<=(over?8:13);z++){
    const mult=2**(z-9),[west,north,east,south]=range(z);
    const x0=over?west:Math.max(west,bx*mult),x1=over?east:Math.min(east,(bx+1)*mult-1);
    const y0=over?north:Math.max(north,by*mult),y1=over?south:Math.min(south,(by+1)*mult-1);
    for(let x=x0;x<=x1;x++)for(let y=y0;y<=y1;y++){
      const layers={};
      for(const {name,min,store} of sources){
        if(z<min)continue;
        const tile=store.getTile(z,x,y);
        if(!tile?.features.length)continue;
        const target=(layers[name]??={features:[]}).features;
        for(const feat of tile.features){
          if(z<12&&name==='road')target.push({...feat,tags:feat.tags.t?{k:feat.tags.k,t:1}:{k:feat.tags.k}});
          else target.push(feat);
        }
      }
      if(Object.keys(layers).length){
        const b=gzipSync(fromGeojsonVt(layers,{version:2,extent:4096}),{level:6});
        if(b.length>2000000)throw Error('Vector size '+[z,x,y,b.length]);
        index['v/'+[z,x,y].join('/')]=[pos,b.length];fs.writeSync(fd,b);pos+=b.length;
      }
    }
  }
  if(over||global.gc&&process.memoryUsage().heapUsed>700e6)global.gc?.();
}
fs.closeSync(fd);fs.writeFileSync('vectors.json',JSON.stringify({bounds,index}));
console.log('Vectors',Object.keys(index).length,pos);

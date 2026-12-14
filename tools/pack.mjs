import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createInterface} from 'node:readline';
import {gzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {fromGeojsonVt} from '../node_modules/@maplibre/vt-pbf/dist/index.es.js';
process.chdir(fileURLToPath(new URL('../build/',import.meta.url)));
const json=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const data=json('terrain.json'),v=json('vectors.json');
const bytes={d:fs.statSync('terrain.dat').size,v:fs.statSync('vectors.dat').size,c:0,s:0};
let pos=bytes.d;
for(const [key,[off,size]] of Object.entries(v.index))data[key]=[pos+off,size];
pos+=bytes.v;
const fd=fs.openSync('labels.dat','w');
function save(name,buf){
  const b=gzipSync(buf,{level:6});
  if(b.length>2e6)throw Error('oversize '+name+' '+b.length);
  data[name]=[pos,b.length];pos+=b.length;
  bytes[name[0]]+=b.length;fs.writeSync(fd,b);
}
save('s',fs.readFileSync('search.json'));
for await (const line of createInterface({input:fs.createReadStream('lines.ndjson'),crlfDelay:Infinity})){
  const [key,arr]=JSON.parse(line);
  save(key,fromGeojsonVt({iso:{features:arr.map(([h,geometry])=>({type:2,geometry,tags:{h}}))}},{version:2,extent:4096}));
}
fs.closeSync(fd);
const header={format:'YAN1',name:'京津冀',revision:7,bounds:v.bounds,source:'Geofabrik Hebei 2026-12-12 / Copernicus GLO-30',fine:json('fine.json'),counts:json('counts.json'),bytes,tiles:data};
const index=Buffer.from(JSON.stringify(header)),prefix=Buffer.alloc(8);
prefix.write('YAN1');prefix.writeUInt32LE(index.length,4);
const file='../京津冀.bjmap';
const stream=fs.openSync(file+'.next','w');
const hash=createHash('sha256');
function write(b){hash.update(b);fs.writeSync(stream,b)}
write(prefix);write(index);
for(const f of ['terrain.dat','vectors.dat','labels.dat'])for await (const b of fs.createReadStream(f))write(b);
fs.closeSync(stream);
const total=fs.statSync(file+'.next').size;
if(total!==index.length+8+pos||index.length>=4e6)throw Error('Invalid index');
fs.renameSync(file+'.next',file);
const result={bytes,index:index.length+8,total,sha256:hash.digest('hex'),counts:header.counts,entries:Object.keys(data).length};
fs.writeFileSync('../check/pack.json',JSON.stringify(result,null,2));
console.log(bytes,total,result.entries);

'use strict';
// Read only the index at open time. Compressed buffers are cloned before transfer to GL workers.
const ioStats={native:[],read:[],gzip:[],hit:0,miss:0,bytes:0,wait:0,
  push(k,x){const a=this[k];a.push(x);if(a.length>100)a.shift()}};
const utf=new TextDecoder();
class Archive{
  constructor(size,read){this.size=size;this.read=read;this.dem=new Map();this.pending=new Map();this.readBytes=0}
  static file(file){return new Archive(file.size,(p,len)=>file.slice(p,p+len).arrayBuffer())}
  static async local(){
    const request=async(p,len)=>{
      const r=await fetch('region?at='+p+'&size='+len,{cache:'no-store'});
      if(!r.ok)throw Error('地图包读取失败');
      if(r.headers.has('X-Yan-Read'))ioStats.push('native',Number(r.headers.get('X-Yan-Read')));
      return r.arrayBuffer();
    };
    const size=Number(await (await fetch('length',{cache:'no-store'})).text());
    return new Archive(size,request);
  }
  async open(){
    const invalid=()=>{throw Error('请选择完整的山里灵活 .bjmap 地图包')};
    if(!Number.isSafeInteger(this.size)||this.size<16)invalid();
    const p=new DataView(await this.read(0,8)),n=p.getUint32(4,true);
    if(p.getUint32(0)!==0x59414e31||n>4e6||n+8>this.size)invalid();
    const h=JSON.parse(utf.decode(await this.read(8,n)));
    if(h.format!=='YAN1'||!Array.isArray(h.bounds)||h.bounds.length!==4||!h.bounds.every(Number.isFinite)||!h.tiles?.s)invalid();
    this.base=8+n;this.tiles=h.tiles;this.bounds=h.bounds;this.name=String(h.name||"地图");this.revision=h.revision||3;this.fine=h.fine;
    let profiles=h.tunnels;
    let offset=0;
    for(const [key,[pos,len]] of Object.entries(this.tiles)){
      if(!/^(s|p|[dvch]\/\d+\/\d+\/\d+)$/.test(key)||!Number.isInteger(len)||len<1||len>2e6||pos!==offset)invalid();
      offset+=len;
    }
    if(offset+this.base!==this.size)invalid();
    if(this.tiles.p)profiles=JSON.parse(utf.decode(await this.tile("p")));
    this.tunnels=Array.isArray(profiles)?profiles.filter(r=>Array.isArray(r)&&typeof r[0]==='string'&&
      Number.isInteger(r[1])&&Array.isArray(r[2])&&r[2].length>=2&&r[2].every(p=>Array.isArray(p)&&p.length===3&&p.every(Number.isFinite))):[];
    this.catalog=JSON.parse(utf.decode(await this.tile('s')));
    if(!Array.isArray(this.catalog)||!this.catalog.every(a=>Array.isArray(a)&&typeof a[0]==='string'&&Number.isFinite(a[1])&&Number.isFinite(a[2])))invalid();
    if(!(this.bounds[0]<this.bounds[2]&&this.bounds[1]<this.bounds[3])||this.bounds.some((n,i)=>Math.abs(n)>(i%2?85.05113:180)))invalid();
    return this;
  }
  async tile(key){
    const entry=this.tiles[key];
    if(!entry)return new ArrayBuffer(0);
    if(this.dem.has(key)){ioStats.hit++;return this.dem.get(key).slice(0)}
    if(this.pending.has(key))return (await this.pending.get(key)).slice(0);
    const [p,n]=entry;
    const task=(async()=>{
      const start=performance.now();ioStats.miss++;ioStats.wait++;
      let buffer;
      try{buffer=await this.read(this.base+p,n)}finally{ioStats.wait--}
      ioStats.push('read',performance.now()-start);ioStats.bytes+=n;
      if(buffer.byteLength!==n)throw Error('地图包内容不完整');
      this.readBytes+=n;
      if(key[0]==='h')return buffer;
      if(key[0]==='d'){
        if(this.dem.size>=48)this.dem.delete(this.dem.keys().next().value);
        this.dem.set(key,buffer);
        return buffer;
      }
      const gz=performance.now();const decoded=new Blob([buffer]).stream().pipeThrough(new DecompressionStream('gzip'));
      const result=await new Response(decoded).arrayBuffer();ioStats.push("gzip",performance.now()-gz);return result;
    })();
    this.pending.set(key,task);
    try{return (await task).slice(0)}finally{this.pending.delete(key)}
  }
  isOcean(lon,lat){
    return this.fine?.ocean?.includes(Math.floor(lon)+','+Math.floor(lat))??false;
  }
  resolution(lon,lat){
    if(this.fine?.cells)return this.fine.cells[Math.floor(lon)+','+Math.floor(lat)]??null;
    const u=(lon-115)*3600,v=(42-lat)*3600;
    if(this.fine?.areas?.some(([x,y,r,b])=>u>=x&&u<r&&v>=y&&v<b))return 30;
    if(!this.fine&&lon>115.6594&&lon<116.372&&lat>39.635&&lat<40.1837)return 30;
    return lon<116.7204&&lat<40.4484?60:lon<117.4176&&lat<40.9745?120:240;
  }
  async elevation(lon,lat){
    if(this.isOcean(lon,lat))return 0;
    if(!this.resolution(lon,lat))return null;
    const x=(lon+180)/360*4096,y=(1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)*2048;
    const raw=await this.tile('d/12/'+Math.floor(x)+'/'+Math.floor(y));
    if(!raw.byteLength)return null;
    const bmp=await createImageBitmap(new Blob([raw],{type:new Uint8Array(raw)[0]===82?'image/webp':'image/png'}));
    const ctx=document.createElement('canvas').getContext('2d');
    ctx.drawImage(bmp,Math.floor((x%1)*256),Math.floor((y%1)*256),1,1,0,0,1,1);
    bmp.close();const a=ctx.getImageData(0,0,1,1).data;
    return a[0]*256+a[1]-32768;
  }
}
function stored(file){
  return new Promise((ok,no)=>{
    const op=indexedDB.open('shanli06',1);
    op.onupgradeneeded=()=>op.result.createObjectStore('archive');
    op.onerror=()=>no(op.error);
    op.onsuccess=()=>{
      const db=op.result;
      const tx=db.transaction('archive',file===undefined?'readonly':'readwrite');
      const store=tx.objectStore('archive');
      const req=file===undefined?store.get('maps'):store.put(file,'maps');
      tx.oncomplete=()=>{db.close();ok(req.result)};
      tx.onabort=()=>{db.close();no(tx.error)};
    };
  });
}

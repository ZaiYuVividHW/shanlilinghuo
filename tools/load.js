(async()=>{
 const tests=[[114.88,40.81],[119.6,39.93],[114.49,36.61],[114.5,38.04],[115.45423,40.03091],[115.88,40.0089]];
 const out=[];
 for(const center of tests){
  const bytes=ioStats.bytes,started=performance.now();
  map.jumpTo({center,zoom:13.15,pitch:59,bearing:3});
  let stable=0;
  while(stable<3){
   await new Promise(resolve=>{map.once('render',resolve);map.triggerRepaint()});
   stable=map.loaded()&&!ioStats.wait?stable+1:0;
   if(performance.now()-started>10000)throw Error('load timeout');
  }
  out.push({center,ms:Math.round(performance.now()-started),bytes:ioStats.bytes-bytes});
 }
 return out
})()

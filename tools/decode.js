(async()=>{
 const keys=Object.keys(archive.tiles).filter(k=>k.startsWith('d/')).filter((k,i)=>i%103===0);
 let size=0;
 const data=[];
 for(const k of keys){
   const b=await archive.tile(k);size+=b.byteLength;
   data.push(new Blob([b],{type:new Uint8Array(b)[0]===82?'image/webp':'image/png'}))
 }
 const ctx=document.createElement('canvas').getContext('2d',{willReadFrequently:true});
 ctx.canvas.width=ctx.canvas.height=256;
 const time=[],sums=[];
 for(let r=0;r<3;r++){
   const start=performance.now();
   for(let j=0;j<data.length;j+=4){
     const images=await Promise.all(data.slice(j,j+4).map(b=>createImageBitmap(b)));
     for(const im of images){
       ctx.drawImage(im,0,0);im.close();
       const pixels=ctx.getImageData(0,0,256,256).data;
       if(r===0)sums.push(crypto.subtle.digest('SHA-256',pixels).then(a=>Array.from(new Uint8Array(a)).map(b=>b.toString(16).padStart(2,'0')).join('')))
     }
   }
   time.push(performance.now()-start);
 }
 return {keys,size,time,sha256:await Promise.all(sums)}
})()

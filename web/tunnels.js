'use strict';
// With no measured tunnel grades we draw between portal elevations, never at
// the elevation of the intervening ridge. This canvas is intentionally translucent.
function hasProfiles(a){return !!a?.tunnels?.length}
function showProfiles(a,p){return hasProfiles(a)&&p.three}
function tunnelFilter(active){
  return active?['==',['get','t'],-1]:['has','t'];
}
// Visibility is sampled from the displayed terrain. No GPU readback and no
// extra archive requests. Work in unexaggerated metres and z12 pixel space.
function tunnelSight(m,t,scale){
  const Q=1048576,cam=maplibregl.MercatorCoordinate.fromLngLat(t.getCameraLngLat());
  const eyeX=cam.x*Q,eyeY=cam.y*Q,eyeZ=t.getCameraAltitude()/scale;
  const cells=new Map();
  let ceiling=0,maxZ=0,minZ=13,last=null;
  for(const tm of [m.terrain.tileManager.tileManager,m.style.tileManagers.shade]){
    if(!tm)continue;
    for(const key of tm.getRenderableIds()){
      const tile=tm.getTileByID(key),d=tile?.dem;
      if(!d||d.dim!==256)continue;
      const {x,y,z}=tile.tileID.canonical;
      if(z>12)continue;
      const id=z*16777216+x*4096+y;
      if(cells.has(id))continue;
      const span=2**(20-z);
      cells.set(id,{x:x*span,y:y*span,w:span,inv:256/span,buf:d.data,stride:d.stride,z});
      ceiling=Math.max(ceiling,d.max+2);maxZ=Math.max(maxZ,z);minZ=Math.min(minZ,z)
    }
  }
  // Traverse a tile at a time. Read only the current tile's inner loop,
  // with a one-pixel halo for interpolation across its edge.
  const step=.95*2**(12-maxZ),span=2**(20-maxZ);
  return function visible(x,y,z){
    if(!cells.size)return false;
    x*=Q;y*=Q;
    const n=Math.max(1,Math.ceil(Math.max(Math.abs(eyeX-x),Math.abs(eyeY-y))/step));
    const dx=(eyeX-x)/n,dy=(eyeY-y)/n,dz=(eyeZ-z)/n;
    let clear=false,peak=-Infinity,trough=Infinity;
    for(let k=0;k<=n;){
      if(dz>0&&z>ceiling)return true;
      let cell=last;
      if(!cell||cell.z!==maxZ||x<cell.x||y<cell.y||x>=cell.x+cell.w||y>=cell.y+cell.w){
        let size=span;
        for(let level=maxZ;level>=minZ;level--,size*=2){
          cell=cells.get(level*16777216+Math.floor(x/size)*4096+Math.floor(y/size));
          if(cell)break;
        }
        if(!cell)return false;
        last=cell
      }
      const inv=cell.inv,d=cell.buf,stride=cell.stride;
      const du=dx*inv,dv=dy*inv;
      let u=(x-cell.x)*inv,v=(y-cell.y)*inv;
      const end=cell.z===maxZ?n:k;
      do{
        const i=u|0,j=v|0,a=u-i,b=v-j,p=(j+1)*stride+i+1,q=p+stride;
        // Terrarium encoding, little-endian RGBA, YAN1 elevations in integer metres.
        const h00=((d[p]&255)<<8)+(d[p]>>8&255);
        const h10=((d[p+1]&255)<<8)+(d[p+1]>>8&255);
        const h01=((d[q]&255)<<8)+(d[q]>>8&255);
        const h11=((d[q+1]&255)<<8)+(d[q+1]>>8&255);
        const delta=(h00+(h10-h00)*a)*(1-b)+(h01+(h11-h01)*a)*b-32768-z;
        if(clear){
          if(delta>1.5)return false;
        }else if(delta < -1.5)clear=true;
        else{
          if(delta>trough+30)return false;
          if(delta>peak)peak=delta;
          if(delta<peak-30&&delta<trough)trough=delta
        }
        u+=du;v+=dv;z+=dz;k++;
      }while(k<=end&&u>=0&&v>=0&&u<256&&v<256);
      x=eyeX-(n-k)*dx;y=eyeY-(n-k)*dy;
    }
    return true
  }
}

function tunnelOverlay(m,a){
  const canvas=$('sections');canvas.hidden=true;
  if(!hasProfiles(a))return ()=>null;
  const lines=a.tunnels.map(([name,k,pts])=>{
    const xyz=pts.map(([lng,lat,h])=>[(lng+180)/360,(1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)/2,h,lng,lat]);
    const xs=xyz.map(p=>p[0]),ys=xyz.map(p=>p[1]);
    return {name,k,xyz,w:Math.min(...xs),e:Math.max(...xs),n:Math.min(...ys),s:Math.max(...ys)};
  });
  // Keep the per-frame cost proportional to nearby tunnels.
  const bins=new Map();
  for(const road of lines){
    for(let i=Math.floor(road.w*4096);i<=Math.floor(road.e*4096);i++)
      for(let j=Math.floor(road.n*4096);j<=Math.floor(road.s*4096);j++){
        const key=i*8192+j;
        if(!bins.has(key))bins.set(key,[]);
        bins.get(key).push(road);
      }
  }
  let hits=[];
  const ctx=canvas.getContext('2d');
  m.on('render',()=>{
    const t=m.transform,M=t?._pixelMatrix3D;
    hits=[];
    if(!showProfiles(a,pref)||!M||!m.terrain){canvas.hidden=true;return}
    const w=t.width,h=t.height,r=Math.min(devicePixelRatio,1.5);
    if(!w||!h)return;
    const width=Math.round(w*r),height=Math.round(h*r);
    if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height}
    canvas.hidden=false;
    ctx.setTransform(r,0,0,r,0,0);ctx.clearRect(0,0,w,h);
    const size=t.worldSize,cx=(t.center.lng+180)/360,cy=(1-Math.asinh(Math.tan(t.center.lat*Math.PI/180))/Math.PI)/2;
    const range=(w+6*h)/size;
    const dark=pref.theme==='night';
    ctx.lineCap='round';ctx.lineJoin='round';
    const local=new Set();
    for(let i=Math.floor((cx-range)*4096);i<=Math.floor((cx+range)*4096);i++)
      for(let j=Math.floor((cy-range)*4096);j<=Math.floor((cy+range)*4096);j++){
        const bucket=bins.get(i*8192+j);
        if(bucket)for(const road of bucket)local.add(road)
      }
    let sight=null;
    for(const road of local){
      if(road.k>=5&&t.zoom<13||road.k===4&&t.zoom<12)continue;
      if(road.e<cx-range||road.w>cx+range||road.n>cy+range||road.s<cy-range)continue;
      const path=new Path2D();
      let prev=null,visible=false,pen=false;
      for(const p of road.xyz){
        const x=p[0]*size,y=p[1]*size,z=p[2]*pref.factor;
        const depth=M[3]*x+M[7]*y+M[11]*z+M[15];
        if(depth<1||depth>t.farZ){prev=null;pen=false;continue}
        const X=(M[0]*x+M[4]*y+M[8]*z+M[12])/depth,Y=(M[1]*x+M[5]*y+M[9]*z+M[13])/depth;
        let endOK;
        if(prev){
          const dx=X-prev.X,dy=Y-prev.Y;
          let l=0,r=1;
          if(dx){const a=-prev.X/dx,b=(w-prev.X)/dx;l=Math.max(l,Math.min(a,b));r=Math.min(r,Math.max(a,b))}
          else if(X<0||X>w)r=-1;
          if(dy){const a=-prev.Y/dy,b=(h-prev.Y)/dy;l=Math.max(l,Math.min(a,b));r=Math.min(r,Math.max(a,b))}
          else if(Y<0||Y>h)r=-1;
          if(l<r){
            if(l>0)pen=false;
            if(!sight)sight=tunnelSight(m,t,pref.factor);
            const q=prev.p;
            const at=k=>{const f=k*prev.depth/((1-k)*depth+k*prev.depth);
              return [q[0]+(p[0]-q[0])*f,q[1]+(p[1]-q[1])*f,q[2]+(p[2]-q[2])*f,
                      q[3]+(p[3]-q[3])*f,q[4]+(p[4]-q[4])*f]};
            const n=Math.max(1,Math.ceil(Math.hypot(dx,dy)*(r-l)/8));
            let a=at(l),ax=prev.X+dx*l,ay=prev.Y+dy*l,ok=l===0&&prev.ok!==undefined?prev.ok:sight(a[0],a[1],a[2]);
            for(let j=1;j<=n;j++){
              const f=l+(r-l)*j/n,b=at(f),bx=prev.X+dx*f,by=prev.Y+dy*f;
              const next=sight(b[0],b[1],b[2]);
              if(ok&&next){
                if(!pen)path.moveTo(ax,ay);
                path.lineTo(bx,by);visible=true;pen=true;
                hits.push({road,prev:{X:ax,Y:ay,p:a},X:bx,Y:by,p:b})
              }else pen=false;
              ok=next;ax=bx;ay=by;a=b
            }
            if(r<1)pen=false;else endOK=ok;
          }else pen=false;
        }
        prev={X,Y,p,depth,ok:endOK};
      }
      if(!visible)continue;
      const width=Math.max(1.1,(t.zoom-9)*.56);
      ctx.lineWidth=width+2;ctx.strokeStyle=dark?'#0e203832':'#fff8e72e';ctx.setLineDash([]);ctx.stroke(path);
      ctx.lineWidth=width;ctx.strokeStyle=dark?'#e3d0ff66':'#51436966';ctx.setLineDash([width*2.8,width*1.9]);ctx.stroke(path);
    }
  });
  return (x,y,d)=>{
    let best=null;
    for(const {road,prev,X,Y,p} of hits){
      const dx=X-prev.X,dy=Y-prev.Y;
      const f=Math.max(0,Math.min(1,((x-prev.X)*dx+(y-prev.Y)*dy)/(dx*dx+dy*dy||1)));
      const err=Math.hypot(x-prev.X-f*dx,y-prev.Y-f*dy);
      if(err<d){
        const at=i=>prev.p[i]+f*(p[i]-prev.p[i]);
        d=err;best=[at(3),at(4),road.name||'隧道','隧道示意 · 按两端高度估算，下方为地表海拔'];
      }
    }
    return best;
  };
}

"""Build a continuous multi-resolution sampling grid. Unknown cells never generate contours."""
from pathlib import Path
import numpy as np, math, contourpy,json,shapely as sh
from PIL import Image
from functools import lru_cache
from scipy.ndimage import map_coordinates
base=Path(__file__).resolve().parents[1]
out=base/'build'
bounds=[113.4,36,120,42.7]
cells={tuple(map(int,k.split(','))):v for k,v in json.loads((out/'fine.json').read_text())['cells'].items()}
@lru_cache(18)
def grid(x,y,level):
    a=np.load(out/f'dem-{x}-{y}.npy',mmap_mode='r')
    while len(a)>level and len(a)%2==0:
        a=(a[::2,::2]+a[1::2,::2]+a[::2,1::2]+a[1::2,1::2])*.25
    return a
def sample(z,x,y,pix):
    lon=(x+pix/256)/2**z*360-180
    lat=np.degrees(np.arctan(np.sinh(np.pi*(1-2*(y+pix/256)/2**z))))
    level=max(113,3600//2**(12-z))
    total=np.zeros((260,260),dtype='f4')
    weights=np.zeros_like(total)
    valid=np.zeros_like(total,dtype=bool)
    for i in range(max(113,int(lon[0]-.015)),min(120,int(lon[-1]+.015)+1)):
      for j in range(max(36,int(lat[-1]-.015)),min(43,int(lat[0]+.015)+1)):
        if (i,j) not in cells:continue
        a=grid(i,j,level)
        u=lon-i;v=j+1-lat
        valid|=((v>0)&(v<=1))[:,None]&((u>=0)&(u<1))[None,:]
        r=max(1/level,1/900)
        wx=np.clip(.5+np.minimum(u,1-u)/(2*r),0,1)
        wy=np.clip(.5+np.minimum(v,1-v)/(2*r),0,1)
        if not wx.any() or not wy.any():continue
        m=(wy[:,None]*wx[None,:]).astype('f4')
        q=map_coordinates(a,np.meshgrid((v+1/7200)*len(a)-.5,(u+1/7200)*len(a)-.5,indexing='ij'),order=1,mode='nearest')
        total+=m*q;weights+=m
    np.divide(total,weights,out=total,where=weights>0)
    # No source tile or seabed heights here. Suppress edge bleed and contours.
    sea=((lat>=38)&(lat<39))[:,None]&((lon>=119)&(lon<120))[None,:]
    total[sea]=0
    return total,valid
def tile(lon,lat,z):
    return int((lon+180)/360*2**z),int((1-math.asinh(math.tan(math.radians(lat)))/math.pi)*2**(z-1))
axis=(np.arange(-2,258)+.5)*16
with (out/'terrain.dat').open('wb') as fw,(out/'lines.ndjson').open('w') as contours:
    index={}
    for z in range(7,13):
        x0,y0=tile(bounds[0],bounds[3],z)
        x1,y1=tile(bounds[2],bounds[1],z)
        for x in range(x0,x1+1):
            for y in range(y0,y1+1):
                a,valid=sample(z,x,y,np.arange(-2,258)+.5)
                height=np.rint(a[2:-2,2:-2]).astype('int32')+32768
                rgb=np.zeros((256,256,3),np.uint8)
                rgb[:,:,0]=height>>8;rgb[:,:,1]=height&255
                start=fw.tell()
                Image.fromarray(rgb).save(fw,format='PNG',compress_level=4)
                index[f'd/{z}/{x}/{y}']=[start,fw.tell()-start]
                if z<10 or not valid.any():continue
                step=[200,100,20][z-10]
                c=contourpy.contour_generator(x=axis,y=axis,z=np.ma.array(a,mask=~valid))
                lines=[]
                for value in range(max(step,math.ceil(a.min()/step)*step),int(a.max())+1,step):
                    parts=c.lines(value)
                    if not parts:continue
                    pts=sh.simplify(sh.linestrings(np.concatenate(parts),indices=np.repeat(np.arange(len(parts)),[len(p) for p in parts])),4,preserve_topology=False)
                    paths=[np.rint(sh.get_coordinates(line)).astype(int).tolist() for line in pts[sh.length(pts)>20]]
                    if paths:lines.append([value,paths])
                if lines:contours.write(json.dumps([f'c/{z}/{x}/{y}',lines],separators=(',',':'))+'\n')
        print(z,len(index),fw.tell(),flush=True)
(out/'terrain.json').write_text(json.dumps(index))


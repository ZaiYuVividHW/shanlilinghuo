"""Build illustrative centre lines for through-mountain road tunnels from OSM.
Only endpoint heights are known, so interpolate the grade by cumulative length."""
from pathlib import Path
import json, math, struct, hashlib, io, shutil, sys, gzip
from functools import lru_cache
from PIL import Image
root=Path(__file__).resolve().parents[1]
roads=Path(sys.argv[1]) if len(sys.argv)>1 else root/'build/road.ndjson'
pack=root/'京津冀.bjmap'
manifest=root/'check/pack.json'
meta=json.loads(manifest.read_text(encoding='utf8'))
with pack.open('rb') as f:
    assert hashlib.file_digest(f,'sha256').hexdigest()==meta['sha256']
f=pack.open('rb')
assert f.read(4)==b'YAN1'
n=struct.unpack('<I',f.read(4))[0]
header=json.loads(f.read(n))
@lru_cache(16)
def dem(tx,ty):
    key=f'd/12/{tx}/{ty}'
    if key not in header['tiles']:return None
    p,size=header['tiles'][key]
    f.seek(8+n+p)
    return Image.open(io.BytesIO(f.read(size))).convert('RGB')
def elevation(pt):
    lon,lat=pt
    x=(lon+180)/360*4096
    y=(1-math.asinh(math.tan(math.radians(lat)))/math.pi)*2048
    tile=dem(int(x),int(y))
    if tile is None:return None
    r,g,_=tile.getpixel((int(x*256)%256,int(y*256)%256))
    return r*256+g-32768
lines=[]
for line in roads.open(encoding='utf8'):
    if '"t":1' not in line:continue
    tags,geo=map(json.loads,line.split('\t'))
    points=geo['coordinates']
    a,b=elevation(points[0]),elevation(points[-1])
    if a is None or b is None:continue
    if any(f'{int(x)},{int(y)}' not in header['fine']['cells'] for x,y in points):continue
    scale=math.cos(math.radians(points[0][1]))
    lengths=[0.]
    for p,q in zip(points,points[1:]):
        lengths.append(lengths[-1]+111319*math.hypot((p[0]-q[0])*scale,p[1]-q[1]))
    if lengths[-1]<1:continue
    lines.append([tags.get('n',''),tags['k'],[[x,y,round(a+(b-a)*d/lengths[-1],1)] for (x,y),d in zip(points,lengths)]])
profile=gzip.compress(json.dumps(lines,ensure_ascii=False,separators=(',',':')).encode(),compresslevel=6,mtime=0)
assert len(profile)<2e6 and 'p' not in header['tiles']
header['tiles']['p']=[pack.stat().st_size-n-8,len(profile)]
header['bytes']['p']=len(profile)
meta.update(bytes=header['bytes'],entries=len(header['tiles']))
index=json.dumps(header,ensure_ascii=False,separators=(',',':')).encode()
out=pack.with_suffix('.next')
with out.open('wb') as dest:
    dest.write(b'YAN1'+struct.pack('<I',len(index))+index)
    f.seek(n+8)
    shutil.copyfileobj(f,dest)
    dest.write(profile)
f.close()
assert len(index)<4000000 and out.stat().st_size==pack.stat().st_size+len(index)-n+len(profile)
out.replace(pack)
with pack.open('rb') as f:
    meta.update(sha256=hashlib.file_digest(f,'sha256').hexdigest(),index=len(index)+8,total=pack.stat().st_size,tunnelProfiles=len(lines))
manifest.write_text(json.dumps(meta,indent=2,ensure_ascii=False),encoding='utf8')
print('Portal profiles',len(lines),'Jingwei',sum('京蔚' in l[0] for l in lines),'total',pack.stat().st_size)


"""Resolve 1-degree Copernicus tiles from local TIFFs and checked COG overviews."""
from pathlib import Path
from PIL import Image
import hashlib,json,math,sys
import numpy as np
import rasterio
from rasterio.io import MemoryFile
root=Path(__file__).resolve().parents[1]
out=root/'build'
cache=root/'build/cog-cache'
locations=[root/'DEM']
def sha(path):
    with path.open('rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()
required=json.loads((root/'check/required.json').read_text(encoding='utf8'))
known={(i['x'],i['y']) for i in required}
verified=json.loads((root/'check/verified-local.json').read_text(encoding='utf-8-sig'))
records=[]
for y in range(36,43):
 for x in range(113,120):
    if (x,y)==(119,38):continue
    name=f'Copernicus_DSM_COG_10_N{y}_00_E{x}_00_DEM'
    folder=cache/name
    m=json.loads((folder/'metadata.json').read_text()) if folder.is_dir() else None
    a=None
    record={'x':x,'y':y,'url':f'https://copernicus-dem-30m.s3.amazonaws.com/{name}/{name}.tif','required':(x,y) in known}
    for d in locations:
        p=d/(name+'.tif')
        if not p.is_file():continue
        try:
            if m:
                with p.open('rb') as f:assert p.stat().st_size==m['size'] and hashlib.file_digest(f,'md5').hexdigest()==m['etag'].strip('"')
            with rasterio.open(p) as ds:
                assert ds.width==ds.height==3600 and ds.crs.to_epsg()==4326
                assert abs(ds.bounds.left-x)<.001 and abs(ds.bounds.bottom-y)<.001
                v=ds.read(1)
                assert np.isfinite(v).all() and v.min()>-500 and v.max()<4000
                h=sha(p)
                if p.name in verified and h!=verified[p.name]: raise ValueError('Hash mismatch')
                record.update(sha256=h,source='TIFF')
                a=v
            break
        except Exception as ex:print('Invalid TIFF',p,ex)
    if a is None and m:
        chunks=[]
        for chunk in sorted(folder.glob('*.bin')):
            if int(chunk.stem)!=len(chunks)*m['chunkBytes']:break
            data=chunk.read_bytes()
            assert hashlib.sha256(data).hexdigest()==m['ranges'][str(int(chunk.stem))]['sha256']
            chunks.append(data)
        raw=b''.join(chunks)
        with Image.open(folder/'000000000000.bin') as im:
            for j in range(1,4):
                im.seek(j)
                if max(p+s for p,s in zip(im.tag_v2[324],im.tag_v2[325]))>len(raw):continue
                with MemoryFile(raw) as mem,mem.open(overview_level=j-1) as ds:
                    a=ds.read(1)
                    assert a.shape==(im.width,im.width) and np.isfinite(a).all() and a.min()>-500 and a.max()<4000
                record.update(sha256=hashlib.sha256(raw).hexdigest(),source='checked COG prefix',prefixBytes=len(raw))
                break
    if a is not None:
        record['metres']=int(108000/a.shape[0])
        np.save(out/f'dem-{x}-{y}.npy',a.astype('float32',copy=False))
    else:record.update(source='missing',metres=None)
    if a is not None or record['required']:records.append(record)
(root/'check/elevation.json').write_text(json.dumps(records,indent=2),encoding='utf8')
if len(known)!=39 or not all(i['metres']==30 for i in records if i['required']):
    raise RuntimeError('0.7 needs 39 full GLO-30 TIFFs. See check/elevation.json.')
cells={str(i['x'])+','+str(i['y']):i['metres'] for i in records if i['metres']}
(out/'fine.json').write_text(json.dumps({'cells':cells,'ocean':['119,38'],'full':all(i['metres']==30 for i in records if i['required'])}))
from collections import Counter
print('Required cells',Counter(i['metres'] for i in records if i['required']))


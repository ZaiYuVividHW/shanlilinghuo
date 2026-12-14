"""Lossless, independently readable YAN1 tiles. Never overwrite the source map."""
from pathlib import Path
import io,struct,json,hashlib,zlib,gzip,sys,time,os,shutil
from concurrent.futures import ThreadPoolExecutor
from PIL import Image
root=Path(__file__).resolve().parents[1]
src=Path(sys.argv[1]) if len(sys.argv)>1 else root/'build/input.bjmap'
dest=root/'京津冀.bjmap'
work=root/'build'
work.mkdir(exist_ok=True)
def sha(p):
    with p.open('rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()
def encode(item):
    key,raw=item
    if key.startswith('d/'):
        with Image.open(io.BytesIO(raw)) as im:
            assert im.mode=='RGB' and im.size==(256,256)
            original=im.tobytes()
            buf=io.BytesIO()
            im.save(buf,'WEBP',lossless=True,method=3)
            compressed=buf.getvalue()
        if len(compressed)<len(raw):
            with Image.open(io.BytesIO(compressed)) as im:
                if im.tobytes()!=original:raise ValueError(key)
            return key,compressed,'webp'
        return key,raw,'png'
    data=gzip.decompress(raw)
    alt=gzip.compress(data,compresslevel=9,mtime=0)
    if len(alt)<len(raw):
        if gzip.decompress(alt)!=data:raise ValueError(key)
        return key,alt,'gzip9'
    return key,raw,'copy'
def readtiles(fp,idx,base):
    off=0
    for k,(p,n) in idx.items():
        assert p==off and fp.tell()==base+p
        raw=fp.read(n)
        assert len(raw)==n
        off+=n
        yield k,raw
    assert not fp.read(1)
def run():
    from itertools import islice
    scratch=work/'compact.dat'
    source_hash=sha(src)
    counts={};sizes={};tiles={};start=time.monotonic()
    with src.open('rb') as fp,scratch.open('wb') as data,ThreadPoolExecutor(max_workers=min(5,os.cpu_count() or 2)) as pool:
        magic,n=struct.unpack('<4sI',fp.read(8))
        assert magic==b'YAN1'
        h=json.loads(fp.read(n))
        itr=readtiles(fp,h['tiles'],8+n)
        while batch:=list(islice(itr,96)):
            for k,b,fmt in pool.map(encode,batch):
                counts[fmt]=counts.get(fmt,0)+1
                sizes[k[0]]=sizes.get(k[0],0)+len(b)
                tiles[k]=[data.tell(),len(b)]
                data.write(b)
            if len(tiles)%1920==0:print(len(tiles),data.tell(),round(time.monotonic()-start,2),flush=True)
    before=src.stat().st_size
    h.update(tiles=tiles,bytes=sizes,demEncoding='lossless-webp-or-png')
    index=json.dumps(h,ensure_ascii=False,separators=(',',':')).encode('utf8')
    tmp=work/'compact.next'
    with tmp.open('wb') as fo,scratch.open('rb') as fi:
        fo.write(struct.pack('<4sI',magic,len(index)));fo.write(index);shutil.copyfileobj(fi,fo,1024*1024)
    assert len(index)<4000000 and tmp.stat().st_size==8+len(index)+sum(sizes.values()) and tmp.stat().st_size<before
    assert src.resolve()!=dest.resolve()
    summary=dict(original=before,sourceSha256=source_hash,counts=counts,total=tmp.stat().st_size,
        saved=before-tmp.stat().st_size,sha256=sha(tmp),bytes=sizes,index=len(index)+8,entries=len(tiles))
    tmp.replace(dest)
    scratch.unlink()
    manifest=root/'check/pack.json'
    old=json.loads(manifest.read_text(encoding='utf8'))
    old.update({k:summary[k] for k in ('total','bytes','sha256','index','entries')})
    manifest.write_text(json.dumps(old,ensure_ascii=False,indent=2),encoding='utf8')
    (root/'check/compact.json').write_text(json.dumps(summary,indent=2),encoding='utf8')
    print(summary)
if __name__=='__main__':run()

"""Sequential, resumable GLO-30 downloads. --status and --list never go online."""
import argparse
import hashlib
import json
import os
import re
import sys
import time
from datetime import datetime
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen

base = Path(__file__).resolve().parents[1]
dest = base / 'DEM'
folders = [dest]

INTERVAL = 5

def digest(path, alg):
    with path.open('rb') as f:
        return hashlib.file_digest(f, alg).hexdigest()

def valid(p, info):
    if not p.is_file() or p.stat().st_size != info['size']:
        return False
    with p.open('rb') as f:
        if f.read(4) not in (b'II*\0', b'MM\0*'):
            return False
    return digest(p, 'md5') == info['md5']

def emit(kind, msg, percent=0, **extra):
    if args.events:
        print(json.dumps(dict(kind=kind, message=msg, i=index, total=total, tile=tile,
                              percent=percent, **extra), ensure_ascii=True), flush=True)
    elif kind in ('progress', 'wait'):
        print('\r'+msg.ljust(75), end='\n' if percent == 100 else '', flush=True)
    else:
        print(msg, flush=True)
    if not args.list and not args.status and kind not in ('progress','wait'):
        with (dest/'下载记录.txt').open('a', encoding='utf8') as f:
            f.write(f"{datetime.now().isoformat(timespec='seconds')} {tile} {msg}\n")

def find_local(row, name):
    known = row.get('sha256') if row.get('source')=='TIFF' else None
    known = known or verified.get(name)
    candidates = [folder / name for folder in folders if (folder / name).is_file()]
    for p in candidates:
        if known and digest(p,'sha256') == known:
            return p, True
    return (candidates[0] if candidates else None), False

def remember(p):
    verified[p.name] = digest(p,'sha256')
    temp = dest / 'verified.json.tmp'
    temp.write_text(json.dumps(verified,indent=2),encoding='utf8')
    temp.replace(dest / 'verified.json')

def wait_turn():
    if last_end is None:
        return
    for left in range(INTERVAL, 0, -1):
        remaining = last_end + INTERVAL - time.monotonic()
        if remaining <= 0:
            break
        if remaining > left - 1:
            emit('wait',f'间隔倒计时 {left} 秒 · 下一请求 {tile}',(INTERVAL-left)*100//INTERVAL)
            time.sleep(max(0, remaining - left + 1))

def fetch(url, name):
    p = dest/name
    part = dest/(name+'.part')
    state = dest/(name[:-4]+'.part.json')
    with urlopen(Request(url,method='HEAD',headers={'Accept-Encoding':'identity'}),timeout=18) as r:
        info = {'size':int(r.headers['Content-Length']),'md5':r.headers.get('ETag','').strip('"').lower()}
    size = info['size']
    if not re.fullmatch('[0-9a-f]{32}',info['md5']) or not 0<size<160000000:
        raise ValueError('无法核对远端文件大小或 MD5')
    for folder in folders:
        if valid(folder/name,info):
            remember(folder/name)
            return 'skip', str(folder/name)
    if p.exists():
        raise FileExistsError('同名 TIFF 校验不符，已保留原文件，请先检查')
    try:
        same = state.is_file() and json.loads(state.read_text()) == info
    except ValueError:
        same = False
    if part.exists() and (not same or part.stat().st_size > size):
        part.rename(part.with_name(part.name+'.old-'+str(time.time_ns())))
    state.write_text(json.dumps(info))
    at = part.stat().st_size if part.exists() else 0
    if at<size:
        headers = {'Accept-Encoding':'identity','If-Match':'"'+info['md5']+'"'}
        if at:
            headers['Range']=f'bytes={at}-'
        with urlopen(Request(url,headers=headers),timeout=50) as r:
            if r.status == 200:
                at = 0
            elif r.status!=206 or r.headers.get('Content-Range')!=f"bytes {at}-{size-1}/{size}":
                raise ValueError('续传位置异常，已停止写入')
            if r.headers.get('ETag','').strip('"').lower()!=info['md5']:
                raise ValueError('源文件版本变化')
            start = time.monotonic()
            last = -1
            with part.open('ab' if at else 'wb') as f:
                while True:
                    chunk = r.read(262144)
                    if not chunk:
                        break
                    if f.tell()+len(chunk)>size:
                        raise ValueError('响应超过预期大小')
                    f.write(chunk)
                    got,now = f.tell(),time.monotonic()
                    if now-last>=.25 or got==size:
                        rate=(got-at)/max(.001,now-start)
                        remaining=round((size-got)/max(rate,1))
                        emit('progress',f'{got/1e6:.1f} / {size/1e6:.1f} MB   {rate/1e6:.2f} MB/s   剩余约 {remaining} 秒',
                             got*100//size)
                        last=now
    emit('verify','正在校验文件大小、TIFF 文件头与 MD5')
    if not valid(part,info):
        if part.stat().st_size>=size:
            part.rename(part.with_name(part.name+'.bad-'+str(time.time_ns())))
        raise ValueError('完整性校验失败，未替换地图')
    part.rename(p)
    state.unlink(missing_ok=True)
    remember(p)
    return 'done', str(p)

def run():
    global index,tile,total,last_end,verified
    rows=[dict(r,required=True) for r in json.loads((base/'check/required.json').read_text(encoding='utf8'))]
    # Keep the original six land gaps accessible for users resuming a 0.6 download.
    original_gaps={(113,36),(114,36),(115,36),(119,39),(119,40),(119,41)}
    queue=[r for r in rows if r['required'] and (args.all or (r['x'],r['y']) in original_gaps)]
    total=len(queue)
    if args.list:
        for i,row in enumerate(queue,1):
            print(f"[{i}/{total}] {row['url']}")
        return 0
    if not args.status:
        dest.mkdir(exist_ok=True)
        if os.name=='nt':
            import msvcrt
            lock=(dest/'queue.lock').open('a+b')
            lock.seek(0)
            try:
                msvcrt.locking(lock.fileno(),msvcrt.LK_NBLCK,1)
            except OSError:
                emit('error','已有队列运行，未启动第二个下载。')
                return 2
    verified={}
    for file in [dest/'verified.json',base/'check/verified-local.json']:
        if file.is_file():
            verified.update(json.loads(file.read_text(encoding='utf-8-sig')))
    failed=[]
    skipped=done=missing=pending=0
    for index,row in enumerate(queue,1):
        tile=f"N{row['y']}_E{row['x']}"
        stem=f"Copernicus_DSM_COG_10_N{row['y']}_00_E{row['x']}_00_DEM"
        name=stem+'.tif'
        url=f'https://copernicus-dem-30m.s3.amazonaws.com/{stem}/{name}'
        if row['url']!=url:
            raise ValueError('来源地址不匹配')
        emit('start',f'[{index}/{total}] {tile} · 检查本地文件')
        path,verified_ok=find_local(row,name)
        if verified_ok:
            skipped+=1
            emit('skip','已校验，跳过 '+str(path))
            continue
        if args.status:
            part=dest/(name+'.part')
            if path:
                pending+=1
                emit('pending','本地有文件，待校验 '+str(path))
            else:
                missing+=1
                emit('missing',f'已下载 {part.stat().st_size/1e6:.2f} MB，待续传' if part.is_file() else '缺失')
            continue
        for attempt in range(1,4):
            wait_turn()
            emit('connect',f'第 {attempt} 次连接 · '+url)
            try:
                kind,where=fetch(url,name)
                done+=int(kind=='done')
                skipped+=int(kind=='skip')
                emit(kind,('完成 ' if kind=='done' else '已完整，跳过 ')+where)
                break
            except Exception as e:
                emit('error','本次失败 '+str(e))
                if attempt==3 or isinstance(e,FileExistsError) or (isinstance(e,HTTPError) and e.code in (403,404)):
                    failed.append(url)
                    break
            finally:
                last_end=time.monotonic()
    if args.status:
        emit('summary',f'离线检查 {total} 张 · 已校验 {skipped} · 待校验 {pending} · 缺失或未完成 {missing}',100)
        return 0
    emit('summary',f'队列结束 · 新下载 {done} · 已有 {skipped} · 失败 {len(failed)}',100)
    if failed:
        emit('error','可重开续传，失败直链如下\n'+'\n'.join(failed))
        return 1
    return 0

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--all',action='store_true')
    parser.add_argument('--events',action='store_true')
    group=parser.add_mutually_exclusive_group()
    group.add_argument('--status',action='store_true')
    group.add_argument('--list',action='store_true')
    args=parser.parse_args()
    index=total=0
    tile=''
    last_end=None
    try:
        sys.exit(run())
    except KeyboardInterrupt:
        emit('error','已暂停，重开可续传')
        sys.exit(130)
    except Exception as e:
        emit('error',str(e))
        sys.exit(1)

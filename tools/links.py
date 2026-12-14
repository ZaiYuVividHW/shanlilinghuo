from pathlib import Path
import shapely as sh
import json
root=Path(__file__).resolve().parents[1]
region=sh.union_all([sh.make_valid(sh.from_geojson(p.read_text(encoding='utf8'))) for p in (root/'build').glob('area-*.json')])
cache=root/'build/cog-cache'
records=[]
groups=[[],[],[]]
for y in range(36,43):
 for x in range(113,120):
    if not region.intersects(sh.box(x,y,x+1,y+1)):continue
    # N38_E119 is the Bohai Sea. The province polygon includes offshore waters.
    if (x,y)==(119,38): continue
    stem=f'Copernicus_DSM_COG_10_N{y}_00_E{x}_00_DEM'
    url=f'https://copernicus-dem-30m.s3.amazonaws.com/{stem}/{stem}.tif'
    local=any((d/(stem+'.tif')).is_file() for d in [root/'DEM'])
    k=2 if local else 1 if (cache/stem).is_dir() else 0
    records.append(dict(x=x,y=y,stem=stem,url=url))
    groups[k].append(f'<a href="{url}" target="_blank" rel="noopener">N{y}　E{x}</a>')
(root/'check/required.json').write_text(json.dumps(records,indent=2))
html="""<!doctype html><html lang="zh"><meta charset="utf-8"><title>山里灵活 · 京津冀高程</title>
<style>body{max-width:840px;margin:5vh auto;padding:0 20px;font:16px/1.7 system-ui;color:#173b36;background:#f6f6f0}a{display:inline-block;padding:9px 16px;margin:4px;border-radius:8px;background:#105447;color:white;text-decoration:none}a:visited{background:#67867f}small{display:block}h2{font-size:19px;margin-bottom:4px}</style>
<h1>京津冀高程补齐</h1><p>每个按钮直达 Copernicus GLO-30 的 AWS 原始 TIFF。保留原文件名，放在本页所在 DEM 目录即可。访问过的链接会变浅，实际完整性在重新制包时检查。</p>"""
for title,items in zip(['优先补齐 · 南部和东部','提升精度 · 已有低分辨率缓存','本机已有原图'],groups):
 html+='<h2>'+title+'（'+str(len(items))+'）</h2>'+''.join(items)
(root/'DEM/京津冀高程下载.html').write_text(html+'<p>目录按三省市 OSM 边界与一度图幅相交情况生成。N38_E119 为渤海海域，不列入下载队列。</p></html>',encoding='utf8')
print([len(g) for g in groups])


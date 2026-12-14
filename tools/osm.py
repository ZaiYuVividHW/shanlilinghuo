"""Extract layers once, retaining reference coordinates in WGS84."""
from pathlib import Path
import json,osmium,hashlib,collections
import shapely as sh
root=Path(__file__).resolve().parents[1]
src=root/'data/hebei-261212.osm.pbf'
assert hashlib.file_digest(src.open('rb'),'sha256').hexdigest()=='e057de6d2be4e47f1b0fcb8a29cc738d646518dd6eb05d3542e378ccc24422b9'
out=root/'build'
out.mkdir(exist_ok=True)
f=osmium.geom.WKBFactory()
streams={}
counts=collections.Counter()
labels={}
roads={'motorway':0,'trunk':0,'primary':1,'secondary':2,'tertiary':3,'residential':4,'unclassified':4,'living_street':4,'pedestrian':4,'road':4,'track':6,'footway':6,'path':6,'steps':6,'bridleway':6,'cycleway':6}
places={'city':0,'town':2,'suburb':2,'village':4,'hamlet':4,'neighbourhood':6,'quarter':5,'locality':5}
paths={'path':1,'footway':2,'track':3,'steps':4,'cycleway':5,'bridleway':6}
visibility={'excellent':1,'good':2,'intermediate':3,'bad':4,'horrible':5,'no':6}
def add(layer,k,g,name='',extra=None):
    if layer not in streams:streams[layer]=(out/(layer+'.ndjson')).open('w',encoding='utf8')
    item={'k':k}
    if extra:item.update(extra)
    if name:item['n']=name
    streams[layer].write(json.dumps(item,ensure_ascii=False,separators=(',',':'))+'\t'+g+'\n')
    counts[layer+str(k)]+=1
def label(n,t,g):
    if not n or len(n)>42:return
    k=places.get(t.get('place'))
    if t.get('natural')=='peak': k=3
    elif t.get('railway') in ('station','halt'):k=5
    elif t.get('natural') in ('saddle','spring','cave_entrance','waterfall') or t.get('tourism') in ('viewpoint','camp_site','attraction','museum','picnic_site') or t.get('amenity') in ('shelter','place_of_worship') or t.get('historic') in ('temple','monument','ruins') or t.get('leisure') in ('park','nature_reserve') or t.get('water') in ('lake','reservoir') or t.get('mountain_pass')=='yes':k=5
    if k is None:return
    x,y=g()
    if not (113.4<x<120 and 36<y<42.7):return
    key=(n,round(x,3),round(y,3))
    if key not in labels or k<labels[key][0]:labels[key]=(k,n,x,y)

for o in osmium.FileProcessor(src).with_locations().with_areas().with_filter(osmium.filter.EmptyTagFilter()):
    if o.is_relation() or not o.tags:continue
    t=dict(o.tags)
    n=t.get('name:zh') or t.get('name:zh-Hans') or t.get('name','')
    try:
        if o.is_node():
            if n and o.location.valid():label(n,t,lambda:(o.lon,o.lat))
        elif o.is_way():
            h=t.get('highway')
            if h and t.get('area')!='yes' and h not in ('construction','proposed','abandoned'):
                k=roads.get(h,5) if not h.endswith('_link') else max(2,roads.get(h[:-5],4))
                extra={}
                if h in paths:
                    extra['p']=paths[h]
                    counts['type_'+h]+=1
                    v=visibility.get(t.get('trail_visibility'),0)
                    if v:extra['v']=v
                    if h=='path':counts['visibility_'+str(v)]+=1
                    if t.get('access') in ('no','private') or t.get('foot') in ('no','private'):extra['restricted']=1
                if t.get('tunnel') in ('yes','building_passage','culvert'):
                    extra['t']=1
                    counts['tunnel']+=1
                    if '京蔚' in n:counts['jingweiTunnel']+=1
                add('road',k,sh.to_geojson(sh.from_wkb(f.create_linestring(o))),n or t.get('ref',''),extra)
            if t.get('waterway') in ('river','canal','stream','drain','ditch'):
                add('river',int(t['waterway'] not in ('river','canal')),sh.to_geojson(sh.from_wkb(f.create_linestring(o))),n)
            if t.get('railway') in ('rail','light_rail') and t.get('tunnel')!='yes':
                add('rail',0,sh.to_geojson(sh.from_wkb(f.create_linestring(o))))
        elif o.is_area():
            k=None
            if t.get('natural')=='water' or 'water' in t or t.get('landuse') in ('reservoir','basin') or t.get('waterway')=='riverbank':k=0
            elif t.get('natural') in ('wood','scrub','grassland') or t.get('landuse') in ('forest','grass','meadow','orchard') or t.get('leisure') in ('garden','park'):k=1
            elif t.get('landuse') in ('residential','industrial','commercial','retail'):k=2
            border=t.get('boundary')=='administrative' and t.get('admin_level') in ('4','6')
            if k is None and not n and not border:continue
            shape=sh.from_wkb(f.create_multipolygon(o))
            if shape.is_empty:continue
            if n:label(n,t,lambda:shape.representative_point().coords[0])
            if border and t.get('admin_level')=='4' and any(q in n for q in ('北京','天津','河北')):
                (out/('area-'+n+'.json')).write_text(sh.to_geojson(shape),encoding='utf8')
                print('boundary',n,shape.bounds,flush=True)
            if k==0 and shape.area>2e-8:
                add('land',k,sh.to_geojson(shape.simplify(.000012)))
    except (osmium.InvalidLocationError,RuntimeError,sh.errors.GEOSException):counts['invalid']+=1
catalog=[]
for k,n,x,y in sorted(labels.values()):
    add('place',k,json.dumps({'type':'Point','coordinates':[x,y]}),n)
    catalog.append([n,x,y,k])
for file in streams.values():file.close()
for file,data in [('search',catalog),('counts',counts)]:
    (out/(file+'.json')).write_text(json.dumps(data,ensure_ascii=False,separators=(',',':')),encoding='utf8')
print(counts)


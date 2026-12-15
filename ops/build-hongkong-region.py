"""Rebuild modern approach scenery from the pinned Geofabrik extract."""
import collections
import gzip
import hashlib
import json
import math
from pathlib import Path
import re
import sys

import osmium
from shapely import LineString, Polygon, STRtree, box, get_parts, union_all

root = Path(__file__).resolve().parents[1]
data = root/'game/src/airports/data'
source = root/'ops/assets/hongkong'
lock = json.loads((source/'source-lock.json').read_text())
osm = next(s for s in lock['sources'] if s['id'] == 'osm-modern')
pbf = Path(sys.argv[1])
digest = lambda b: hashlib.sha256(b).hexdigest()
if digest(pbf.read_bytes()) != osm['sha256']:
    raise ValueError('Wrong Geofabrik edition')
layout = json.loads((data/'hongkong-modern-v3.json').read_text())
districts = json.loads((data/'hongkong-neighborhoods.json').read_text())['vhhh/modern-v2']
existing = layout['osm']['features'] + districts['features']
skip = {f['id'] for f in existing + layout['link']['roads']}
footprints = [Polygon(f['geometry']).buffer(0) for f in existing if len(f['geometry']) >= 4
              and (f.get('district') or f.get('tags', {}).get('building'))]
index = STRtree(footprints)
bounds = lock['region']['bounds']
extent = box(*bounds)
buildings, roads, bridges = [], [], []
tiles = collections.defaultdict(list)
counts = collections.Counter()
shore = union_all([Polygon(f['geometry'], f.get('holes',[])).buffer(0)
                   for f in layout['osm']['features'] if f.get('tags',{}).get('water')=='sea']).boundary
coasts = []
heights = lock['region']['heightMetres']

def coords(r):
    return [[round((x-113.9)*1e6), round((y-22.3)*1e6)] for x,y in r.coords]

def rings(p):
    return [coords(r) for r in [p.exterior,*p.interiors]]

def number(t, key, default=0):
    n = re.match(r'[0-9.]+', t.get(key,''))
    return float(n[0]) if n else default

def tile(p):
    return (math.floor((p.x-113.9)/.014), math.floor((p.y-22.3)/.013))

def line_tiles(line):
    # Long ways cross cells. Clip once per grid square and retain common ends.
    left,bottom,right,top = line.bounds
    for x in range(math.floor((left-113.9)/.014), math.floor((right-113.9)/.014)+1):
        for y in range(math.floor((bottom-22.3)/.013), math.floor((top-22.3)/.013)+1):
            a,b = 113.9+x*.014,22.3+y*.013
            for part in get_parts(line.intersection(box(a,b,a+.014,b+.013))):
                if part.length > .000002:
                    yield (x,y),part

class Extract(osmium.SimpleHandler):
    def area(self,a):
        t = dict(a.tags)
        kind = t.get('building')
        yard = (t.get('amenity')=='parking' and t.get('parking','surface')=='surface'
                or t.get('landuse') in ('depot','port') or t.get('industrial') in ('depot','logistics','storage'))
        if not (kind or yard) or kind in ('no','roof','construction','ruins'): return
        fid = ('way/' if a.from_way() else 'relation/')+str(a.orig_id())
        if fid in skip: return
        for k,r in enumerate(a.outer_rings()):
            if not (bounds[0]<r[0].lon<bounds[2] and bounds[1]<r[0].lat<bounds[3]): continue
            ring = lambda nodes: [(n.lon,n.lat) for n in nodes]
            p = Polygon(ring(r),[ring(h) for h in a.inner_rings(r)])
            if not p.is_valid or p.area < 35e-10: continue
            key = fid+'/'+str(k)
            if not kind:
                if p.area > 300e-10:
                    tiles[tile(p.centroid)].append([key,'yard',0,rings(p.simplify(.00001))])
                    counts['yard'] += 1
                continue
            if any(p.intersection(footprints[i]).area > .25*min(p.area,footprints[i].area) for i in index.query(p)):
                counts['overlap'] += 1
                continue
            levels = number(t,'building:levels')
            height = number(t,'height')
            cargo = kind in ('industrial','warehouse','hangar')
            h = height or levels*heights['perLevel'] or heights['industrial' if cargo else 'default']
            style = 'cargo' if cargo else 'tower' if h>=35 else 'service'
            counts['height' if height else 'levels' if levels else 'estimate'] += 1
            buildings.append([key,style,round(h,1),rings(p.simplify(.000005))])

    def way(self,w):
        t = dict(w.tags)
        fid = 'way/'+str(w.id)
        if t.get('natural')=='coastline' and len(w.nodes)>1 and all(n.location.valid() for n in w.nodes):
            # Audit the frozen mask, including the port waterway. Never draw
            # a second water edge without rebuilding terrain and contacts.
            edge = LineString([(n.lon,n.lat) for n in w.nodes]).intersection(extent)
            if edge.length:
                coasts.append((fid,edge))
            return
        if fid in skip or t.get('area')=='yes': return
        highway = t.get('highway','').removesuffix('_link')
        major = highway in ('motorway','trunk','primary','secondary','tertiary')
        rail = t.get('railway') in ('rail','light_rail','subway')
        if not (major or rail or highway in ('residential','unclassified','service','living_street')): return
        if not any(bounds[0]<n.lon<bounds[2] and bounds[1]<n.lat<bounds[3] for n in w.nodes if n.location.valid()): return
        if not all(n.location.valid() for n in w.nodes): return
        line = LineString([(n.lon,n.lat) for n in w.nodes])
        width = 4 if rail else min(24,number(t,'width') or number(t,'lanes')*3.4 or (9 if major else 5))
        kind = 'rail' if rail else 'road'
        layer = int(t.get('layer','0'))
        for i,l in enumerate(get_parts(line.intersection(extent))):
            if l.length < .00004: continue
            key = fid+'/'+str(i)
            if t.get('tunnel','no')!='no' or layer<0 or t.get('location')=='underground':
                counts['buried'] += 1
                continue
            if t.get('bridge','no')!='no':
                bridges.append([key,kind,width,coords(l.simplify(.00001)),max(1,layer)])
            elif major or rail:
                roads.append([key,kind,width,coords(l.simplify(.000012))])
            else:
                for cell,part in line_tiles(l):
                    tiles[cell].append([key,kind,width,coords(part.simplify(.000004))])

Extract().apply_file(str(pbf),locations=True)
# Local degrees are about 103-111 km. The tolerance follows Landsat's
# two-pixel uncertainty. Report deviations, never infer new reclaimed land.
band = shore.intersection(extent.buffer(.001)).buffer(.00056)
print('OSM coast ways',len(coasts),'fraction within ~60m of v3',
      round(sum(e.intersection(band).length for _,e in coasts)/sum(e.length for _,e in coasts),4))
out = source/'region'
out.mkdir(exist_ok=True)
def pack(name,rows):
    payload = gzip.compress(json.dumps(rows,separators=(',',':')).encode(),mtime=0)
    sha = digest(payload)
    file = name+'-'+sha[:16]+'.bin'
    (out/file).write_bytes(payload)
    return dict(path='assets/cities/hongkong/region/v1/'+file,sha256=sha,bytes=len(payload))

core = pack('core',dict(buildings=buildings,roads=roads,bridges=bridges))
cells = [dict(center=[113.9+(x+.5)*.014,22.3+(y+.5)*.013],**pack(f'{x}_{y}',rows))
         for (x,y),rows in sorted(tiles.items())]
manifest = dict(layout=layout['semanticHash'],source=osm['sha256'],bounds=bounds,core=core,cells=cells)
manifest['sha256'] = digest(json.dumps(manifest,sort_keys=True).encode())
(data/'hongkong-region.json').write_text(json.dumps(manifest,indent=2)+'\n')
print(counts,len(buildings),len(roads),len(bridges),core,len(cells),sum(c['bytes'] for c in cells))

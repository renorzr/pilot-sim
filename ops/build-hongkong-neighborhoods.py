"""Offline neighborhood source. Usage: python ops/build-hongkong-neighborhoods.py hong-kong.osm.pbf"""
import hashlib
import json
from pathlib import Path
import sys

import osmium
from shapely import Polygon, affinity, box

root = Path(__file__).resolve().parents[1]
target = root/'game/src/airports/data'
lock = json.loads((root/'ops/assets/hongkong/source-lock.json').read_text())
pbf = Path(sys.argv[1])
osm = next(r for r in lock['sources'] if r['id'] == 'osm-modern')
if hashlib.sha256(pbf.read_bytes()).hexdigest() != osm['sha256']:
    raise ValueError('Wrong Geofabrik edition')

# Fig 5.1c, 4200px sheet, local coordinates relative to (2040,1100).
# Approximate registration on the existing waterfront and cargo apron.
historical = []
def block(name, kind, x, y, w, d, angle, floors, metres=3):
    plan = box(-w/2, -d/2, w/2, d/2)
    if kind == 'tower':
        plan = plan.intersection(box(-w*.24,-d,w*.24,d).union(box(-w,-d*.24,w,d*.24)))
    points = affinity.rotate(plan, angle, origin=(0,0)).exterior.coords
    ring = [[round(113.94145+(x+dx-355)*.0000123,7),
             round(22.29270-(y+dy-220)*.00001135,7)] for dx,dy in points]
    historical.append(dict(id='hkbcf/'+str(len(historical)+1), name=name, district='island' if x<0 else 'town',
                           style=kind, geometry=ring, levels=floors, height=round(floors*metres,1), estimate=True))

for estate, angle, rows in [
    ('Seaview Crescent',32,[(355,220,49),(379,236,49),(406,255,49),(483,303,50)]),
    ('Coastal Skyline',3,[(613,348,56),(643,354,56),(671,357,50),(698,360,50),(726,361,50),(757,362,50),(790,362,50)]),
    ('Caribbean Coast',-28,[(870,342,51),(901,334,51),(930,325,52),(961,314,52),(990,302,52),(1017,287,52),(1044,271,51),(1069,253,51),(1092,234,51),(1149,175,49),(1168,151,49),(1186,125,49),(1203,99,47)]),
    ('Tung Chung Crescent',38,[(122,609,43),(149,578,41),(176,555,39),(208,549,36),(240,556,33),(285,607,30),(286,644,29),(271,675,28)])]:
    for i,(x,y,n) in enumerate(rows):
        block(f'{estate} / {i+1}', 'tower',x,y,22,25,angle,n)
for args in [
    ('Tung Chung Station','rail',340,528,121,22,35,2,6),
    ('Citygate','mall',301,469,149,44,35,5,4),
    ('One Citygate','office',323,450,43,21,35,10,4),
    ('Tung Chung Cable Car Terminal','rail',117,439,69,24,39,4,4),
    ('Fu Tung Plaza','mall',442,562,63,56,40,4,4),
    ('AAT T1','cargo',-1240,-190,155,41,-19,4,6),
    ('AAT T2','cargo',-1211,-109,157,53,-19,4,6),
    ('Cathay cargo works · March restart','works',-1032,-242,108,91,-19,1,.6),
    ('Express Centre','cargo',-815,-292,47,145,-19,4,6),
    ('Hactl SuperTerminal 1','cargo',-665,-324,121,180,-19,6,6),
    ('Air Mail Centre','cargo',-589,-648,80,65,-19,3,5),
    ('Gate Gourmet','service',-432,-735,77,54,-19,10,3.5),
    ('LSG Sky Chefs','service',-379,-562,67,64,-19,10,3.5),
    ('Cathay Pacific Catering','service',-266,-726,105,87,-19,10,3.5),
    ('Cathay City','office',-228,-245,54,139,-10,10,3.5),
    ('Cathay City west','office',-304,-283,30,48,-12,10,3.5),
    ('Tradeport','cargo',-423,-79,99,40,-19,4,5),
    ('Airport Island Angle Station','rail',-354,310,51,20,9,1,17)]:
    block(*args)

existing = {f['id'] for f in json.loads((target/'hongkong-modern-v2.json').read_text())['osm']['features']}
# Regrade existing large halls from warehouse floor heights, retaining IDs.
halls = {390166187:39,42876917:36,59048200:24,59048556:24,59048574:24,59153532:18,59048370:25}
modern = []
class Buildings(osmium.SimpleHandler):
    def area(self,a):
        tags = dict(a.tags)
        num = a.orig_id()
        ident = ('way/' if a.from_way() else 'relation/')+str(num)
        part = not a.from_way() and num in (16476110,16476112)
        if not part and tags.get('building') in (None,'construction','roof','no','bridge','ruins'): return
        if ident in existing and num not in halls: return
        if not a.from_way() and num == 16476113: return  # use warehouse and office separately
        def ring(nodes): return [(n.lon,n.lat) for n in nodes]
        for i,outer in enumerate(a.outer_rings()):
            if not (113.90<outer[0].lon<113.96 and 22.285<outer[0].lat<22.306): continue
            poly = Polygon(ring(outer),[ring(h) for h in a.inner_rings(outer)])
            if not poly.is_valid or poly.area*1.14e10<180: continue
            x,y = poly.centroid.coords[0]
            town = 113.937<x<113.956 and 22.286<y<22.30
            if not town and not (113.909<x<113.939 and 22.292<y<22.305): continue
            kind = tags.get('building:part') if part else tags['building']
            style = {'apartments':'tower','residential':'tower','office':'office','hotel':'office',
                     'commercial':'mall','retail':'mall','train_station':'rail','transportation':'rail'}.get(kind,'service' if town else 'cargo')
            levels = max(map(int,tags.get('building:levels','0').split(';')))
            height = float(tags.get('height','0'))
            name = tags.get('name:en',tags.get('name',kind))
            if part: name = 'Airport Freight Forwarding Centre / '+kind
            if name.startswith('Block ') and style=='tower' and y<22.2945:
                name = ('Tung Chung Crescent' if y<22.29 else 'Seaview Crescent' if x<113.9435 else 'Coastal Skyline' if x<113.9473 else 'Caribbean Coast')+' '+name
            metres = halls.get(num) or height or levels*dict(tower=3,cargo=6,office=3.7).get(style,4) or dict(rail=12,mall=16).get(style,9)
            p = poly.simplify(.000012)
            modern.append(dict(id=ident+(f'/{i}' if i else ''), name=name, district='town' if town else 'island',
                               style=style, geometry=list(p.exterior.coords),holes=[list(h.coords) for h in p.interiors],
                               levels=levels,height=round(metres,1),estimate=not height or num in halls))

Buildings().apply_file(str(pbf),locations=True)
result = {}
for era,features in [('2010',historical),('modern',sorted(modern,key=lambda f:f['id']))]:
    digest = hashlib.sha256(json.dumps(features,sort_keys=True).encode()).hexdigest()
    result['vhhh/'+era+'-v2'] = dict(sha256=digest,features=features)
    print(era,len(features),digest)
(target/'hongkong-neighborhoods.json').write_text(json.dumps(result,separators=(',',':'),ensure_ascii=False)+'\n')

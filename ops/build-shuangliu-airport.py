#!/usr/bin/env python3
"""Rebuild source airport context and connected surface route from pinned OSM."""
import json,pathlib,sys,hashlib,importlib.util
import osmium
from shapely.geometry import Polygon,LineString,Point
from shapely.ops import transform
from qa_sources import pinned_map
from shuangliu_city_geo import ROOT,CACHE,project
PBF=pinned_map('sichuan.osm.pbf', CACHE);DEST=ROOT/'game/src/airports/data/shuangliu.json'
pack=json.loads(DEST.read_text());existing={f['id']:f for f in pack['osm']['features']};wood=[]
proc=osmium.FileProcessor(str(PBF)).with_locations().with_areas().with_filter(osmium.filter.EntityFilter(osmium.osm.WAY|osmium.osm.AREA)).with_filter(osmium.filter.KeyFilter('building','aeroway','landuse','natural','water','waterway','highway','leisure'))
for o in proc:
 try:
  if o.is_way():oid='way/'+str(o.id);coords=[(n.lon,n.lat)for n in o.nodes];holes=[]
  elif not o.from_way():
   # Multi-outline relations are exported separately to preserve all source polygons.
   for ix,r in enumerate(o.outer_rings()):
    g=[(n.lon,n.lat)for n in r];x,z=project(*g[0]);t=dict(o.tags)
    if t.get('aeroway')=='aerodrome' and (t.get('icao')=='ZUUU' or '双流'in t.get('name','')):
     existing['relation/'+str(o.orig_id())+'/'+str(ix)]={'id':'relation/'+str(o.orig_id())+'/'+str(ix),'tags':t,'geometry':g,'holes':[[(n.lon,n.lat)for n in h]for h in o.inner_rings(r)]}
    if abs(x)<31000 and abs(z)<31000 and (t.get('natural')=='wood' or t.get('landuse')in{'forest','orchard'}):wood.append({'id':'relation/'+str(o.orig_id())+'/'+str(ix),'tags':t,'geometry':g,'holes':[[(n.lon,n.lat)for n in h]for h in o.inner_rings(r)]})
   continue
  else:continue
  if not coords:continue
  x,z=project(*coords[0]);t=dict(o.tags)
  if abs(x)>31000 or abs(z)>31000:continue
  f={'id':oid,'tags':t,'geometry':coords}
  if t.get('natural')=='wood' or t.get('landuse')in{'forest','orchard'}:wood.append(f)
  if abs(x)<6000 and abs(z)<7000 and (t.get('building') or t.get('aeroway')):existing[oid]=f
 except (RuntimeError,ValueError):continue
pack['osm']['features']=list(existing.values());pack['sources'].append({'name':'OpenStreetMap contributors / Geofabrik','url':'https://download.geofabrik.de/asia/china/sichuan.html','license':'ODbL-1.0','snapshot':'2026-11-30','sha256':hashlib.file_digest(PBF.open('rb'),'sha256').hexdigest()}) if not any('sha256'in s and 'OpenStreetMap'in s['name']for s in pack['sources'])else None
DEST.write_text(json.dumps(pack,separators=(',',':')))
for f in wood:
 if f['tags'].get('landuse')=='orchard':f['treeCoverageEstimate']=.55
out=ROOT/'public/assets/cities/shuangliu';out.mkdir(exist_ok=True,parents=True);(out/'woodlands-v1.json').write_text(json.dumps({'airportId':'shuangliu','features':wood,'provenance':{'source':'https://download.geofabrik.de/asia/china/sichuan.html','snapshot':'2026-11-30','license':'ODbL-1.0','sha256':hashlib.file_digest(PBF.open('rb'),'sha256').hexdigest()}},separators=(',',':')))
spec=importlib.util.spec_from_file_location('jfk',ROOT/'ops/fetch-jfk-data.py');m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
d=m.departure_data(pack,'shuangliu','02R',side=-1,entry_min_ratio=.2,min_taxi_z=-7500,min_stand_z=-7000,max_taxi_distance=10000);(DEST.parent/'shuangliu-departure.json').write_text(json.dumps(d,indent=2));print('airport',len(existing),'woodlands',len(wood),'stand',d['stand']['ref'],'taxi',d['taxiDistanceM'],flush=True)

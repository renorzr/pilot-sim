"""Offline shared Shanghai source pack. Requires osmium, shapely, Pillow, numpy.
Source geometry: pinned OSM/OurAirports. Heights/colours absent in OSM are stable
estimates. Downloaded authoring sources stay outside runtime and Git.
"""
import pathlib,sys,json,math,csv,io,hashlib,importlib.util,concurrent.futures
import osmium
from qa_sources import batch_path, pinned_map
from shapely.geometry import Polygon,Point
from shanghai_departure import pudong_entry
from shanghai_terminals import terminal_relations, hongqiao_bridges
ROOT=pathlib.Path(__file__).resolve().parents[1];CACHE=batch_path('shanghai')
spec=importlib.util.spec_from_file_location('geo',ROOT/'ops/fetch-jfk-data.py');geo=importlib.util.module_from_spec(spec);spec.loader.exec_module(geo)
PBF=pinned_map('shanghai-261201.osm.pbf', CACHE);sha=hashlib.file_digest(PBF.open('rb'),'sha256').hexdigest();bounds=[30.55,120.8,31.9,122.55];geo.DEM_BOUNDS=bounds
raw=CACHE/'features.json'
if raw.exists():features=json.loads(raw.read_text())
else:
 features=[]
 class H(osmium.SimpleHandler):
  def node(self,n):
   if n.tags.get('aeroway') not in ['gate','parking_position','holding_position','control_tower']:return
   features.append({'id':'node/'+str(n.id),'tags':dict(n.tags),'geometry':[[n.location.lon,n.location.lat]]})
  def way(self,w):
   tags=dict(w.tags)
   if not any(k in tags for k in ['aeroway','building','highway','waterway','water','landuse','natural','leisure']):return
   try:ps=[[round(n.lon,7),round(n.lat,7)]for n in w.nodes]
   except osmium.InvalidLocationError:return
   if len(ps)>1 and any(bounds[0]<=p[1]<=bounds[2] and bounds[1]<=p[0]<=bounds[3]for p in ps):features.append({'id':'way/'+str(w.id),'tags':tags,'geometry':ps})
 H().apply_file(str(PBF),locations=True,idx='flex_mem');raw.write_text(json.dumps(features,separators=(',',':')))
print('OSM features',len(features),flush=True)
aps=list(csv.DictReader(io.StringIO(geo.download(geo.AIRPORT_URL+'airports.csv',CACHE/'airports.csv').decode('utf-8-sig'))));rs=list(csv.DictReader(io.StringIO(geo.download(geo.AIRPORT_URL+'runways.csv',CACHE/'runways.csv').decode('utf-8-sig'))));terrain=geo.terrain_data(CACHE)
regional=[f for f in features if not f['tags'].get('building') and not f['tags'].get('aeroway') and (f['tags'].get('natural')in ['coastline','water','wood']or f['tags'].get('landuse')in ['forest','reservoir']or f['tags'].get('water'))]
osm={'bounds':bounds,'coordinates':'WGS84 longitude, latitude','features':regional,'license':'ODbL-1.0','attribution':'© OpenStreetMap contributors','licenseUrl':'https://opendatacommons.org/licenses/odbl/1-0/'}
from shanghai_coast import sea_polygons
sea_polygons(osm)
for f in osm['features']:
 if f['tags'].get('water')=='sea':f['tags']['name']='Yangtze estuary / East China Sea'
for ident,airport_id,rwy,box in [('ZSPD','pudong','17R',[31.08,121.75,31.22,121.85]),('ZSSS','hongqiao','18R',[31.16,121.30,31.23,121.36])]:
 a=next(r for r in aps if r['ident']==ident);airport={'ident':ident,'iata':a['iata_code'],'name':a['name'],'latitude':float(a['latitude_deg']),'longitude':float(a['longitude_deg']),'elevationM':float(a['elevation_ft'])*.3048};runways=[]
 for r in rs:
  if r['airport_ident']!=ident or r['closed']=='1' or any(not r[k+'_'+axis] for k in ['le','he'] for axis in ['latitude_deg','longitude_deg']):continue
  runways.append({'lengthM':float(r['length_ft'])*.3048,'widthM':float(r['width_ft'])*.3048,'surface':r['surface'],'ends':[{'id':r[k+'_ident'],'latitude':float(r[k+'_latitude_deg']),'longitude':float(r[k+'_longitude_deg']),'elevationM':float(r[k+'_elevation_ft']or a['elevation_ft'])*.3048}for k in ['le','he']]})
 # Prefer the precise pinned OSM centreline when OurAirports coordinates are
 # rounded/incomplete. Keep the field's published identifiers/elevations.
 for row in [r for r in rs if r['airport_ident']==ident and r['closed']!='1']:
  ref=row['le_ident']+'/'+row['he_ident'];matches=[f for f in features if f['tags'].get('aeroway')=='runway' and f['tags'].get('ref')==ref and any(box[0]<=p[1]<=box[2]and box[1]<=p[0]<=box[3]for p in f['geometry'])]
  if not matches:continue
  f=matches[0];ps=sorted([f['geometry'][0],f['geometry'][-1]],key=lambda p:-p[1]);prior=next((r for r in runways if r['ends'][0]['id']==row['le_ident']),None)
  measured=math.hypot((ps[0][0]-ps[1][0])*111320*math.cos(math.radians(airport['latitude'])),(ps[0][1]-ps[1][1])*111320)
  if prior:
   old=prior['ends'];oldlength=math.hypot((old[0]['longitude']-old[1]['longitude'])*111320*math.cos(math.radians(airport['latitude'])),(old[0]['latitude']-old[1]['latitude'])*111320)
   if abs(measured-oldlength)<100:continue
  corrected={'lengthM':measured,'widthM':float(f['tags'].get('width',60)),'surface':row['surface'],'ends':[{'id':key,'latitude':point[1],'longitude':point[0],'elevationM':airport['elevationM']}for key,point in zip([row['le_ident'],row['he_ident']],ps)],'coordinateSource':f['id'],'note':'Pinned OSM centreline corrects incomplete/rounded OurAirports endpoints.'}
  if prior:runways.remove(prior)
  runways.append(corrected)
 near=[f for f in features if any(box[0]<=p[1]<=box[2]and box[1]<=p[0]<=box[3]for p in f['geometry']) and (f['tags'].get('aeroway')or f['tags'].get('building') or f['tags'].get('highway'))]
 pack={'schemaVersion':1,'fetchedAt':'2026-12-02','airport':airport,'runways':runways,'dem':terrain,'osm':{**osm,'airportBounds':box,'features':near+osm['features']},'sources':[{'name':'OpenStreetMap contributors','url':'https://download.geofabrik.de/asia/china/shanghai/shanghai-261201.osm.pbf','sha256':sha,'license':'ODbL-1.0'},{'name':'OurAirports','url':geo.AIRPORT_URL,'license':'Unlicense / public domain'},{'name':'Mapzen/Tilezen Terrain','url':terrain['source'],'licenseUrl':terrain['licenseUrl']}]}
 path=ROOT/f'game/src/airports/data/{airport_id}.json';path.write_text(json.dumps(pack,ensure_ascii=False,separators=(',',':'))+'\n')
 if airport_id=='hongqiao':
  from shapely.geometry import LineString
  from shapely.ops import nearest_points
  taxi=[LineString(f['geometry'])for f in near if f['tags'].get('aeroway')=='taxiway' and len(f['geometry'])>1]
  for f in list(near):
   if f['tags'].get('aeroway')!='parking_position' or len(f['geometry'])!=1 or not f['tags'].get('ref'):continue
   point=Point(f['geometry'][0]);line=min(taxi,key=lambda line:line.distance(point));join=nearest_points(line,point)[0]
   if not .00005<point.distance(join)<.003:continue
   pack['osm']['features'].append({'id':'derived/lead-in/'+f['id'],'tags':{'aeroway':'parking_position','ref':f['tags']['ref']},'geometry':[[join.x,join.y],f['geometry'][0]],'derivation':'Estimated apron connection from source parking position to nearest source taxiway; not surveyed lead-in paint.'})
 for side in [1,-1]:
  try:d=geo.departure_data(pack,airport_id=airport_id,active_runway=rwy,side=side,entry_min_ratio=.1,min_taxi_z=-5000,min_stand_z=-5000,max_taxi_distance=7000,preferred_stand_ref='410'if airport_id=='hongqiao'else'108');break
  except AssertionError as e:print(airport_id,side,str(e),flush=True)
 else:raise RuntimeError('No connected source departure for '+airport_id)
 if airport_id=='pudong':
  pudong_entry(pack,d)
 path.write_text(json.dumps(pack,ensure_ascii=False,separators=(',',':'))+'\n')
 path.with_name(airport_id+'-departure.json').write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n');print('READY',airport_id,len(near),d['stand']['ref'],d['taxiDistanceM'],flush=True)
# Both airports are visible in the same world; operational grading stays local.
paths=[ROOT/f'game/src/airports/data/{name}.json'for name in ['pudong','hongqiao']];packs=[json.loads(p.read_text())for p in paths];shared=list({f['id']:f for p in packs for f in p['osm']['features']}.values());runways=[r for p in packs for r in p['runways']]
# Append to the shared world after deriving routes so cached ways and lead-ins stay unchanged.
shared.extend(terminal_relations(PBF))
shared.extend(list(hongqiao_bridges(shared)))
for path,p in zip(paths,packs):p['sceneRunways']=runways;p['osm']['features']=shared;path.write_text(json.dumps(p,ensure_ascii=False,separators=(',',':'))+'\n')

path=paths[1];p=json.loads(path.read_text());p.pop('dem',None);p.pop('sceneRunways',None);p['regionalSource']='pudong';p['osm']['features']=[f for f in p['osm']['features']if f['tags'].get('aeroway')or f['tags'].get('building')or f['tags'].get('highway')];path.write_text(json.dumps(p,ensure_ascii=False,separators=(',',':'))+'\n')

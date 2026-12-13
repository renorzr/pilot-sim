#!/usr/bin/env python3
"""Offline Shuangliu/Sichuan scenario pack: OurAirports, OSM and Terrarium DEM.
Authoring only; runtime never downloads source data. Python Pillow required.
"""
import pathlib,json,urllib.request,urllib.parse,csv,io,math,concurrent.futures,hashlib,datetime
from PIL import Image
from qa_sources import batch_path, pinned_map
ROOT=pathlib.Path(__file__).resolve().parents[1];CACHE=batch_path('shuangliu-source')
def get(url,name):
 p=CACHE/name
 if p.exists():return p.read_bytes()
 with urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'pilot-sim-source-builder/1.0'}),timeout=150)as r:data=r.read()
 p.parent.mkdir(parents=True,exist_ok=True);p.write_bytes(data);return data
base='https://raw.githubusercontent.com/davidmegginson/ourairports-data/main/'
def rows(n):return list(csv.DictReader(io.StringIO(get(base+n,n).decode('utf-8-sig'))))
def airport():
 a=next(a for a in rows('airports.csv')if a['ident']=='ZUUU');runways=[]
 for r in rows('runways.csv'):
  if r['airport_ident']!='ZUUU' or r['closed']=='1':continue
  ends=[{'id':r[p+'_ident'],'latitude':float(r[p+'_latitude_deg']),'longitude':float(r[p+'_longitude_deg']),'elevationM':round(float(r[p+'_elevation_ft']or a['elevation_ft'])*.3048,3)}for p in ['le','he']]
  runways.append({'lengthM':float(r['length_ft'])*.3048,'widthM':float(r['width_ft'])*.3048,'surface':r['surface'],'ends':ends})
 nav=[n for n in rows('navaids.csv')if n['ident']=='CZH' and n['iso_country']=='CN'];print('CZH',nav,flush=True)
 return {'ident':'ZUUU','iata':'CTU','name':a['name'],'latitude':float(a['latitude_deg']),'longitude':float(a['longitude_deg']),'elevationM':float(a['elevation_ft'])*.3048},runways,nav
bounds=[29.65,102.35,31.45,104.65]
def dem():
 south,west,north,east=bounds;zoom=10;n=257
 def pixel(lon,lat):return (lon+180)/360*2**zoom*256,(1-math.asinh(math.tan(math.radians(lat)))/math.pi)/2*2**zoom*256
 l,t=pixel(west,north);r,b=pixel(east,south);keys=[(x,y)for y in range(int(t//256),int(b//256)+2)for x in range(int(l//256),int(r//256)+2)]
 def tile(k):
  x,y=k;data=get(f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{zoom}/{x}/{y}.png',f'dem/{zoom}/{x}/{y}.png');return k,Image.open(io.BytesIO(data)).convert('RGB')
 with concurrent.futures.ThreadPoolExecutor(max_workers=6)as p:tiles=dict(p.map(tile,keys))
 def at(x,y):
  x,y=int(x),int(y);r,g,b=tiles[x//256,y//256].getpixel((x%256,y%256));return r*256+g+b/256-32768
 heights=[]
 for j in range(n):
  for i in range(n):
   x,y=pixel(west+(east-west)*i/(n-1),south+(north-south)*j/(n-1));u,v=x%1,y%1;x,y=math.floor(x),math.floor(y);heights.append(round((at(x,y)*(1-u)+at(x+1,y)*u)*(1-v)+(at(x,y+1)*(1-u)+at(x+1,y+1)*u)*v,1))
 return {'bounds':bounds,'columns':n,'rows':n,'heights':heights,'units':'m','rowOrder':'south-to-north','columnOrder':'west-to-east','verticalDatum':'source DEM approximate MSL','source':'https://registry.opendata.aws/terrain-tiles/','sourceZoom':zoom,'encoding':'Terrarium: R*256+G+B/256-32768','attribution':'Mapzen/Tilezen terrain tiles; USGS and source providers','licenseUrl':'https://github.com/tilezen/joerd/blob/master/docs/attribution.md'}
def osm():
 query='[out:json][timeout:90];way(30.52,103.89,30.64,104.01)[aeroway];out tags geom;'
 last=None
 for host in ([] if not (CACHE/'airport-osm.json').exists() else ['https://overpass-api.de/api/interpreter']):
  try:data=json.loads(get(host+'?'+urllib.parse.urlencode({'data':query}),'airport-osm.json'));break
  except Exception as e:last=e
 else:
  # Source API unavailable: use the identical OSM objects from a local PBF.
  import osmium
  pbf=pinned_map('sichuan.osm.pbf', CACHE)
  if not pbf.exists():
   get('https://download.geofabrik.de/asia/china/sichuan-latest.osm.pbf','sichuan.osm.pbf')
  elements=[]
  class H(osmium.SimpleHandler):
   def way(self,w):
    if 'aeroway'not in w.tags:return
    try:points=[{'lon':n.lon,'lat':n.lat}for n in w.nodes]
    except osmium.InvalidLocationError:return
    if any(30.52<=p['lat']<=30.64 and 103.89<=p['lon']<=104.01 for p in points):elements.append({'id':w.id,'tags':dict(w.tags),'geometry':points})
  H().apply_file(str(pbf),locations=True,idx='flex_mem')
  data={'elements':elements};(CACHE/'airport-osm.json').write_text(json.dumps(data))
 features=[{'id':'way/'+str(w['id']),'tags':w.get('tags',{}),'geometry':[[p['lon'],p['lat']]for p in w['geometry']]}for w in data['elements']if w.get('geometry')]
 return {'bounds':[30.52,103.89,30.64,104.01],'airportBounds':[30.52,103.89,30.64,104.01],'coordinates':'WGS84 longitude, latitude','source':'https://www.openstreetmap.org/','license':'ODbL-1.0','licenseUrl':'https://opendatacommons.org/licenses/odbl/1-0/','attribution':'© OpenStreetMap contributors','features':features}
with concurrent.futures.ThreadPoolExecutor(max_workers=3)as p:
 af=p.submit(airport);df=p.submit(dem);of=p.submit(osm);a,r,nav=af.result();terrain=df.result();mapdata=of.result()
pack={'schemaVersion':1,'fetchedAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'airport':a,'runways':r,'osm':mapdata,'dem':terrain,'navaids':nav,'sources':[{'name':'OurAirports','url':base,'license':'Unlicense/public domain'},{'name':'OpenStreetMap','url':'https://www.openstreetmap.org/','license':'ODbL-1.0'},{'name':'Mapzen/Tilezen Terrain','url':terrain['source'],'licenseUrl':terrain['licenseUrl']}]}
path=ROOT/'game/src/airports/data/shuangliu.json';path.write_text(json.dumps(pack,ensure_ascii=False,separators=(',',':'))+'\n');print('COMPLETE',len(mapdata['features']),min(terrain['heights']),max(terrain['heights']),path.stat().st_size)

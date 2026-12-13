#!/usr/bin/env python3
"""Acquire pinned public HK sources. Build time only; never prints signed URLs.
Python: Pillow, numpy, rasterio, shapely, osmium. Cache is task-local by default.
Source lock validation is mandatory on reuse. No credentials required.
"""
from qa_sources import batch_path
import argparse, concurrent.futures, hashlib, io, json, math, pathlib, urllib.parse, urllib.request
from PIL import Image
ROOT=pathlib.Path(__file__).resolve().parents[1]
def sha(p):
 with p.open('rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()
def get(url,path):
 if path.exists():return path
 path.parent.mkdir(parents=True,exist_ok=True)
 with urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'pilot-sim-offline-geography/1.0'}),timeout=180) as r,path.with_suffix('.part').open('wb') as out:
  while chunk:=r.read(4*1024*1024):out.write(chunk)
 path.with_suffix('.part').replace(path);return path
def extract_osm(cache):
 import osmium
 features=[];coasts=[]
 class Handler(osmium.SimpleHandler):
  def way(self,w):
   tags=dict(w.tags)
   if not ('aeroway' in tags or 'building' in tags or tags.get('natural')=='coastline'):return
   try:points=[[round(n.lon,7),round(n.lat,7)] for n in w.nodes]
   except osmium.InvalidLocationError:return
   if tags.get('natural')=='coastline':coasts.append({'id':str(w.id),'geometry':points});return
   if any(113.83<=lon<=114 and 22.26<=lat<=22.35 for lon,lat in points):features.append({'id':'way/'+str(w.id),'tags':tags,'geometry':points})
 Handler().apply_file(str(cache/'hong-kong.osm.pbf'),locations=True)
 (cache/'osm-extract.json').write_text(json.dumps({'features':features,'coasts':coasts},separators=(',',':')))

def acquire(cache):
 lock_path=ROOT/'ops/assets/hongkong/source-lock.json'
 if lock_path.exists():
  lock=json.loads(lock_path.read_text());records=lock['rasterInputs'];items=json.loads((ROOT/'ops/assets/hongkong/source-items.json').read_text());cache.mkdir(parents=True,exist_ok=True)
  def pinned(record):
   path=cache/record['cache']
   if not path.exists():
    url=record['url']
    if '.blob.core.windows.net/' in url:
     url=json.loads(urllib.request.urlopen('https://planetarycomputer.microsoft.com/api/sas/v1/sign?href='+urllib.parse.quote(url,safe=''),timeout=60).read())['href']
    try:get(url,path)
    except Exception as e:raise RuntimeError('Pinned public source acquisition failed: '+record['id']+' ('+type(e).__name__+')') from None
   if path.stat().st_size!=record['bytes'] or sha(path)!=record['sha256']:raise RuntimeError('Pinned source differs: '+record['id'])
  with concurrent.futures.ThreadPoolExecutor(6) as pool:list(pool.map(pinned,records))
  osm=next(s for s in lock['sources'] if s['id']=='osm-modern');path=cache/osm['cache']
  if not path.exists():get(osm['url'].replace('-latest.osm.pbf','-261211.osm.pbf'),path)
  if path.stat().st_size!=osm['bytes'] or sha(path)!=osm['sha256']:raise RuntimeError('Pinned Hong Kong OSM PBF mismatch')
  extract_osm(cache)
  (cache/'landsat-selected.json').write_text(json.dumps(items,sort_keys=True));(cache/'acquisition.json').write_text(json.dumps({'schema':1,'sources':records},indent=2)+'\n')
  print('Verified',len(records),'pinned public rasters and the 2026-12-11 OSM PBF; no live source selection',flush=True);return
 items=json.loads((cache/'landsat-search.json').read_text())['features'] if (cache/'landsat-search.json').exists() else None
 if items is None:
  query=urllib.parse.urlencode({'collections':'landsat-c2-l2','bbox':'113.85,22.26,113.97,22.34','datetime':'2010-03-01T00:00:00Z/2010-04-13T23:59:59Z','limit':50})
  items=json.loads(get('https://planetarycomputer.microsoft.com/api/stac/v1/search?'+query,cache/'landsat-search.json').read_text())['features']
 historical=next(f for f in items if f['id']=='LT05_L2SP_122044_20100326_02_T1')
 query=urllib.parse.urlencode({'collections':'landsat-c2-l2','bbox':'113.85,22.26,113.97,22.34','datetime':'2025-10-01T00:00:00Z/2026-12-01T23:59:59Z','limit':150})
 modernItems=json.loads(get('https://planetarycomputer.microsoft.com/api/stac/v1/search?'+query,cache/'landsat-modern-search.json').read_text())['features']
 modern=min((f for f in modernItems if '122044' in f['id'] and f['id'].startswith('LC') and f['properties']['eo:cloud_cover']<10),key=lambda f:f['properties']['eo:cloud_cover'])
 selected=[historical,modern];(cache/'landsat-selected.json').write_text(json.dumps(selected,sort_keys=True))
 def band(spec):
  item,key=spec;href=item['assets'][key]['href'];path=cache/(item['id']+'-'+key+'.tif')
  if not path.exists():
   signed=json.loads(urllib.request.urlopen('https://planetarycomputer.microsoft.com/api/sas/v1/sign?href='+urllib.parse.quote(href,safe=''),timeout=60).read())['href']
   try:get(signed,path)
   except Exception as e:raise RuntimeError('Public Landsat acquisition failed for '+item['id']+' '+key+' ('+type(e).__name__+')') from None
  return {'id':item['id']+'/'+key,'url':href,'cache':path.name,'bytes':path.stat().st_size,'sha256':sha(path),'observedAt':item['properties']['datetime'],'license':'USGS public domain'}
 with concurrent.futures.ThreadPoolExecutor(6) as p:records=list(p.map(band,[(i,k) for i in selected for k in ['red','green','blue','swir16','qa_pixel']]))
 # Historical elevations (SRTM February 2000) are shared; shore/land masks and
 # airport grading are compiled independently, never sampled from modern RGB.
 bounds=[21.98,113.55,22.65,114.32];zoom=10;n=257
 def pixel(lon,lat):return (lon+180)/360*2**zoom*256,(1-math.asinh(math.tan(math.radians(lat)))/math.pi)/2*2**zoom*256
 l,t=pixel(bounds[1],bounds[2]);r,b=pixel(bounds[3],bounds[0]);keys=[(x,y) for y in range(int(t//256),int(b//256)+1) for x in range(int(l//256),int(r//256)+1)]
 def tile(key):
  x,y=key;url=f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{zoom}/{x}/{y}.png';p=get(url,cache/f'dem/{zoom}/{x}/{y}.png')
  return key,Image.open(p).convert('RGB'),{'id':f'dem/{zoom}/{x}/{y}','url':url,'cache':str(p.relative_to(cache)),'bytes':p.stat().st_size,'sha256':sha(p),'observedAt':'SRTM 2000-02; upstream composite dates vary','license':'Mapzen/Tilezen; USGS SRTM/GMTED'}
 with concurrent.futures.ThreadPoolExecutor(6) as p:tiles=list(p.map(tile,keys))
 images={k:im for k,im,_ in tiles};records += [rec for _,_,rec in tiles]
 def at(x,y):
  x,y=int(x),int(y);r,g,b=images[x//256,y//256].getpixel((x%256,y%256));return r*256+g+b/256-32768
 heights=[]
 for j in range(n):
  for i in range(n):
   x,y=pixel(bounds[1]+(bounds[3]-bounds[1])*i/(n-1),bounds[0]+(bounds[2]-bounds[0])*j/(n-1));u,v=x%1,y%1;x,y=math.floor(x),math.floor(y)
   heights.append(round((at(x,y)*(1-u)+at(x+1,y)*u)*(1-v)+(at(x,y+1)*(1-u)+at(x+1,y+1)*u)*v,1))
 dem={'bounds':bounds,'columns':n,'rows':n,'heights':heights,'verticalDatum':'approximate MSL (source SRTM EGM96)','rowOrder':'south-to-north','sourceZoom':zoom,'sourceId':'mapzen-srtm','nominalSampleM':300}
 (ROOT/'ops/assets/hongkong/resources/dem-v1.json').write_text(json.dumps(dem,separators=(',',':'))+'\n')
 (cache/'acquisition.json').write_text(json.dumps({'schema':1,'sources':records},indent=2)+'\n')
 print('Acquired',len(records),'pinned raster sources; satellite dates',*[i['properties']['datetime'] for i in selected],flush=True)
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--cache',help='cache path inside the active QA batch');args=p.parse_args();acquire(batch_path(args.cache or 'hongkong/sources'))

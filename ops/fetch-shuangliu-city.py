#!/usr/bin/env python3
"""Optional asset acquisition: attributed East Asian footprints + Sentinel-2.

Only selected city members are fetched from the 23 GB ZIP using byte ranges;
CRC32/length checks verify each uncompressed member. No runtime map API.
"""
import concurrent.futures,hashlib,io,json,pathlib,struct,urllib.parse,urllib.request,zlib
ROOT=pathlib.Path(__file__).resolve().parents[1];CACHE=pathlib.Path('/tmp/pilot-shuangliu-city');CACHE.mkdir(exist_ok=True)
RECORD='https://zenodo.org/api/records/8174931';CITIES=('Chengdu',)
def get(url,path=None):
 if path and path.exists():return path.read_bytes()
 with urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'pilot-sim-offline-scenery/1.0'}),timeout=120)as r:data=r.read()
 if path:path.write_bytes(data)
 return data
def acquire_osm():
 path=ROOT/'qa/8633/source/sichuan.osm.pbf'
 if not path.exists():raise RuntimeError('Provide pinned Sichuan OSM PBF authoring source')
 print('OSM',path.stat().st_size,hashlib.file_digest(path.open('rb'),'sha256').hexdigest(),flush=True)
def acquire_footprints():
 meta=json.loads(get(RECORD,CACHE/'eastasia.json'));assert meta['metadata']['license']['id']=='cc-by-4.0';rec=meta['files'][0];url=rec['links']['self'];total=rec['size']
 def ranged(start,n):
  req=urllib.request.Request(url+'?range='+str(start),headers={'Range':f'bytes={start}-{start+n-1}','User-Agent':'pilot-sim-offline-scenery/1.0'})
  with urllib.request.urlopen(req,timeout=180)as r:
   if r.status!=206 or not r.headers.get('Content-Range','').startswith('bytes '+str(start)+'-'):raise RuntimeError('Source server did not honour byte range')
   data=r.read()
  if len(data)!=n:raise RuntimeError('Truncated source range')
  return data
 class Remote(io.RawIOBase):
  def __init__(self):self.pos=0
  def seekable(self):return True
  def seek(self,o,w=0):self.pos=o if w==0 else self.pos+o if w==1 else total+o;return self.pos
  def tell(self):return self.pos
  def read(self,n=-1):
   n=total-self.pos if n<0 else min(n,total-self.pos)
   if not n:return b''
   d=ranged(self.pos,n);self.pos+=len(d);return d
 import zipfile
 with zipfile.ZipFile(Remote())as archive:
  members=[f for f in archive.infolist()if any(f.filename.startswith(prefix+c+'.')for prefix,c in [('China/Sichuan/','Chengdu')])and pathlib.Path(f.filename).suffix in {'.shp','.shx','.prj','.cpg'}]
 def fetch_member(f):
  path=CACHE/pathlib.Path(f.filename).name
  if not(path.exists()and path.stat().st_size==f.file_size):
   header=ranged(f.header_offset,30);fields=struct.unpack('<4s5H3I2H',header);start=f.header_offset+30+fields[-2]+fields[-1];packed=ranged(start,f.compress_size);data=zlib.decompress(packed,-15)if f.compress_type==8 else packed
   if len(data)!=f.file_size or zlib.crc32(data)!=f.CRC:raise RuntimeError('Source member integrity failure '+f.filename)
   path.write_bytes(data)
  data=path.read_bytes()
  if zlib.crc32(data)!=f.CRC:raise RuntimeError('Cached source integrity failure')
  print('footprints',path.name,path.stat().st_size,flush=True)
  return {'member':f.filename,'bytes':f.file_size,'compressedBytes':f.compress_size,'crc32':f'{f.CRC:08x}','sha256':hashlib.sha256(data).hexdigest()}
 with concurrent.futures.ThreadPoolExecutor(max_workers=3)as pool:files=list(pool.map(fetch_member,members))
 provenance={'title':meta['metadata']['title'],'doi':'10.5281/zenodo.8174931','url':'https://zenodo.org/records/8174931','license':'CC-BY-4.0','licenseUrl':'https://creativecommons.org/licenses/by/4.0/','attribution':'Qian Shi, Jiajun Zhu, Zhengyu Liu, Haonan Guo, Mengxi Liu, Zihong Liu and Xiaoping Liu (2023), East Asian building footprints','sourceDate':'2023-07-22','archiveMd5':rec['checksum'],'files':files}
 (CACHE/'footprint-provenance.json').write_text(json.dumps(provenance,indent=2))
def acquire_satellite():
 import math,numpy as np,rasterio,pyproj,collections
 from rasterio.merge import merge
 from rasterio.warp import transform_bounds
 from shapely.geometry import shape,box
 from shapely.ops import unary_union
 from shuangliu_city_geo import bounds
 s,w,n,e=bounds(-30750,-30750,30750,30750)
 search='https://planetarycomputer.microsoft.com/api/stac/v1/search?'+urllib.parse.urlencode({'collections':'sentinel-2-l2a','bbox':f'{w},{s},{e},{n}','datetime':'2024-01-01T00:00:00Z/2026-10-31T23:59:59Z','query':json.dumps({'eo:cloud_cover':{'lt':12}}),'limit':250})
 data=json.loads(get(search,CACHE/'sentinel-search.json'));groups=collections.defaultdict(list)
 for item in data.get('features',[]):groups[item['properties']['datetime'][:10]].append(item)
 candidates=[]
 for date,items in groups.items():
  if date!='2026-05-05':continue # Published pack pins this clear complementary-swath day.
  # Keep complementary same-day swaths: deduplicating only by MGRS tile loses their coverage.
  items=list({i['id']:i for i in items}.values())
  if unary_union([shape(i['geometry'])for i in items]).buffer(.0001).covers(box(w,s,e,n)):candidates.append((sum(i['properties']['eo:cloud_cover']for i in items)/len(items),date,items))
 if not candidates:raise RuntimeError('No cloud-screened same-day complete Sentinel coverage')
 cloud,date,items=min(candidates,key=lambda r:r[0]);print('Sentinel chosen',date,cloud,[i['id']for i in items],flush=True)
 path=CACHE/'sentinel-visual.tif';opened=[];crs='EPSG:32648';left,bottom,right,top=transform_bounds('EPSG:4326',crs,w,s,e,n,densify_pts=21);left=math.floor(left/10)*10;bottom=math.floor(bottom/10)*10;right=math.ceil(right/10)*10;top=math.ceil(top/10)*10
 if not path.exists():
  try:
   with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR',CPL_VSIL_CURL_ALLOWED_EXTENSIONS='.tif',GDAL_HTTP_MAX_RETRY='3',GDAL_HTTP_RETRY_DELAY='2'):
    for item in items:
     href=item['assets']['visual']['href'];signed=json.loads(get('https://planetarycomputer.microsoft.com/api/sas/v1/sign?href='+urllib.parse.quote(href,safe='')))['href'];opened.append(rasterio.open(signed))
    arr,affine=merge(opened,bounds=(left,bottom,right,top),res=10,indexes=[1,2,3],nodata=0)
    if np.mean(np.any(arr>0,axis=0))<.995:raise RuntimeError('Incomplete satellite coverage')
    with rasterio.open(path.with_suffix('.part.tif'),'w',driver='GTiff',width=arr.shape[2],height=arr.shape[1],count=3,dtype='uint8',crs=crs,transform=affine,compress='deflate',tiled=True)as dst:dst.write(arr)
    path.with_suffix('.part.tif').replace(path)
  finally:
   for src in opened:src.close()
 provenance={'collection':'sentinel-2-l2a','catalog':'https://planetarycomputer.microsoft.com/api/stac/v1/collections/sentinel-2-l2a','itemIds':[i['id']for i in items],'datetime':items[0]['properties']['datetime'],'sourceNativeGsdM':10,'items':[{'id':i['id'],'datetime':i['properties']['datetime'],'cloudCoverPercent':i['properties']['eo:cloud_cover'],'href':i['assets']['visual']['href'],'stacSha256':hashlib.sha256(json.dumps(i,sort_keys=True).encode()).hexdigest()}for i in items],'license':'Copernicus Sentinel Data Legal Notice','licenseUrl':'https://sentinels.copernicus.eu/documents/247904/690755/Sentinel_Data_Legal_Notice','attribution':'Contains modified Copernicus Sentinel data, processed by ESA / Microsoft Planetary Computer; local derivatives','bytes':path.stat().st_size,'sha256':hashlib.file_digest(path.open('rb'),'sha256').hexdigest(),'processing':'Native 10 m RGB same-date true-colour crop; no Esri or runtime network map service.'}
 (CACHE/'satellite-provenance.json').write_text(json.dumps(provenance,indent=2));print('satellite complete',path.stat().st_size,flush=True)
if __name__=='__main__':
 with concurrent.futures.ThreadPoolExecutor(max_workers=3)as pool:
  for job in [pool.submit(acquire_osm),pool.submit(acquire_footprints),pool.submit(acquire_satellite)]:job.result()

"""Pack OSM footprints and attributed native-10m Sentinel imagery for shared Shanghai."""
import pathlib,json,math,hashlib,random,concurrent.futures,urllib.request,urllib.parse,collections
import numpy as np
from PIL import Image
from shapely.geometry import Polygon,Point,shape,box
from shapely.ops import unary_union
from building_heights import building_height, MAX_HEIGHT_METRES, MAX_BUILDING_LEVELS
from qa_sources import batch_path
ROOT=pathlib.Path(__file__).resolve().parents[1];CACHE=batch_path('shanghai');OUT=ROOT/'public/assets/cities/pudong';OUT.mkdir(parents=True,exist_ok=True)
pack=json.loads((ROOT/'game/src/airports/data/pudong.json').read_text());ends=next(r['ends']for r in pack['runways']if any(e['id']=='17R'for e in r['ends']));a=next(e for e in ends if e['id']=='17R');b=next(e for e in ends if e['id']!='17R');xs=6378137*math.pi/180*math.cos(math.radians(a['latitude']));ys=6378137*math.pi/180;angle=math.atan2((b['longitude']-a['longitude'])*xs,(b['latitude']-a['latitude'])*ys);c,s=math.cos(angle),math.sin(angle)
def project(p):e=(p[0]-a['longitude'])*xs;n=(p[1]-a['latitude'])*ys;return(e*c-n*s,-e*s-n*c)
def get(url,path):
 if path.exists():return path.read_bytes()
 with urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'pilot-sim-offline-source/1.0'}),timeout=90)as r:data=r.read()
 path.write_bytes(data);return data

def buildings():
 fs=json.loads((CACHE/'features.json').read_text());image_path=OUT/'sentinel-overview-v1.webp';im=np.asarray(Image.open(image_path).convert('RGB')) if image_path.exists() else None;out=CACHE/'buildings.jsonl';count=0;woods=[]
 airports=[f for f in fs if f['tags'].get('aeroway')=='aerodrome' and len(f['geometry'])>3];reserved=unary_union([Polygon([project(q)for q in f['geometry']]).buffer(0)for f in airports])
 with out.open('w')as file:
  for f in fs:
   t=f['tags'];ps=f['geometry']
   if (t.get('natural')=='wood'or t.get('landuse')=='forest'or t.get('leisure')in ['park','garden'])and len(ps)>3 and ps[0]==ps[-1]:woods.append(f)
   if not t.get('building')or t.get('building')in ['no','construction','roof','ruins']or len(ps)<4 or ps[0]!=ps[-1]:continue
   p=Polygon([project(q)for q in ps]).buffer(0)
   if p.geom_type!='Polygon'or p.area<12 or p.area>180000:continue
   q=p.representative_point();x,z=q.x,q.y
   if abs(x)>60000 or abs(z)>60000 or reserved.covers(q):continue
   p=p.simplify(.3,preserve_topology=True);seed=int(hashlib.sha256(f['id'].encode()).hexdigest()[:8],16);rng=random.Random(seed);src=2
   h,src=building_height(t,lambda:rng.uniform(10,26)if p.area<350 else rng.uniform(20,65))
   kind=1 if p.area<200 and h<14 else 2 if p.area>1400 and h<18 else 0
   roof=[rng.randrange(135,170)]*3
   if im is not None:
    lon,lat=ps[0];ix=min(im.shape[1]-1,max(0,int((lon-121.0)/1.15*im.shape[1])));iy=min(im.shape[0]-1,max(0,int((31.65-lat)/.9*im.shape[0])));rgb=im[iy,ix].astype(float);roof=list(map(int,np.clip(rgb*.8+35,60,215)))
   wall=[rng.randrange(174,200),rng.randrange(175,199),rng.randrange(170,190)];rings=[[[round(x,2),round(z,2)]for x,z in r.coords[:-1]]for r in [p.exterior,*p.interiors]]
   if max(p.bounds[2]-p.bounds[0],p.bounds[3]-p.bounds[1])>650:continue
   file.write(json.dumps([f['id'],round(h,2),kind,src,seed,roof,wall,rings],separators=(',',':'))+'\n');count+=1
 source={'sourceSnapshot':'OpenStreetMap Shanghai 2026-12-01','sourceSha256':pack['sources'][0]['sha256'],'provenance':{'osm':{'url':pack['sources'][0]['url'],'sha256':pack['sources'][0]['sha256'],'snapshot':'2026-12-01'}},'sourceCounts':{'osm':count},'appearance':'OSM height/levels where present; stable estimated height and facade colour elsewhere','architecture':{'residentialRoof':'hip','sharedStyles':True},'heightValidation':{'version':1,'maximumHeightMetres':MAX_HEIGHT_METRES,'maximumLevels':MAX_BUILDING_LEVELS,'invalidTagPolicy':'Reject impossible/non-finite heights and levels; use deterministic neighbourhood height estimate without guessing real floors.'},'license':'ODbL-1.0','imagery':'Copernicus Sentinel-2 native 10 m'}
 out.with_suffix('.json').write_text(json.dumps(source));wood={'schema':1,'airportId':'pudong','features':woods,'fingerprint':hashlib.sha256(json.dumps(woods).encode()).hexdigest(),'provenance':source['provenance']};(OUT/'woodlands-v1.json').write_text(json.dumps(wood,separators=(',',':')));print('BUILDINGS',count,'WOODLANDS',len(woods),flush=True)

def imagery():
 import rasterio
 from rasterio.merge import merge
 from rasterio.warp import transform_bounds,reproject,Resampling
 bounds=[30.75,121.0,31.65,122.15];ss,w,n,e=bounds
 query={'collections':'sentinel-2-l2a','bbox':f'{w},{ss},{e},{n}','datetime':'2024-01-01T00:00:00Z/2026-10-31T23:59:59Z','query':json.dumps({'eo:cloud_cover':{'lt':15}}),'limit':1000}
 data=json.loads(get('https://planetarycomputer.microsoft.com/api/stac/v1/search?'+urllib.parse.urlencode(query),CACHE/'sentinel-search.json'));groups=collections.defaultdict(list)
 for item in data['features']:groups[item['properties']['datetime'][:10]].append(item)
 candidates=[(sum(i['properties']['eo:cloud_cover']for i in items)/len(items),date,items)for date,items in groups.items()if unary_union([shape(i['geometry'])for i in items]).buffer(.0001).covers(box(w,ss,e,n))]
 if not candidates:raise RuntimeError('No clear complete same-day Sentinel coverage')
 cloud,date,items=min(candidates,key=lambda t:t[0]);items=list({i['id']:i for i in items}.values());print('SENTINEL',date,cloud,len(items),flush=True)
 rgb=OUT/'sentinel-overview-v1.webp'
 if not rgb.exists():
  # A 32 m overview derivative bounds disk/GPU use; source pixels remain native
  # 10 m and are not described as high-resolution aerial photography.
  crs='EPSG:32651';left,bottom,right,top=transform_bounds('EPSG:4326',crs,w,ss,e,n,densify_pts=21);opened=[]
  try:
   with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR',CPL_VSIL_CURL_ALLOWED_EXTENSIONS='.tif',GDAL_HTTP_MAX_RETRY='2'):
    for i in items:
     href=i['assets']['visual']['href'];signed=json.loads(get('https://planetarycomputer.microsoft.com/api/sas/v1/sign?href='+urllib.parse.quote(href,safe=''),CACHE/(i['id']+'-signed.json')))['href'];opened.append(rasterio.open(signed))
    arr,affine=merge(opened,bounds=(left,bottom,right,top),res=32,indexes=[1,2,3],nodata=0)
    width=3072;height=3072;dest=np.zeros((3,height,width),dtype=np.uint8);target=rasterio.transform.from_bounds(w,ss,e,n,width,height)
    reproject(arr,dest,src_transform=affine,src_crs=crs,dst_transform=target,dst_crs='EPSG:4326',resampling=Resampling.bilinear)
    if np.mean(np.any(dest>0,axis=0))<.99:raise RuntimeError('Incomplete Sentinel pixels')
    Image.fromarray(np.moveaxis(dest,0,-1)).save(rgb,quality=88)
  finally:
   for r in opened:r.close()
 im=Image.open(rgb);record={'id':'shanghai-overview','path':'assets/cities/pudong/'+rgb.name,'bounds':bounds,'width':im.width,'height':im.height,'bytes':rgb.stat().st_size,'sha256':hashlib.sha256(rgb.read_bytes()).hexdigest(),'gsdM':36}
 manifest={'version':1,'airportId':'pudong','label':'Copernicus Sentinel-2 '+date,'sourceNativeGsdM':10,'derivativeGsdM':36,'captureDates':[date],'overview':record,'regional':record,'tiles':[],'roofProjectionOpacity':.15,'provenance':{'collection':'sentinel-2-l2a','itemIds':[i['id']for i in items],'cloudCoverPercent':cloud,'license':'Copernicus Sentinel Data Legal Notice','url':'https://planetarycomputer.microsoft.com/dataset/sentinel-2-l2a','attribution':'Contains modified Copernicus Sentinel data; ESA / Microsoft Planetary Computer; source 10 m, overview derivative 32 m'}}
 (OUT/'imagery-v1.json').write_text(json.dumps(manifest,indent=2));print('IMAGERY',rgb.stat().st_size,flush=True)
if __name__=='__main__' and '--buildings-only' in __import__('sys').argv:buildings()
elif __name__=='__main__':
 with concurrent.futures.ThreadPoolExecutor(max_workers=2)as p:
  for f in [p.submit(buildings),p.submit(imagery)]:f.result()

#!/usr/bin/env python3
"""Optional Sichuan corridor authoring. Runtime ships local, hashed outputs.

Mountain elevations derive from cached attributed Mapzen Terrarium z10 tiles;
Sentinel-2 true-colour is mosaicked at overview resolution for regional coverage.
No credentials, Esri, runtime map API or optional authoring cache is required to play.
"""
import concurrent.futures,hashlib,json,math,pathlib,urllib.parse,urllib.request
import numpy as np
from PIL import Image
ROOT=pathlib.Path(__file__).resolve().parents[1]
CACHE=ROOT/'qa/sichuan-scenery';CACHE.mkdir(parents=True,exist_ok=True)
DEST=ROOT/'public/assets/cities/shuangliu';DEST.mkdir(parents=True,exist_ok=True)
source=json.loads((ROOT/'game/src/airports/data/shuangliu.json').read_text());rw=next(r for r in source['runways'] if any(e['id']=='02R' for e in r['ends']));a=next(e for e in rw['ends'] if e['id']=='02R');b=next(e for e in rw['ends'] if e['id']!='02R');R=6378137;east=R*math.pi/180*math.cos(math.radians(a['latitude']));north=R*math.pi/180;angle=math.atan2((b['longitude']-a['longitude'])*east,(b['latitude']-a['latitude'])*north);co,si=math.cos(angle),math.sin(angle)
def geo(x,z):return a['longitude']+(x*co-z*si)/east,a['latitude']+(-x*si-z*co)/north

def mountain_patch():
 bounds=[-136000,-40000,-32000,40000];step=250;cols=417;rows=321
 x,z=np.meshgrid(np.linspace(bounds[0],bounds[2],cols),np.linspace(bounds[1],bounds[3],rows));lon,lat=geo(x,z);px=(lon+180)/360*1024*256;py=(1-np.arcsinh(np.tan(np.radians(lat)))/math.pi)/2*1024*256
 minx,miny=int(px.min()//256),int(py.min()//256);maxx,maxy=int(px.max()//256)+1,int(py.max()//256)+1
 mosaic=np.zeros(((maxy-miny+1)*256,(maxx-minx+1)*256),dtype=np.float32);records=[]
 for ty in range(miny,maxy+1):
  for tx in range(minx,maxx+1):
   path=ROOT/f'qa/8633/source/dem/10/{tx}/{ty}.png'
   if not path.exists():
    path.parent.mkdir(parents=True,exist_ok=True)
    with urllib.request.urlopen(f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/10/{tx}/{ty}.png',timeout=60)as r:path.write_bytes(r.read())
   rgb=np.asarray(Image.open(path).convert('RGB'),dtype=np.float32);h=rgb[:,:,0]*256+rgb[:,:,1]+rgb[:,:,2]/256-32768;mosaic[(ty-miny)*256:(ty-miny+1)*256,(tx-minx)*256:(tx-minx+1)*256]=h
   records.append({'tile':f'10/{tx}/{ty}','sha256':hashlib.sha256(path.read_bytes()).hexdigest()})
 px-=minx*256;py-=miny*256;ix=np.floor(px).astype(int);iy=np.floor(py).astype(int);u=px-ix;v=py-iy
 heights=(mosaic[iy,ix]*(1-u)+mosaic[iy,ix+1]*u)*(1-v)+(mosaic[iy+1,ix]*(1-u)+mosaic[iy+1,ix+1]*u)*v
 # Preserve the existing 500 m surface exactly along the patch boundary.
 dem=source['dem'];old=np.array(dem['heights']).reshape(dem['rows'],dem['columns']);s,w,n,e=dem['bounds']
 def old_vertex(qx,qz):
  qlon,qlat=geo(qx,qz);gx=np.clip((qlon-w)/(e-w)*(dem['columns']-1),0,dem['columns']-1.000001);gz=np.clip((qlat-s)/(n-s)*(dem['rows']-1),0,dem['rows']-1.000001);i=np.floor(gx).astype(int);j=np.floor(gz).astype(int);du=gx-i;dv=gz-j
  return np.float32((old[j,i]*(1-du)+old[j,i+1]*du)*(1-dv)+(old[j+1,i]*(1-du)+old[j+1,i+1]*du)*dv-a['elevationM'])
 gx=np.floor((x+160000)/500)*500-160000;gz=np.floor((z+130000)/500)*500-130000;u=(x-gx)/500;v=(z-gz)/500
 ha,hb,hc,hd=old_vertex(gx,gz),old_vertex(gx,gz+500),old_vertex(gx+500,gz+500),old_vertex(gx+500,gz)
 baseline=np.where(u+v<=1,ha+(hd-ha)*u+(hb-ha)*v,hc+(hb-hc)*(1-u)+(hd-hc)*(1-v))
 distance=np.minimum.reduce([x-bounds[0],bounds[2]-x,z-bounds[1],bounds[3]-z]);weight=np.clip(distance/2000,0,1);weight=weight*weight*(3-2*weight)
 relative=baseline*(1-weight)+(heights-a['elevationM'])*weight
 value={'version':1,'airportId':'shuangliu','bounds':bounds,'stepM':step,'columns':cols,'rows':rows,'rowOrder':'increasing-local-z','heights':np.round(relative,3).flatten().tolist(),'source':{'name':'Mapzen/Tilezen Terrarium','sourceZoom':10,'nativeGsdApproxM':132,'url':'https://registry.opendata.aws/terrain-tiles/','licenseUrl':'https://github.com/tilezen/joerd/blob/master/docs/attribution.md','attribution':'Mapzen/Tilezen terrain tiles; USGS and source providers','tiles':records},'processing':'250 m local runway-frame resampling of original elevation pixels; 2 km boundary blend to the original 500 m physical triangles. Airport/city heights outside this patch are unchanged.'}
 path=ROOT/'game/src/airports/data/shuangliu-mountains-v1.json';path.write_text(json.dumps(value,separators=(',',':'))+'\n');print('mountain DEM',cols,rows,path.stat().st_size,flush=True)

def ground_imagery():
 import rasterio
 from rasterio.vrt import WarpedVRT
 from rasterio.transform import from_bounds
 from rasterio.enums import Resampling
 path=DEST/'sichuan-ground-v1.webp';metadata=DEST/'sichuan-ground-v1.json'
 if path.exists()and metadata.exists():
  value=json.loads(metadata.read_text());assert hashlib.sha256(path.read_bytes()).hexdigest()==value['sha256'];(ROOT/'game/src/airports/data/sichuan-ground-v1.json').write_text(metadata.read_text());print('existing corridor imagery verified',flush=True);return
 search=CACHE/'sentinel-search.json'
 if not search.exists():
  url='https://planetarycomputer.microsoft.com/api/stac/v1/search?'+urllib.parse.urlencode({'collections':'sentinel-2-l2a','bbox':'102.35,29.95,104.7,31.2','datetime':'2026-05-05T00:00:00Z/2026-05-05T23:59:59Z','limit':100})
  with urllib.request.urlopen(url,timeout=60)as r:search.write_bytes(r.read())
 features=json.loads(search.read_text())['features'];items=[f for f in features if f['id'].endswith('085111')or f['id'].startswith('S2B_')and '_T48RV' in f['id']];items.sort(key=lambda f:f['properties']['eo:cloud_cover'])
 bounds=[29.95,102.35,31.2,104.7];s,w,n,e=bounds;width,height=4096,2560;transform=from_bounds(w,s,e,n,width,height);mosaic=np.zeros((3,height,width),dtype=np.uint8);records=[]
 for item in items:
  href=item['assets']['visual']['href'];signed=json.loads(urllib.request.urlopen('https://planetarycomputer.microsoft.com/api/sas/v1/sign?href='+urllib.parse.quote(href,safe=''),timeout=60).read())['href']
  with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR',CPL_VSIL_CURL_ALLOWED_EXTENSIONS='.tif',GDAL_HTTP_MAX_RETRY='2',GDAL_HTTP_RETRY_DELAY='1'):
   with rasterio.open(signed)as src:
    with WarpedVRT(src,crs='EPSG:4326',transform=transform,width=width,height=height,src_nodata=0,nodata=0,resampling=Resampling.bilinear)as vrt:arr=vrt.read(indexes=[1,2,3])
  take=np.any(arr>0,axis=0)&~np.any(mosaic>0,axis=0);mosaic[:,take]=arr[:,take]
  records.append({'id':item['id'],'datetime':item['properties']['datetime'],'cloudCoverPercent':item['properties']['eo:cloud_cover'],'href':href,'stacSha256':hashlib.sha256(json.dumps(item,sort_keys=True).encode()).hexdigest()});print('corridor',item['id'],'coverage',round(float(np.mean(np.any(mosaic>0,axis=0))),4),flush=True)
 if np.mean(np.any(mosaic>0,axis=0))<.999:raise RuntimeError('Incomplete corridor imagery coverage')
 Image.fromarray(np.moveaxis(mosaic,0,-1)).save(path,'WEBP',quality=88,method=6)
 value={'version':1,'path':'assets/cities/shuangliu/'+path.name,'bounds':bounds,'width':width,'height':height,'bytes':path.stat().st_size,'sha256':hashlib.sha256(path.read_bytes()).hexdigest(),'sourceNativeGsdM':10,'displayGsdApproxM':55,'captureDates':['2026-05-05'],'source':{'collection':'sentinel-2-l2a','catalog':'https://planetarycomputer.microsoft.com/api/stac/v1/collections/sentinel-2-l2a','items':records,'license':'Copernicus Sentinel Data Legal Notice','licenseUrl':'https://sentinels.copernicus.eu/documents/247904/690755/Sentinel_Data_Legal_Notice','attribution':'Contains modified Copernicus Sentinel data, processed by ESA / Microsoft Planetary Computer'},'processing':'Continuous regional RGB mosaic, downsampled from 10 m sources; imagery only, physical surface uses shared DEM. No runtime external map service.'}
 metadata.write_text(json.dumps(value,separators=(',',':'))+'\n');(ROOT/'game/src/airports/data/sichuan-ground-v1.json').write_text(metadata.read_text());print('imagery',path.stat().st_size,flush=True)
if __name__=='__main__':
 mountain_patch();ground_imagery()

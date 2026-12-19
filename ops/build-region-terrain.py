"""Offline authoring. Run with numpy, Pillow, rasterio and Node 22+."""
import base64, hashlib, json, os, subprocess, time, urllib.request
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from PIL import Image
import rasterio

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / 'qa/region-sources'
DEST = ROOT / 'game/src/terrain/data'
os.environ['GDAL_DISABLE_READDIR_ON_OPEN'] = 'EMPTY_DIR'
CACHE.mkdir(exist_ok=True, parents=True)
DEST.mkdir(exist_ok=True, parents=True)
frames = json.loads(subprocess.check_output(['node','--input-type=module','-e',"""
import {AIRPORTS} from './game/src/airports/registry.js';
console.log(JSON.stringify(Object.fromEntries(AIRPORTS.filter(a=>!a.terrainFrameId)
 .map(a=>[a.id,[a.unproject(0,0),a.unproject(1000,0),a.unproject(0,1000)]]))));
"""],cwd=ROOT))


def retry(action):
    for attempt in range(5):
        try:
            return action()
        except Exception:
            if attempt == 4:
                raise
            time.sleep(2**attempt)


def dem_tile(key):
    path = CACHE / (key.replace('/', '-') + '.png')
    if not path.exists():
        url = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/' + key + '.png'
        path.write_bytes(retry(lambda: urllib.request.urlopen(url,timeout=30).read()))
    rgb = np.asarray(Image.open(path).convert('RGB'), dtype=np.float32)
    return key, hashlib.sha256(path.read_bytes()).hexdigest(), rgb[:,:,0]*256+rgb[:,:,1]+rgb[:,:,2]/256-32768


def elevations(lon,lat,records):
    px = (lon+180)/360*512*256-.5
    py = (1-np.arcsinh(np.tan(np.radians(lat)))/np.pi)/2*512*256-.5
    x0,y0 = int(px.min()//256),int(py.min()//256)
    w,h = int((px.max()+1)//256)+1-x0,int((py.max()+1)//256)+1-y0
    mosaic = np.empty((h*256,w*256),np.float32)
    keys = [f'9/{i+x0}/{j+y0}' for j in range(h) for i in range(w)]
    with ThreadPoolExecutor(max_workers=4) as pool:
        for k,(key,digest,tile) in enumerate(pool.map(dem_tile,keys)):
            records[key] = digest
            x,y = k%w*256,k//w*256
            mosaic[y:y+256,x:x+256] = tile
    if np.min(mosaic) <= -32768:
        raise ValueError('missing elevation')
    px -= x0*256
    py -= y0*256
    i,j = px.astype(int),py.astype(int)
    u,v = px-i,py-j
    return (1-v)*((1-u)*mosaic[j,i]+u*mosaic[j,i+1])+v*((1-u)*mosaic[j+1,i]+u*mosaic[j+1,i+1])


def water_mask(lon,lat,height,records):
    # ESA WorldCover permanent water, 16x overview. Majority in a 3x3 neighbourhood.
    result = np.zeros(lon.shape,bool)
    for x in range(int(lon.min()//3)*3,int(lon.max()//3)*3+1,3):
        for y in range(int(lat.min()//3)*3,int(lat.max()//3)*3+1,3):
            m = (lon>=x)&(lon<x+3)&(lat>=y)&(lat<y+3)
            if not m.any():
                continue
            tile = f'{"N" if y>=0 else "S"}{abs(y):02}{"E" if x>=0 else "W"}{abs(x):03}'
            path = CACHE / (tile+'.npy')
            if not path.exists():
                url = f'https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_{tile}_Map.tif'
                def read():
                    with rasterio.open(url) as f:
                        return f.read(1,out_shape=(2250,2250))
                try:
                    np.save(path,retry(read))
                except rasterio.errors.RasterioIOError as exc:
                    if '404' not in str(exc) or np.max(height[m]) > 0:
                        raise
                    records[tile] = 'offshore: Terrarium'
                    result[m] = True
                    continue
            cover = np.load(path)
            records[tile] = hashlib.sha256(cover.tobytes()).hexdigest()
            i = ((lon[m]-x)*750).astype(int)
            j = ((y+3-lat[m])*750).astype(int)
            count = sum((cover[np.clip(j+b,0,2249),np.clip(i+a,0,2249)]==80).astype(int)
                        for a in (-1,0,1) for b in (-1,0,1))
            missing = cover[j,i]==0
            if np.any(missing & (height[m]>0)):
                raise ValueError(f'{tile}: unclassified land {height[m][missing].max()}')
            result[m] = (count>=4) | missing
    return result


def build(name,frame):
    print(name,flush=True)
    w,h = {'jfk':(150,150),'pudong':(180,180),'shuangliu':(160,130)}.get(name,(130,130))
    x,z = np.meshgrid(np.arange(-w,w+.5,.5),np.arange(-h,h+.5,.5))
    def geo(axis):
        o,a,b = [p[axis] for p in frame]
        return o+(a-o)*x+(b-o)*z
    lon,lat = geo('longitude'),geo('latitude')
    dem,cover = {},{}
    height = elevations(lon,lat,dem)
    water = water_mask(lon,lat,height,cover)
    # Sea bathymetry is not flight terrain. Preserve elevated inland water.
    height = np.maximum(0,np.rint(height))
    height[water & (height<=2)] = 0
    packed = (height.astype('<u2')*2+water).astype('<u2')
    raw = packed.tobytes()
    meta = dict(frame=frame,halfWidth=w*1000,halfDepth=h*1000,step=500,
                sha256=hashlib.sha256(raw).hexdigest(),waterNodes=int(water.sum()))
    print(meta['sha256'],meta['waterNodes'],height.max(),flush=True)
    return {**meta,'data':base64.b64encode(raw).decode()},dict(terrarium=dem,worldCover=cover)


# Existing source hashes pin the snapshot even if an upstream tile is replaced.
lock = ROOT/'ops/assets/region-sources-v1.json'
previous = json.loads(lock.read_text()) if lock.exists() else None
manifest = {
    "version": 1,
    "coordinates": "WGS84 in airport source tangent frames",
    "verticalDatum": "nominal MSL metres, source DEM, no local geoid correction",
    "elevation": "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/9/{x}/{y}.png",
    "water": "https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_{tile}_Map.tif",
    "overview": 16,
    "nodata": 65535
}
grids, sources = {},{}
for name,frame in frames.items():
    grids[name],sources[name] = build(name,frame)
    if previous and previous['regions'].get(name) != sources[name]:
        raise ValueError(name + ': upstream terrain hashes changed, create a new version')
manifest['regions'] = sources
(DEST/'regions-v1.json').write_text(json.dumps(grids,separators=(',',':'))+'\n')
lock.write_text(json.dumps(manifest,indent=2)+'\n')

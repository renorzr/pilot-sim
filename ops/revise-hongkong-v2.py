#!/usr/bin/env python3
"""Author the second immutable HK source revision. No credentials or live selection.

Keep v1 byte-for-byte. Numerical SRTM HGT inputs replace the colour-encoded
Terrarium composite. OSM may corroborate unchanged natural uplands, never the
historical airport, Tung Chung shoreline, reclamation or engineering lowlands.
"""
from qa_sources import batch_path
import argparse, base64, concurrent.futures, copy, gzip, hashlib, json, math, pathlib, urllib.request
import numpy as np
from PIL import Image
from shapely.geometry import Polygon, Point, LineString, box, mapping
from shapely.ops import unary_union, polygonize
from shapely import set_precision
from rasterio.features import rasterize
from rasterio.transform import from_bounds

ROOT = pathlib.Path(__file__).resolve().parents[1]
SOURCE = ROOT / 'ops/assets/hongkong'
REPLACE_DRAFT=False
def encode(v): return (json.dumps(v, ensure_ascii=False, separators=(',', ':'))+'\n').encode()
def sha(v): return hashlib.sha256(v).hexdigest()
def emit(path, value):
    data = value if isinstance(value, bytes) else encode(value)
    if path.exists() and path.read_bytes() != data and not REPLACE_DRAFT:
        raise RuntimeError('Immutable v2 output differs: '+str(path))
    path.write_bytes(data)

def build(cache):
    previous_lock = json.loads((SOURCE/'source-lock.json').read_text())
    # Only read the pinned public inputs needed for this revision. Re-extract
    # OSM from its verified PBF instead of trusting an editable QA JSON cache.
    rgb_inputs=[r for r in previous_lock['rasterInputs'] if r['id'].split('/')[-1] in ['red','green','blue']]
    osm_record=next(s for s in previous_lock['sources'] if s['id']=='osm-modern')
    for record in [*rgb_inputs,osm_record]:
        path=cache/record['cache'];data=path.read_bytes()
        if len(data)!=record['bytes'] or sha(data)!=record['sha256']: raise RuntimeError('Pinned public source differs: '+record['cache'])
    import importlib.util
    module_spec=importlib.util.spec_from_file_location('hongkong_fetch',ROOT/'ops/fetch-hongkong-data.py');fetch_module=importlib.util.module_from_spec(module_spec);module_spec.loader.exec_module(fetch_module);fetch_module.extract_osm(cache)
    records = []
    def acquire(tile):
        url = f'https://s3.amazonaws.com/elevation-tiles-prod/skadi/{tile[:3]}/{tile}.hgt.gz'
        path = cache / (tile+'.hgt.gz')
        if not path.exists():
            with urllib.request.urlopen(url, timeout=120) as response:
                path.write_bytes(response.read())
        data = path.read_bytes()
        return tile, np.frombuffer(gzip.decompress(data), dtype='>i2').reshape(3601,3601), {'id':tile,'url':url,'cache':path.name,'sha256':sha(data),'bytes':len(data)}
    with concurrent.futures.ThreadPoolExecutor(4) as pool:
        tiles = list(pool.map(acquire, ['N21E113','N21E114','N22E113','N22E114']))
    inputs = {tile: data for tile,data,_ in tiles}; records = [r for _,_,r in tiles]
    pinned = previous_lock.get('revisions',{}).get('v2',{}).get('elevationInputs')
    if pinned and records != pinned: raise RuntimeError('Pinned HGT input changed')
    # Source-native 1 arcsecond, sampled into a ~150 m regional collision field.
    bounds=[21.98,113.55,22.65,114.32]; size=513; heights=[]; nodata=0
    for j in range(size):
        lat=bounds[0]+(bounds[2]-bounds[0])*j/(size-1)
        for i in range(size):
            lon=bounds[1]+(bounds[3]-bounds[1])*i/(size-1)
            tile=inputs[f'N{int(lat):02}E{int(lon):03}']; x=(lon%1)*3600; y=(1-lat%1)*3600
            ix,iy=int(x),int(y); u,v=x-ix,y-iy
            q=tile[iy:iy+2,ix:ix+2].astype(float)
            if np.any(q == -32768): nodata+=1; raise RuntimeError('HGT NoData in regional coverage')
            heights.append(round((q[0,0]*(1-u)+q[0,1]*u)*(1-v)+(q[1,0]*(1-u)+q[1,1]*u)*v))
    dem={'bounds':bounds,'columns':size,'rows':size,'encoding':'int16-le-base64','encodedHeights':base64.b64encode(np.array(heights,dtype='<i2').tobytes()).decode(),'verticalDatum':'SRTM approximate EGM96 MSL; no HKPD conversion claimed','rowOrder':'south-to-north','sourceId':'srtm-hgt-v2','sourceNativeGsdM':30,'nominalSampleM':150,'nodataSamples':nodata}
    emit(SOURCE/'resources/dem-v2.json',dem)
    base=json.loads((SOURCE/'layouts/base-2010-v1.json').read_text())
    patch=json.loads((SOURCE/'layouts/modern-v1.patch.json').read_text())
    historic=copy.deepcopy(base['entities']); modern=copy.deepcopy(historic)
    for op in patch['operations']:
        if op['op']=='remove': del modern[op['id']]
        else: modern[op['id']]=copy.deepcopy(op['value'])
    osm=json.loads((cache/'osm-extract.json').read_text())
    land_polys=list(polygonize(unary_union([LineString(f['geometry']) for f in osm['coasts']])))
    # Natural land is independently bounded by OSM coastline and pre-2010
    # SRTM. Only inland elevations >60 m can veto Landsat's water classification.
    # Neither modern coastal land nor airport grading is copied to 2010.
    natural=unary_union([p for p in land_polys if p.area<.1])
    field=np.array(heights).reshape(size,size)
    from rasterio.features import shapes
    from shapely.geometry import shape
    transform=from_bounds(bounds[1],bounds[0],bounds[3],bounds[2],size,size)
    uplands=unary_union([shape(g) for g,v in shapes((np.flipud(field)>60).astype('uint8'),mask=np.flipud(field)>60,transform=transform) if v])
    airport_land=next(p for p in land_polys if p.contains(Point(113.92,22.31)))
    lantau_land=next(p for p in land_polys if p.contains(Point(113.921,22.249)))
    stable=natural.intersection(uplands).difference(airport_land)
    # The Landsat path/row does not cover the entire regional rectangle. Its
    # zero DN is missing data, not black ground and not an MNDWI observation.
    # Corroborate missing offshore pixels with pre-event HGT and independent
    # natural-island outlines; never use this rule inside the airport island.
    from scipy.ndimage import map_coordinates, label
    import rasterio
    from rasterio.warp import reproject,Resampling
    image_size=2048;ib=[bounds[1],bounds[0],bounds[3],bounds[2]]
    it=from_bounds(*ib,image_size,image_size)
    row,col=np.meshgrid(np.arange(image_size),np.arange(image_size),indexing='ij')
    source_h=map_coordinates(np.flipud(field).astype(float),[(row+.5)*size/image_size-.5,(col+.5)*size/image_size-.5],order=1,mode='nearest')
    known_islands=rasterize([(mapping(natural),1)],out_shape=(image_size,image_size),transform=it).astype(bool)
    diagnostics=[]
    for era,entities in [('2010-v2',historic),('modern-v2',modern)]:
        item='LT05_L2SP_122044_20100326_02_T1' if era.startswith('2010') else 'LC08_L2SP_122044_20260202_02_T1'
        bands=[];missing=np.ones((image_size,image_size),dtype=bool)
        for k in ['red','green','blue']:
            dst=np.zeros((image_size,image_size),dtype='uint16')
            with rasterio.open(cache/(item+'-'+k+'.tif')) as src: reproject(src.read(1),dst,src_transform=src.transform,src_crs=src.crs,dst_transform=it,dst_crs='EPSG:4326',resampling=Resampling.bilinear)
            missing&=dst==0;bands.append(dst*.0000275-.2)
        old_sea=unary_union([Polygon(f['geometry'],f.get('holes',[])) for f in entities.values() if f.get('tags',{}).get('water')=='sea'])
        # V1's rectangular airport-island override also cut into Lantau. Modern
        # natural-island coastline is authoritative for the modern edition;
        # its coastal reclamation is NEVER installed in the historical edition.
        restored=stable.union(lantau_land) if era.startswith('modern') else stable
        sea=old_sea.difference(restored)
        observed_sea=rasterize([(mapping(sea),1)],out_shape=(image_size,image_size),transform=it).astype(bool)
        candidates=missing&~known_islands&(source_h<=2)
        connected,_=label(observed_sea|candidates)
        accepted=np.isin(connected,np.unique(connected[observed_sea]))&candidates
        missing_sea=unary_union([shape(g) for g,v in shapes(accepted.astype('uint8'),mask=accepted,transform=it) if v]).simplify(.00012,preserve_topology=True)
        sea=sea.union(missing_sea).difference(restored).difference(airport_land if era.startswith('modern') else Polygon())
        # Round the topology itself before serializing coordinates. Rounding
        # rings independently can self-intersect where two water masks meet,
        # making prepared covers() incorrectly remove whole 125m cells.
        sea=set_precision(sea,1e-7)
        removed=old_sea.intersection(restored)
        diagnostics.append({'era':era,'falseSeaRemovedSqMApprox':round(removed.area*111320**2*math.cos(math.radians(22.3))), 'missingRgbPixels':int(missing.sum()),'missingOffshorePixelsAccepted':int(accepted.sum()),'missingLandAlbedo':'Estimated height-dependent neutral vegetation, not satellite photography','guard':'Missing RGB: only pre-event HGT <=2m outside independently mapped islands connected to dated sea; historical airport and lowlands are not replaced by modern coastal land. Modern: restore pinned Lantau; historical: restore only corroborated natural uplands.'})
        for key in list(entities):
            if entities[key].get('tags',{}).get('water')=='sea': del entities[key]
        for i,p in enumerate(sea.geoms if sea.geom_type=='MultiPolygon' else [sea]):
            rnd=lambda r:[[round(x,7),round(y,7)] for x,y in r.coords]
            f={'id':'sea/'+str(i),'type':'feature','sourceId':'coast-corroborated-v2','geometry':rnd(p.exterior),'holes':[rnd(r) for r in p.interiors],'tags':{'natural':'water','water':'sea'}};entities[f['id']]=f
        dem_bytes=(SOURCE/'resources/dem-v2.json').read_bytes();entities['dem']={'id':'dem','type':'resource','sourceId':'srtm-hgt-v2','kind':'dem','file':'dem-v2.json','sha256':sha(dem_bytes),'bytes':len(dem_bytes)}
        old_image=entities['imagery'];im=Image.open(SOURCE/'resources'/old_image['file']).convert('RGB');rgb=np.array(im)
        # Restore natural-land RGB previously painted sea from the SAME dated
        # source, never a modern photograph in the historical texture.
        rgb=(np.clip((np.stack(bands,axis=2)-.015)/.28,0,1)**.7*255).astype('uint8')
        fallback=np.zeros_like(rgb);blend=np.clip(source_h/900,0,1)
        for channel,(low,high) in enumerate([(113,102),(126,116),(91,93)]): fallback[:,:,channel]=low+(high-low)*blend
        rgb[missing]=fallback[missing]
        mask=rasterize([(mapping(sea),1)],out_shape=(im.height,im.width),transform=it).astype(bool);rgb[mask]=[72,113,128]
        import io
        buf=io.BytesIO();Image.fromarray(rgb).save(buf,format='WEBP',quality=84,method=6);name=era+'-overview.webp';emit(SOURCE/'resources'/name,buf.getvalue())
        entities['imagery']={**old_image,'file':name,'bytes':len(buf.getvalue()),'sha256':sha(buf.getvalue())}
    # New source objects have explicit dates/limitations. Building meshes are
    # derived separately, and immutable source entities carry their spec IDs.
    for id,osm_id,name in [('north-satellite-2010','way/155502514','North Satellite Concourse (opened 2009-12)'),('skypier-2010','way/181594810','SkyPier (opened 2009-12)')]:
        raw=copy.deepcopy(modern[osm_id]);raw.update(id=id,sourceId='aahk-20100115',geometrySourceId='osm-modern',estimatedAccuracyM=20)
        raw['tags'].update(name=name,height='16' if 'satellite' in id else '20');raw['historicalFootprintNote']='Approximate retained core, not a surveyed 2010 outline; corroborated on 2010 Landsat and 2010 ADC. Modern extensions excluded.'
        # SkyPier's modern transfer building incorporates later extensions;
        # keep only the original pier core east of the access building.
        if id=='skypier-2010':
            raw['geometry']=[[113.94327,22.31839],[113.94434,22.31807],[113.94420,22.31764],[113.94313,22.31796],[113.94327,22.31839]]
        historic[id]=raw
    # Preserve the published nosewheel stop. V1's synthetic handoff incorrectly
    # pointed the aircraft along the east-hall facade, placing a wing inside T1.
    # The recovered chart's eastward apron axis is normal to that facade. This
    # remains an estimated apron join, not a newly claimed surveyed heading.
    stop=historic['stand/N24']['geometry'][-1];r=historic['old-north']['ends'];scale=111320*math.cos(math.radians(stop[1]));east=(r[1]['longitude']-r[0]['longitude'])*scale;north=(r[1]['latitude']-r[0]['latitude'])*111320;length=math.hypot(east,north);back=[round(stop[0]-145*east/length/scale,7),round(stop[1]-145*north/length/111320,7)]
    historic['stand/N24']['geometry']=[back,stop];historic['stand/N24']['geometrySourceId']='cad-adc-20100408';historic['stand/N24']['headingNotes']='Estimated chart apron-axis alignment normal to the recovered T1 facade. Published nosewheel stop unchanged; handoff and 15m CG setback are simulator estimates.'
    historic['taxi/apron-N24']['geometry'][-1]=back
    # Roof profiles are visual estimates, distinct from published tower tops.
    for entities in [historic,modern]:
        for f in entities.values():
            t=f.get('tags',{});terminal=t.get('aeroway') in ['terminal','concourse'] or t.get('building')=='terminal'
            if terminal or f['id']=='skypier-2010':
                f['architecture']={'generator':'hk-roof-v2','profile':'wing-wave' if f['id'] in ['terminal-1-main','way/772085062'] or t.get('aeroway')=='concourse' else 'barrel','eaveM':15 if terminal else 17,'riseM':10 if f['id'] in ['terminal-1-main','way/772085062'] else 5,'bayM':36,'sourceId':'hkie-t1','estimated':True}
            if f['id'] in ['control-tower','way/393439479','way/280219259','way/1340966757']:
                f['architecture']={'generator':'hk-tower-v2','profile':'tiered-tower','sourceId':f['sourceId'],'estimated':True}
            if f['id'].startswith('way/125604218') or f['id']=='way/1256042190': f['partOf']='way/772085062'
    # Satellite airbridge count is official; locations and fixed-section lengths
    # are visual estimates on the recovered core, not copied modern gate plans.
    satellite=historic['north-satellite-2010'];poly=Polygon(satellite['geometry'])
    minlon,minlat,maxlon,maxlat=poly.bounds
    for side in [-1,1]:
        for i in range(5):
            lat=minlat+(maxlat-minlat)*(i+1)/6;lon=minlon if side<0 else maxlon
            from shapely.ops import nearest_points
            start=nearest_points(poly.boundary,Point(lon,lat))[0];lon,lat=start.x,start.y
            id=f'bridge/satellite-2010/{side}/{i}'
            historic[id]={'id':id,'type':'feature','sourceId':'aahk-20100115','tags':{'aeroway':'jet_bridge','name':'North Satellite fixed airbridge (estimated)'},'geometry':[[round(lon,7),round(lat,7)],[round(lon+side*.00016,7),round(lat,7)]],'architecture':{'generator':'hk-bridge-v2','profile':'airbridge','baseAboveGroundM':4.8,'heightM':3.2,'widthM':3.4,'estimated':True}}
    # One fixed stub beside N24, outside the nosewheel centreline. The movable
    # section is retracted; a parked aircraft is never enclosed by a solid hose.
    line=historic['stand/N24']['geometry'];nose=line[-1];back=line[0];scale=111320*math.cos(math.radians(nose[1]));east=(nose[0]-back[0])*scale;north=(nose[1]-back[1])*111320;length=math.hypot(east,north);forward=(east/length,north/length);left=(-forward[1],forward[0])
    # The fixed section is retracted beyond the aircraft's forward envelope,
    # leaving the nose/wing volume clear even while stationary at the CG stop.
    stub=[[round(nose[0]+(forward[0]*front+left[0]*side)/scale,7),round(nose[1]+(forward[1]*front+left[1]*side)/111320,7)] for front,side in [(8,8),(-3,8)]]
    id='bridge/t1-n24-2010'
    historic[id]={'id':id,'type':'feature','sourceId':'cad-adc-20100408','tags':{'aeroway':'jet_bridge','name':'T1 N24 retracted fixed airbridge (estimated)'},'geometry':stub,'architecture':{'generator':'hk-bridge-v2','profile':'airbridge','baseAboveGroundM':5.5,'heightM':3.2,'widthM':3.4,'estimated':True}}
    # A bridge is an elevated solid, with open taxi clearance under its deck.
    if 'way/765431137' in modern:
        modern['way/765431137']['architecture']={'generator':'hk-bridge-v2','profile':'skybridge','baseAboveGroundM':28,'heightM':7,'sourceId':'aahk-skybridge-2022','estimated':True}
    # Only original fixed airbridge sections are represented, not moving hoses
    # into parked aircraft. Modern raw OSM is never installed in the 2010 set.
    for f in osm['features']:
        if f['tags'].get('aeroway')=='jet_bridge' and f['tags'].get('bridge:movable')!='yes' and all(113.88<lon<113.96 and 22.29<lat<22.33 for lon,lat in f['geometry']):
            modern['bridge/'+f['id']]={'id':'bridge/'+f['id'],'type':'feature','sourceId':'osm-modern','tags':{'aeroway':'jet_bridge','name':'Fixed airbridge '+f['tags'].get('ref','')},'geometry':f['geometry'],'architecture':{'generator':'hk-bridge-v2','profile':'airbridge','baseAboveGroundM':4.8,'heightM':3.2,'widthM':3.4,'estimated':True}}
    base.update(layoutId='vhhh/2010-v2',revision=2,entities=historic)
    new_patch={**patch,'layoutId':'vhhh/modern-v2','revision':2,'baseHash':sha(encode(base)),'operations':[]}
    for id in sorted(set(historic)|set(modern)):
        if id not in modern: op={'op':'remove','id':id,'sourceId':'cad-aip-modern'}
        elif id not in historic: op={'op':'add','id':id,'value':modern[id],'sourceId':modern[id]['sourceId']}
        elif historic[id]!=modern[id]: op={'op':'replace','id':id,'value':modern[id],'sourceId':modern[id]['sourceId']}
        else: continue
        new_patch['operations'].append(op)
    emit(SOURCE/'layouts/base-2010-v2.json',base);emit(SOURCE/'layouts/modern-v2.patch.json',new_patch)
    previous_lock.setdefault('revisions',{})['v2']={'baselineSha256':sha(encode(base)),'patchSha256':sha(encode(new_patch)),'elevationInputs':records,'shoreDiagnostics':diagnostics,'dtmAssessment':{'url':'https://www.landsd.gov.hk/en/spatial-data/open-data/kf_dtm.html','resolutionM':5,'horizontalDatum':'Hong Kong 1980 Grid','verticalDatum':'HKPD','surveyYears':[2014,2015],'decision':'Not used: post-2010 engineering cannot be treated as 2010 terrain; numerical pre-event HGT is used instead.'}}
    additions=[{'id':'srtm-hgt-v2','url':'https://registry.opendata.aws/terrain-tiles/','version':'Pinned Skadi 1 arcsecond numerical HGT, acquired 2026-12-13; SRTM February 2000 with upstream void filling; regional quantization 1m','license':'Mapzen/Tilezen; USGS SRTM attribution per https://github.com/tilezen/joerd/blob/master/docs/attribution.md'}, {'id':'coast-corroborated-v2','url':'https://download.geofabrik.de/asia/china/hong-kong-261211.osm.pbf','version':'Modern Lantau: pinned OSM coast corrects the v1 airport-rectangle overcut. Historical: dated Landsat lowlands, vetoed only on corroborated HGT uplands inside natural OSM land; actual airport island excluded. No modern coastal reclamation copied to 2010.','license':'USGS public domain / ODbL-1.0'}, {'id':'aahk-20100115','url':'https://www.hongkongairport.com/en/media-centre/press-release/2010/pr_983','version':'2010-01-15 official opening; soft opening December 2009; simplified core outlines, heights and details estimated'}, {'id':'hkie-t1','url':'https://hkie.org.hk/ea/en/project/9','version':'HKIE project 9, retrieved 2026-12-13: wing-like roof, east hall wave and scalloped west branches; factual design reference; no photography redistributed'}, {'id':'aahk-skybridge-2022','url':'https://www.hongkongairport.com/iwov-resources/html/hkairportnews/2022issue174/hkairportnews2022issue174.pdf','version':'November 2022 opening, airport news issue 174; modern only'}]
    for record in additions:
        existing=next((i for i,s in enumerate(previous_lock['sources']) if s['id']==record['id']),None)
        if existing is None: previous_lock['sources'].append(record)
        else: previous_lock['sources'][existing]=record
    (SOURCE/'source-lock.json').write_bytes(encode(previous_lock))
    print(json.dumps({'elevationInputs':len(records),'nodata':nodata,'coast':diagnostics,'baseHash':new_patch['baseHash']},indent=2))
if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('--cache',help='cache path inside the active QA batch');parser.add_argument('--replace-unpublished-draft',action='store_true');args=parser.parse_args();REPLACE_DRAFT=args.replace_unpublished_draft;build(batch_path(args.cache or 'hongkong/sources'))

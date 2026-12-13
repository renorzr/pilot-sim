#!/usr/bin/env python3
"""Offline source authoring: dated Landsat water/RGB + CAD chart + OSM.
Normal JS builds verify the committed derivatives and do not require Python.
Changing an immutable baseline requires --new-baseline and a new version review.
"""
from qa_sources import batch_path
import argparse, copy, hashlib, json, math, pathlib
import numpy as np, rasterio
from rasterio.warp import reproject, Resampling
from rasterio.transform import from_bounds
from rasterio.features import shapes, rasterize
from shapely.geometry import shape, mapping, Polygon, LineString, box
from shapely.ops import unary_union, linemerge
from scipy.ndimage import binary_closing, binary_fill_holes, label
from PIL import Image
ROOT=pathlib.Path(__file__).resolve().parents[1];SOURCE=ROOT/'ops/assets/hongkong';rad=math.pi/180;M=6378137*rad

def digest(data):return hashlib.sha256(data).hexdigest()
def encode(v):return (json.dumps(v,ensure_ascii=False,separators=(',',':'))+'\n').encode()
def output(path,data,replace=False):
 data=data if isinstance(data,bytes) else encode(data);path.parent.mkdir(parents=True,exist_ok=True)
 if path.exists() and path.read_bytes()!=data and not replace:raise RuntimeError('Immutable derivative differs: '+str(path)+'; author a new baseline revision')
 path.write_bytes(data)
def dms(d,m,s):return d+m/60+s/3600
def point(lat,lon):return {'latitude':lat,'longitude':lon}
def move(p,heading,distance):return point(p['latitude']+math.cos(heading*rad)*distance/M,p['longitude']+math.sin(heading*rad)*distance/(M*math.cos(p['latitude']*rad)))
def runway(physical,labels,coords,displaced,ldas,edition,heading=70.793056):
 thresholds=[point(*p) for p in coords];ends=[]
 for i,p in enumerate(thresholds):
  q=move(p,heading+(180 if not i else 0),displaced[i]);ends.append({'id':labels[i],**q,'threshold':p,'elevationM':(22 if physical=='old-north' else 23.3 if physical=='new-north' else 27)*.3048,'displacedThresholdM':displaced[i],'trueHeadingDeg':heading+i*180,'declaredDistances':{'tora':3800,'toda':4100 if edition=='cad-aip-2010' else 3860 if physical=='new-north' else 3978 if physical=='old-north' else 4100,'asda':3800,'lda':ldas[i]}})
 # The rebuilt centre has two offset 3800m declared takeoff segments; its
 # complete physical pavement is their union, not THR-to-THR or an assumed 3800.
 if edition=='cad-aip-modern' and physical=='old-north':
  ends[0].update(move(thresholds[1],heading+180,ldas[1]));ends[1].update(move(thresholds[0],heading,ldas[0]))
  for e in ends:e['physicalThresholdOffsetM']=None
 length=3800
 if edition=='cad-aip-modern' and physical=='old-north':
  e=(ends[1]['longitude']-ends[0]['longitude'])*M*math.cos(ends[0]['latitude']*rad);n=(ends[1]['latitude']-ends[0]['latitude'])*M;length=round(math.hypot(e,n),3)
 return {'id':physical,'type':'runway','sourceId':edition,'physicalId':'vhhh/'+physical,'publishedDirectionalLengthM':3800,'lengthM':length,'widthM':60,'surface':'ASP','lighted':True,'ends':ends}
def frame(p,heading):
 co=math.cos(heading*rad);si=math.sin(heading*rad);scale=M*math.cos(p['latitude']*rad)
 def unproject(x,z):return [round(p['longitude']+(x*co-z*si)/scale,7),round(p['latitude']+(-x*si-z*co)/M,7)]
 def project(lon,lat):
  e=(lon-p['longitude'])*scale;n=(lat-p['latitude'])*M;return [e*co-n*si,-(e*si+n*co)]
 return project,unproject

def build(cache,replace,update_modern=False):
 survey=json.loads((SOURCE/'layouts/survey-notes.json').read_text());items=json.loads((cache/'landsat-selected.json').read_text());entities={}
 historicalRunways=[runway('old-north',['07L','25R'],[(dms(22,18,39.30),dms(113,53,52.68)),(dms(22,19,16.04),dms(113,55,46.70))],[173,174],[3627,3626],'cad-aip-2010'),runway('south',['07R','25L'],[(dms(22,17,48.03),dms(113,53,58.00)),(dms(22,18,26.75),dms(113,55,58.16))],[160,0],[3640,3800],'cad-aip-2010')]
 modernRunways=[runway('old-north',['07C','25C'],[(dms(22,18,40.58),dms(113,53,56.64)),(dms(22,19,12.85),dms(113,55,36.78))],[171,171],[3629,3629],'cad-aip-modern',70.9),runway('south',['07R','25L'],[(dms(22,17,48.03),dms(113,53,57.99)),(dms(22,18,26.75),dms(113,55,58.15))],[160,0],[3640,3800],'cad-aip-modern',70.9),runway('new-north',['07L','25R'],[(dms(22,19,17.72),dms(113,52,56.26)),(dms(22,19,54.45),dms(113,54,50.24))],[174,174],[3626,3626],'cad-aip-modern',70.9)]
 for r in historicalRunways:entities[r['id']]=r
 # Use surveyed physical runway bearing for the chart similarity transform.
 west=historicalRunways[0]['ends'][0];east=historicalRunways[0]['ends'][1];e=(east['longitude']-west['longitude'])*M*math.cos(west['latitude']*rad);n=(east['latitude']-west['latitude'])*M;heading=math.atan2(e,n)/rad
 project,unproject=frame(west,heading)
 controls=survey['historicalChartRegistration']['controls'];matrix=np.array([[*c['pixel'],1] for c in controls]);targets=np.array([project(r['ends'][i]['longitude'],r['ends'][i]['latitude']) for r in historicalRunways for i in [0,1]])
 coefficients=np.linalg.lstsq(matrix,targets,rcond=None)[0]
 def chart(p):
  x,z=np.array([*p,1])@coefficients;return unproject(x,z)
 for ref,pixels in survey['historicTaxiLines'].items():entities['taxi/'+ref]={'id':'taxi/'+ref,'type':'feature','sourceId':'cad-adc-20100408','estimatedAccuracyM':15,'tags':{'aeroway':'taxiway','ref':ref,'width':'30'},'geometry':[chart(p) for p in pixels]}
 for b in survey['historicBuildings']:
  ring=[chart(p) for p in b['ring']];ring.append(ring[0]);entities[b['id']]={'id':b['id'],'type':'feature','sourceId':'cad-adc-20100408','estimatedHeight':True,'tags':{'building':'terminal' if 'terminal' in b['id'] else 'yes','aeroway':'terminal' if 'terminal' in b['id'] else 'building','height':str(b['heightM']),'name':b['name']},'geometry':ring}
 # Published first nosewheel stop N24 (AD2-4A 2010-09-23); the chart apron
 # connection is game-estimated. It is a 2010 coordinate, not modern OSM reuse.
 stand=[dms(113,55,53.21),dms(22,18,53.02)];standLocal=project(*stand)
 # W1 apron north of the terminal branch, clear of the building footprint.
 handoff=unproject(standLocal[0]-145,standLocal[1]);entities['stand/N24']={'id':'stand/N24','type':'feature','sourceId':'cad-aip-2010','tags':{'aeroway':'parking_position','ref':'N24'},'geometry':[handoff,stand],'stopIsNosewheel':True}
 entities['taxi/apron-N24']={'id':'taxi/apron-N24','type':'feature','sourceId':'cad-adc-20100408','estimatedAccuracyM':20,'tags':{'aeroway':'taxiway','ref':'APRON N24','width':'45'},'geometry':[chart([1930,560]),chart([1930,610]),handoff]}
 # Include named apron land to keep taxi/stand elevation independent of coarse DEM.
 apron=[chart(p) for p in [[550,520],[2045,520],[2200,550],[2200,1150],[1800,1350],[900,1200],[480,1080],[480,520],[550,520]]]
 entities['airport-boundary']={'id':'airport-boundary','type':'feature','sourceId':'cad-adc-20100408','tags':{'aeroway':'aerodrome'},'geometry':apron}
 nav2010={'07L':['IZSL',111.1,3,51,[dms(113,56,2.35),dms(22,19,21.08)]],'25R':['ITFR',110.9,3,50,[dms(113,53,37.07),dms(22,18,34.27)]],'07R':['ISR',109.3,3,50,[dms(113,56,7.9),dms(22,18,29.89)]],'25L':['IFL',108.9,3,51,[dms(113,53,42.8),dms(22,17,43.13)]]}
 navModern={'07C':['IZSC',109.3,3,50,[dms(113,56,6.89),dms(22,19,22.54)]],'25C':['ITFC',109.3,3,51,[dms(113,53,26.53),dms(22,18,30.88)]],'07R':['IZSR',110.9,3,51,[dms(113,56,8.39),dms(22,18,30.05)]],'25L':['ITFL',110.9,3,53,[dms(113,53,42.30),dms(22,17,42.98)]],'07L':['IZSL',111.55,3,56,[dms(113,55,7.54),dms(22,20,.02)]],'25R':['ITFR',108.75,3.1,58,[dms(113,52,40.61),dms(22,19,12.67)]]}
 def navs(table,runways,source):return {'nav/'+end:{'id':'nav/'+end,'type':'navigation','runwayPhysicalId':r['physicalId'],'runwayEndId':end,'ident':v[0],'frequencyMHz':v[1],'glideSlopeDeg':v[2],'thresholdCrossingM':v[3]*.3048,'localizer':v[4],'sourceId':source,'guidance':'Simplified simulator straight localizer/glide slope; not a complete certified procedure'} for end,v in table.items() for r in runways if any(e['id']==end for e in r['ends'])}
 entities.update(navs(nav2010,historicalRunways,'cad-aip-2010'))
 # Landsat is resampled into a fixed north-up raster. Ocean is the large
 # connected MNDWI water region; enclosed reservoirs are not sea surfaces.
 bounds=[113.55,21.98,114.32,22.65];size=2048;transform=from_bounds(*bounds,size,size);coasts={};resources={};imagery={}
 for era,item in zip(['2010-v1','modern-v1'],items):
  bands={}
  for key in ['red','green','blue','swir16','qa_pixel']:
   dst=np.zeros((size,size),dtype='uint16')
   with rasterio.open(cache/(item['id']+'-'+key+'.tif')) as src:reproject(src.read(1),dst,src_transform=src.transform,src_crs=src.crs,dst_transform=transform,dst_crs='EPSG:4326',resampling=Resampling.nearest if key=='qa_pixel' else Resampling.bilinear)
   bands[key]=dst
  g=bands['green']*.0000275-.2;s=bands['swir16']*.0000275-.2
  water=(g-s)/(np.maximum(g+s,.001))>.12
  water=binary_closing(water,iterations=1);labels,count=label(water);counts=np.bincount(labels.ravel());counts[0]=0;water=labels==counts.argmax()
  polys=[shape(p).simplify(.00012,preserve_topology=True) for p,v in shapes(water.astype('uint8'),mask=water,transform=transform) if v==1];ocean=unary_union(polys)
  if era=='modern-v1':
   osm=json.loads((cache/'osm-extract.json').read_text());merged=linemerge([LineString(f['geometry']) for f in osm['coasts']]);airportLand=next(Polygon(l) for l in merged.geoms if l.is_ring and len(l.coords)>300 and 113.87<l.bounds[0]<113.88 and l.bounds[2]>113.95)
   region=box(113.875,22.288,113.964,22.337);ocean=ocean.difference(region).union(region.difference(airportLand))
  features=[]
  for i,p in enumerate(ocean.geoms if ocean.geom_type=='MultiPolygon' else [ocean]):
   if p.area<.0000003:continue
   rnd=lambda ring:[[round(x,7),round(y,7)] for x,y in ring.coords]
   features.append({'id':'sea/'+str(i),'type':'feature','sourceId':'landsat-'+era,'tags':{'natural':'water','water':'sea'},'geometry':rnd(p.exterior),'holes':[rnd(r) for r in p.interiors if Polygon(r).area>.0000002]})
  coasts[era]=features
  # Source-native 30m RGB. No modern image can enter the historic descriptor.
  rgb=np.stack([bands[k]*.0000275-.2 for k in ['red','green','blue']],axis=2);rgb=(np.clip((rgb-.015)/.28,0,1)**.7*255).astype('uint8')
  mask=rasterize([(mapping(ocean),1)],out_shape=(size,size),transform=transform).astype(bool);rgb[mask]=[72,113,128]
  image=Image.fromarray(rgb);p=SOURCE/f'resources/{era}-overview.webp';buf=__import__('io').BytesIO();image.save(buf,format='WEBP',quality=84,method=6);output(p,buf.getvalue(),replace)
  cloudy=np.bitwise_and(bands['qa_pixel'],(1<<3)|(1<<4))!=0
  imag={'id':'imagery','type':'resource','sourceId':'landsat-'+era,'kind':'imagery','file':p.name,'bounds':bounds,'width':size,'height':size,'sourceNativeGsdM':30,'sha256':digest(p.read_bytes()),'bytes':p.stat().st_size,'cloudPixelsPercent':round(float(cloudy.mean()*100),3),'observedAt':item['properties']['datetime']}
  imagery[era]=imag
 for f in coasts['2010-v1']:entities[f['id']]=f
 entities['imagery']=imagery['2010-v1'];dem=SOURCE/'resources/dem-v1.json';entities['dem']={'id':'dem','type':'resource','sourceId':'mapzen-srtm','kind':'dem','file':dem.name,'sha256':digest(dem.read_bytes()),'bytes':dem.stat().st_size}
 base={'schema':1,'layoutId':'vhhh/2010-v1','revision':1,'airportId':'hongkong-2010-v1','defaultRunwayId':'07L','observationDate':'2010-04-13','magneticVariationDeg':-2,'airport':{'ident':'VHHH','iata':'HKG','name':'Hong Kong International Airport','latitude':dms(22,18,32.11),'longitude':dms(113,54,52.57),'elevationM':28*.3048},'entities':entities}
 modern=copy.deepcopy(entities)
 # Explicit semantic replacement, stable physical IDs, no array-index patches.
 for id in list(modern):
  if modern[id]['type'] in ['feature','navigation']:del modern[id]
 modern.update({r['id']:r for r in modernRunways});modern.update(navs(navModern,modernRunways,'cad-aip-modern'))
 for f in osm['features']:
  tags=f['tags'];kind=tags.get('aeroway');p=Polygon(f['geometry']) if f['geometry'][0]==f['geometry'][-1] and len(f['geometry'])>3 else None
  if kind in ['runway','stopway','construction','jet_bridge','parking_position']:continue
  if not any(113.875<=lon<=113.96 and 22.285<=lat<=22.337 for lon,lat in f['geometry']):continue
  if tags.get('building') and not airportLand.intersects(p or LineString(f['geometry'])):continue
  if kind not in ['taxiway','taxilane','terminal','concourse','apron','hangar'] and not tags.get('building'):continue
  kept={k:v for k,v in tags.items() if k in ['building','aeroway','height','building:levels','name','ref','width','oneway']}
  modern[f['id']]={**f,'tags':kept,'type':'feature','sourceId':'osm-modern','estimatedHeight':'height' not in tags}
 for obstacle in survey['modernObstacleElevations']:
  f=modern[obstacle['id']];f.update({'sourceId':'cad-aip-modern','geometrySourceId':'osm-modern','estimatedHeight':False,'obstacleElevationFtAMSL':obstacle['elevationFtAMSL'],'obstaclePosition':[obstacle['longitude'],obstacle['latitude']],'obstacleReference':'AD2.10 / '+str(obstacle['aipObstacle']),'verticalModel':'Published maximum top AMSL on simplified full OSM footprint prism'})
 for f in coasts['modern-v1']:modern[f['id']]=f
 modern['imagery']=imagery['modern-v1'];modern['airport-boundary']={'id':'airport-boundary','type':'feature','sourceId':'osm-modern','tags':{'aeroway':'aerodrome'},'geometry':[[round(x,7),round(y,7)] for x,y in airportLand.exterior.coords]}
 # N24 still exists. Keep its actual modern OSM centreline, not historic stop.
 standModern=next(f for f in osm['features'] if f['tags'].get('aeroway')=='parking_position' and f['tags'].get('ref')=='N24')
 modern['stand/N24']={**standModern,'id':'stand/N24','type':'feature','sourceId':'osm-modern'}
 def patch_for():
  operations=[]
  for id in sorted(set(entities)|set(modern)):
   if id not in modern:operations.append({'op':'remove','id':id,'sourceId':'cad-aip-modern'})
   elif id not in entities:operations.append({'op':'add','id':id,'value':modern[id],'sourceId':modern[id]['sourceId']})
   elif entities[id]!=modern[id]:operations.append({'op':'replace','id':id,'value':modern[id],'sourceId':modern[id]['sourceId']})
  return {'schema':1,'layoutId':'vhhh/modern-v1','revision':1,'airportId':'hongkong','defaultRunwayId':'07R','observationDate':'2026-11-26','magneticVariationDeg':-3,'baseHash':digest(encode(base)),'operations':operations}
 output(SOURCE/'layouts/base-2010-v1.json',base,replace);output(SOURCE/'layouts/modern-v1.patch.json',patch_for(),replace or update_modern)
 acquisition=json.loads((cache/'acquisition.json').read_text())
 docs=[('cad-adc-20100408','adc-20100408.pdf','https://acehk.org.hk/image/data/news/safety_by_design/6_TommyLeung_Design_for_safety_and_Risk_in_HKIA.pdf','CAD AD2-80A 2010-04-08 reproduced p35; chart reference only, no PDF/photographs shipped'),('cad-aip-modern','aip-modern.html','https://www.ais.gov.hk/eaip_20261126/2026-11-26-000000/html/eAIP/VH-AD-2-VHHH-en-US.html','Hong Kong eAIP effective 2026-11-26 AD2.10/.12/.13/.19; ADC1 2026-10-29'),('cx780-report','cad-cx780.pdf','https://www.cad.gov.hk/reports/2%20Final%20Report%20-%20CX%20780%202013%2007%20web%20access%20compliant.pdf','Aircraft Accident Report 2/2013; event 2010-04-13; section 1.10.2'),('osm-modern','hong-kong.osm.pbf','https://download.geofabrik.de/asia/china/hong-kong-latest.osm.pbf','Geofabrik Hong Kong download 2026-12-12; actual OSM timestamps preserved in raw PBF')]
 previous=json.loads((SOURCE/'source-lock.json').read_text()) if (SOURCE/'source-lock.json').exists() else None
 def reference(file,id):
  if (cache/file).exists():return {'sha256':digest((cache/file).read_bytes()),'bytes':(cache/file).stat().st_size}
  if previous:
   record=next((s for s in previous['sources'] if s['id']==id),None)
   if record:return {k:record[k] for k in ['sha256','bytes']}
  raise RuntimeError('Missing pinned reference '+file)
 sources=[{'id':id,'url':url,'cache':file,'version':version,**reference(file,id),'license':'ODbL-1.0' if id=='osm-modern' else 'Published factual coordinates; reference documents not redistributed'} for id,file,url,version in docs]
 sources += [{'id':'cad-aip-2010','url':'https://www.scribd.com/document/43407192/AD','version':'CAD AIP 2010 archive; AD2-8 2010-08-26; nav AD2-13 2009-09-24 and AD2-14 2008-05-08; stand AD2-4A 2010-09-23','limitations':'Runway declarations and numbering cross-checked against pre-event 2010-04-08 chart and CX780 report. No surveyed change log between April and August/September available; stand stop coordinates are the nearest recovered 2010 edition. Factual transcription only; no document redistributed.'},{'id':'mapzen-srtm','url':'https://registry.opendata.aws/terrain-tiles/','version':'Terrarium zoom10; SRTM/GMTED historical elevations; acquisition input hashes below','license':'https://github.com/tilezen/joerd/blob/master/docs/attribution.md'}]
 for era,item in zip(['2010-v1','modern-v1'],items):sources.append({'id':'landsat-'+era,'url':'https://planetarycomputer.microsoft.com/api/stac/v1/collections/landsat-c2-l2/items/'+item['id'],'version':item['id'],'observedAt':item['properties']['datetime'],'license':'USGS public domain','sourceNativeGsdM':30,'stacSha256':digest(json.dumps(item,sort_keys=True).encode())})
 lock={'schema':1,'sources':sources,'rasterInputs':acquisition['sources'],'baselineSha256':digest(encode(base)),'patchSha256':digest(encode(patch_for())),'registration':survey['historicalChartRegistration'],'limitations':['Simplified airport geometry; chart digitization ~15m, Landsat shoreline ~30–60m; not a navigation product.','Historical minor buildings, cargo buildings hidden in reference, jet bridges and fine obstacles are incomplete and are not replaced by modern sources.','Landsat overview is source 30m, rendered at ~37m; cloud/shadow fraction is reported per resource. No modern imagery used in 2010.']}
 lock['supportingDocuments']=[{'id':f'cad-iac-modern-{i:02}A','url':f'https://www.ais.gov.hk/eaip_20261126/2026-11-26-000000/pdf/VH-AD-2-VHHH-IAC-{i:02}A.pdf','sha256':digest((cache/f'iac-modern-{i:02}A.pdf').read_bytes()) if (cache/f'iac-modern-{i:02}A.pdf').exists() else next(s['sha256'] for s in previous['supportingDocuments'] if s['id']==f'cad-iac-modern-{i:02}A'),'version':'eAIP effective 2026-11-26; ILS RDH read from chart'} for i in range(1,7)]+[{'id':'cad-iac-archive-20120307','url':'https://www.vaughangeorge.com/fsx/aip/VHHH.pdf','sha256':digest((cache/'aip-archive.pdf').read_bytes()) if (cache/'aip-archive.pdf').exists() else next(s['sha256'] for s in previous['supportingDocuments'] if s['id']=='cad-iac-archive-20120307'),'version':'2012-03-07 chart compilation; historical TCH corroboration only, not proof of no intervening change'}]
 output(SOURCE/'source-lock.json',lock,replace or update_modern);print('Source baseline',len(entities),'entities; modern',len(modern),'entities; coastline/imagery independent',flush=True)
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--cache',help='cache path inside the active QA batch');p.add_argument('--new-baseline',action='store_true');p.add_argument('--update-modern',action='store_true');a=p.parse_args();build(batch_path(a.cache or 'hongkong/sources'),a.new_baseline,a.update_modern)

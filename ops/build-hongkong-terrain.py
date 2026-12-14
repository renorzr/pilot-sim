#!/usr/bin/env python3
"""Clip the shared rendered/contact triangles to the selected dated coastline."""
from qa_sources import batch_path
import sys,json,pathlib,math,gzip,struct,hashlib
import numpy as np
from shapely.geometry import Polygon
from shapely.ops import unary_union
from shapely.prepared import prep
from shapely import constrained_delaunay_triangles
ROOT=pathlib.Path(__file__).resolve().parents[1];d=json.loads((batch_path('hongkong') / f'terrain-grid-{sys.argv[1]}.json').read_text());c=d['config'];M=6378137*math.pi/180;scale=M*math.cos(d['origin']['latitude']*math.pi/180);co=math.cos(d['heading']*math.pi/180);si=math.sin(d['heading']*math.pi/180)
def project(p):
 e=(p[0]-d['origin']['longitude'])*scale;n=(p[1]-d['origin']['latitude'])*M;return (e*co-n*si,-(e*si+n*co))
sea=unary_union([Polygon([project(p) for p in f['geometry']],[[project(p) for p in ring] for ring in f.get('holes',[])]) for f in d['sea']]);index=prep(sea);positions=[];dx=c['width']/c['columns'];dz=c['depth']/c['rows'];h=d['heights'];columns=c['columns']+1
if not sea.is_valid: raise RuntimeError('Invalid projected coastline: repair source topology before triangulation')
for j in range(c['rows']):
 for i in range(c['columns']):
  x=-c['width']/2+i*dx;z=-c['depth']/2+j*dz;k=j*columns+i
  a=(x,z,h[k]);b=(x,z+dz,h[k+columns]);cc=(x+dx,z+dz,h[k+columns+1]);dd=(x+dx,z,h[k+1])
  for points in [[a,b,dd],[b,cc,dd]]:
   tri=Polygon([(x,z) for x,z,y in points])
   if index.covers(tri):continue
   shapes=[tri] if not index.intersects(tri) else [g for g in constrained_delaunay_triangles(tri.difference(sea)).geoms if g.geom_type=='Polygon']
   p,q,r=points;den=(q[1]-r[1])*(p[0]-r[0])+(r[0]-q[0])*(p[1]-r[1])
   for shape in shapes:
    coords=list(shape.exterior.coords)[:3]
    # Surface faces up in (x,y,z), matching PlaneGeometry's winding.
    if (coords[1][0]-coords[0][0])*(coords[2][1]-coords[0][1])-(coords[1][1]-coords[0][1])*(coords[2][0]-coords[0][0])>0:coords.reverse()
    for px,pz in coords:
     u=((q[1]-r[1])*(px-r[0])+(r[0]-q[0])*(pz-r[1]))/den;v=((r[1]-p[1])*(px-r[0])+(p[0]-r[0])*(pz-r[1]))/den;y=u*p[2]+v*q[2]+(1-u-v)*r[2];positions.extend([px,y,pz])
era=d['layoutId'].split('/')[1];indexed=not era.endswith('-v1');indices=None
if indexed:
 quantized=np.rint(np.asarray(positions,dtype='float64').reshape(-1,3)*100).astype('<i4')
 # A heightfield has exactly one elevation for each horizontal vertex. Weld on
 # XZ, so two barycentric evaluations at a quantization half-step cannot create
 # separate 1cm-high seam vertices. The source remains one fixed heightfield.
 _,first,indices=np.unique(quantized[:,[0,2]],axis=0,return_index=True,return_inverse=True)
 vertices=quantized[first];order=np.argsort(first);remap=np.empty(len(order),dtype='<u4');remap[order]=np.arange(len(order));vertices=vertices[order];indices=remap[indices]
 triangles=indices.reshape(-1,3);xz=vertices[triangles][:,:,[0,2]].astype('int64');u=xz[:,1]-xz[:,0];v=xz[:,2]-xz[:,0];area=u[:,0]*v[:,1]-u[:,1]*v[:,0]
 triangles[area>0]=triangles[area>0][:,::-1];triangles=triangles[area!=0]
 _,unique=np.unique(np.sort(triangles,axis=1),axis=0,return_index=True);triangles=triangles[np.sort(unique)];indices=triangles.reshape(-1)
 deltas=np.diff(indices.astype('int64'),prepend=0).astype('<i4')
 raw=struct.pack('<4sII',b'HKT2',len(vertices),len(indices))+vertices.astype('<i4').tobytes()+deltas.tobytes()
else:raw=struct.pack('<4sI',b'HKT1',len(positions)//3)+np.asarray(positions,dtype='<f4').tobytes()
blob=gzip.compress(raw,compresslevel=9,mtime=0);name=era+('-terrain-v2.bin.gz' if indexed else '-terrain-v1.bin.gz');dest=ROOT/'ops/assets/hongkong/resources';(dest/name).write_bytes(blob)
meta={'layoutId':d['layoutId'],'semanticHash':d['semanticHash'],'sourceId':'compiled-shared-triangles','file':name,'bytes':len(blob),'sha256':hashlib.sha256(blob).hexdigest(),'decodedBytes':len(raw),'vertices':len(vertices) if indexed else len(positions)//3,'triangles':len(indices)//3 if indexed else len(positions)//9,'airportId':d['airportId'],'config':c,'coordinateFrame':{'origin':d['origin'],'heading':d['heading'],'elevationM':d['elevationM']},'coastline':'Exact vector clipping of the same base heightfield triangles used by surfaceHeight; no terrain remains rendered in sea polygons.'}
if indexed:meta.update(format='HKT2',indices=len(indices),quantizationM=.01,coordinateEncoding='int32-centimetres',indexEncoding='delta-int32',coastSkirts={'version':1,'bottomY':-d['elevationM']-.05,'method':'Extrude accepted coastal boundary edges down to the water plane; never extrude the outer terrain coverage boundary.'})
(dest/(era+'-terrain.json')).write_text(json.dumps(meta,separators=(',',':'))+'\n');print(era,meta['triangles'],'triangles',len(blob),'compressed bytes',flush=True)

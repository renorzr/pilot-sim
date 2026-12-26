"""A319 short-body derivative of the authored A320 family template.
Two cabin plugs shortened around the unchanged wing/engine/gear centre section;
not a uniform model scale. Own UV version, contacts, eye and aircraft definition.
"""
import pathlib
source=pathlib.Path(__file__).with_name('a320.py').read_text()
hook='''
# A319: retain wing/engine geometry; shorten the cylindrical cabin plugs.
def short(z):
 if z <= -10:return z+1.85
 if z < -4:return z+1.85*(-4-z)/6
 if z <= 5:return z
 if z < 11:return z-1.88*(z-5)/6
 return z-1.88
def unshort(z):
 if z <= -8.15:return z-1.85
 if z < -4:return (z+4)/((6-1.85)/6)-4
 if z <= 5:return z
 if z < 9.12:return (z-5)/((6-1.88)/6)+5
 return z+1.88
bpy.context.view_layer.update()
original={o:o.matrix_world.copy() for o in bpy.data.objects}
world_vertices={o:[o.matrix_world@v.co for v in o.data.vertices]for o in parts if o.type=='MESH'}
# Keep wing, engine and main gear assemblies independent of cabin shortening.
fixed=set()
for o,points in world_vertices.items():
 if max(abs(p.x)for p in points)>2.15 and sum(-p.y for p in points)/len(points)<9 and not o.name.startswith(('Fuselage','Wing body')):fixed.add(o)
def mapped(p,freeze=False):
 q=p.copy()
 if not freeze:q.y=-short(-p.y)
 return q
def depth(o):
 n=0
 while o.parent:n+=1;o=o.parent
 return n
for o in sorted(original,key=depth):
 matrix=original[o].copy();matrix.translation=mapped(matrix.translation,o in fixed)
 o.matrix_world=matrix
bpy.context.view_layer.update()
for o,points in world_vertices.items():
 inv=o.matrix_world.inverted()
 for v,p in zip(o.data.vertices,points):v.co=inv@mapped(p,o in fixed)
# Omit windows swallowed by the forward/aft cabin plug and one exit pair.
removed=[]
for o in list(parts):
 if o.type!='MESH':continue
 z=-original[o].translation.y
 if o.name.startswith('Cabin window'):
  points=world_vertices[o];z=sum(-p.y for p in points)/len(points)
  if -8.9<z<-7.25 or 7.2<z<8.9:removed.append(o)
for o in removed:parts.remove(o);bpy.data.objects.remove(o,do_unlink=True)
# Clip the original loft triangles in the windscreen's front projection.
# Interpolate on each shell edge so new vertices stay on the mesh, including
# along the borders with uncut cells. Blender Z is aircraft height.
glass=cockpit_glass[1,0]
glass.name='Sichuan_right_windshield'
stations=[-p.y for p in world_vertices[glass]]
zmin,zmax=min(stations),max(stations)
sill=min(y for x,y in front)
rim={}
def aperture_distance(p,a,b):
 dx,dy=b[0]-a[0],b[1]-a[1]
 return ((p.x-a[0])*dy-(p.z-a[1])*dx)/math.hypot(dx,dy)-.035
def clip(poly,a,b):
 inside,outside=[],[]
 for p,r in zip(poly,poly[1:]+poly[:1]):
  d,e=aperture_distance(p,a,b),aperture_distance(r,a,b)
  (inside if d>=0 else outside).append(p)
  if (d>=0)!=(e>=0):
   point=p.lerp(r,d/(d-e))
   inside.append(point);outside.append(point)
 return inside,outside
for o in parts:
 if not o.name.startswith('Fuselage shaped'):continue
 points=world_vertices[o];verts=[];faces=[]
 inv=o.matrix_world.inverted()
 def emit(poly):
  if len(poly)<3:return
  faces.append(tuple(range(len(verts),len(verts)+len(poly))))
  verts.extend(inv@mapped(p) for p in poly)
 for f in o.data.polygons:
  pp=[points[i] for i in f.vertices]
  if max(-p.y for p in pp)<zmin or min(-p.y for p in pp)>zmax or max(p.x for p in pp)<0 or max(p.z for p in pp)<sill:
   emit(pp);continue
  for tri in (pp[:3],[pp[0],pp[2],pp[3]]):
   for a,b in zip(front,front[1:]+front[:1]):
    tri,outside=clip(tri,a,b)
    emit(outside)
    if not tri:break
   for p in tri:
    # Only collect points on the trimmed perimeter, not interior grid points.
    for a,b in zip(front,front[1:]+front[:1]):
     if abs(aperture_distance(p,a,b))<1e-5:
      rim[round(p.x,5),round(p.z,5)]=(p.x,p.z,short(-p.y))
 new=bpy.data.meshes.new('A319 pressure shell with contour-clipped windshield aperture');new.from_pydata(verts,[],faces);new.materials.append(M['paint']);new.update();o.data=new
 # Restore shared vertices after clipping so smooth pressure-shell normals stay continuous.
 import bmesh
 bm=bmesh.new();bm.from_mesh(new);bmesh.ops.remove_doubles(bm,verts=list(bm.verts),dist=1e-6);bm.to_mesh(new);bm.free();new.update()
 for f in new.polygons:f.use_smooth=True

# A recessed reveal and dark flight deck behind the opening keep the
# double-sided paint on the opposite cabin wall out of view after separation.
cx,cy=[sum(p[k] for p in front)/4 for k in (0,1)]
rim=sorted(rim.values(),key=lambda p:math.atan2(p[1]-cy,p[0]-cx))
n=len(rim)
lip=[(mix(x,cx,.075),mix(y,cy,.10),z+.055) for x,y,z in rim]
back=[(x,y-.08,short(zmax)+.6) for x,y,z in lip]
walls=[(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)]
mesh('Right windshield reveal',rim+lip,walls,'wing')
mesh('Right windshield recess',lip+back,walls,'graphite')
mesh('Flight deck interior',back,[tuple(range(n))],'rubber')

old_profile=profile
profile=lambda z:old_profile(unshort(z))
M['paint'].name=DEFINITION['visual']['assetVersions'][ASSET_VERSION]['paintMaterial']
'''
marker='# Stable aircraft-space UVs, independent of Blender unwrap/packing heuristics.'
assert marker in source;source=source.replace(marker,hook+'\n'+marker)
source=source.replace("'length':37.57,'span':35.8,'tailHeightAboveGround':11.76","'length':33.84,'span':35.8,'tailHeightAboveGround':11.76")
source=source.replace("'contacts':{'main':[{'x':x,'y':-2.8,'z':2.5}for x in[-2.85,-2.35,2.35,2.85]],'nose':[{'x':-.24,'y':-2.8,'z':-12.3},{'x':.24,'y':-2.8,'z':-12.3}]}","'contacts':DEFINITION['geometry']['contacts']")
exec(compile(source,str(pathlib.Path(__file__).with_name('a320.py')),'exec'),globals())

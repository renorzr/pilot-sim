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
# Remove the pressure-shell polygons behind the independent right forward pane.
for o in parts:
 if not o.name.startswith('Fuselage shaped'):continue
 points=world_vertices[o];keep=[]
 for f in o.data.polygons:
  c=sum((points[i] for i in f.vertices),Vector())/len(f.vertices);z=-c.y
  cy=profile(z)[2];q=math.atan2(c.x,c.z-cy)
  if c.x>0 and -14.95<z<-14.05 and .12<q<1.02:continue
  keep.append(tuple(f.vertices))
 old=o.data;new=bpy.data.meshes.new('A319 pressure shell with right windshield aperture');new.from_pydata([v.co.copy()for v in old.vertices],[],keep);new.materials.append(M['paint']);new.update();o.data=new
 for f in new.polygons:f.use_smooth=True

old_profile=profile
profile=lambda z:old_profile(unshort(z))
M['paint'].name=DEFINITION['visual']['assetVersions']['1']['paintMaterial']
# Expose the right forward glass as an independent observation-only damage part.
for o,points in world_vertices.items():
 if o in removed:continue
 if o.name.startswith('Flight deck windshield pane') and sum(p.x for p in points)>0 and sum(-p.y for p in points)/len(points)<-14:
  o.name='Sichuan_right_windshield'
'''
marker='# Stable aircraft-space UVs, independent of Blender unwrap/packing heuristics.'
assert marker in source;source=source.replace(marker,hook+'\n'+marker)
source=source.replace('skyline-320-uv1','skyline-319-uv1')
source=source.replace("'length':37.57,'span':35.8,'tailHeightAboveGround':11.76","'length':33.84,'span':35.8,'tailHeightAboveGround':11.76")
source=source.replace("'contacts':{'main':[{'x':x,'y':-2.8,'z':2.5}for x in[-2.85,-2.35,2.35,2.85]],'nose':[{'x':-.24,'y':-2.8,'z':-12.3},{'x':.24,'y':-2.8,'z':-12.3}]}","'contacts':DEFINITION['geometry']['contacts']")
exec(compile(source,str(pathlib.Path(__file__).with_name('a320.py')),'exec'),globals())

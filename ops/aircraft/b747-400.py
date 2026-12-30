#!/usr/bin/env python3
"""747-400 exterior in metres. Common loft, glazing clip and turbine techniques
follow the project's A380 template. See docs/B747-400.md for station sources.
"""
import bpy, math, json, pathlib, argparse, sys
from mathutils import Vector
ROOT=pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT/'ops'))
from aircraft_geometry import AircraftGeometry,V,material
parser=argparse.ArgumentParser();parser.add_argument('--output-dir',type=pathlib.Path,default=ROOT/'public/assets/aircraft');parser.add_argument('--skip-preview',action='store_true')
options=parser.parse_args(sys.argv[sys.argv.index('--')+1:]);OUT=options.output_dir;OUT.mkdir(parents=True,exist_ok=True)
D=globals().get('AIRCRAFT_DEFINITION') or json.loads((ROOT/'game/src/aircraft/definitions/b747-400.json').read_text());UV=json.loads((ROOT/D['authoring']['uvContract']).read_text())
bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False)
for m in list(bpy.data.materials):bpy.data.materials.remove(m)
M={'paint':material('Livery paint b747-400-uv1',(1,1,1),.1,.39),'wing':material('747 airframe alloy',(.57,.64,.68),.42,.35),'rubber':material('Tyre rubber',(.012,.017,.023),.02,.8),'glass':material('Blue black glazing',(.019,.064,.088),.6,.16),'metal':material('Machined alloy',(.52,.59,.64),.8,.23),'graphite':material('Fan and mechanical graphite',(.035,.048,.059),.55,.4),'red':material('Red navigation',(.85,.02,.02),.05,.24,2.5),'green':material('Green navigation',(.02,.7,.15),.05,.24,2.5),'lamp':material('White lighting',(.96,.98,1),.05,.2,3)}
g=AircraftGeometry(M);empty=g.empty;mesh=g.mesh;tube=g.tube;loft=g.loft;box=g.box
AIR=empty('B747_400');BODY=empty('Airframe',parent=AIR);g.body=BODY
ST=D['authoring']['fuselageStations'];WS=D['authoring']['wingStations']
def interpolate(st,x):
 for a,b in zip(st,st[1:]):
  if a[0]<=x<=b[0]:
   t=(x-a[0])/(b[0]-a[0]);return tuple(a[j]+(b[j]-a[j])*t for j in range(1,len(a)))
 return st[0][1:] if x<st[0][0] else st[-1][1:]
def profile(z):return interpolate(ST,z)

# Lower pressure vessel stays nearly circular while the upper cabin tapers
# into the crown. Keep the same section for glazing, windows and door seams.
rings=[]
for a,b in zip(ST,ST[1:]):
 n=max(3,math.ceil((b[0]-a[0])/.6))
 for j in range(n):
  z=a[0]+(b[0]-a[0])*j/n
  rx,ry,cy,hump=profile(z)
  rings.append((z,rx,ry,cy))
rings.append(ST[-1][:4])
pressure_shell=loft('Stretched upper deck',rings,'paint',segments=80)
for v in pressure_shell.data.vertices:
 rx,ry,cy,hump=profile(-v.co.y)
 if v.co.z>cy:v.co.z+=(v.co.z-cy)*hump/ry
def skin(z,y,side,offset=.02):
 rx,ry,cy,hump=profile(z)
 if y>cy:ry+=hump
 return(side*(rx*math.sqrt(max(0,1-((y-cy)/ry)**2))+offset),y,z)
def rounded_rect(z,y,w,h,r=.09):
 p=[]
 for zz,yy,start in[(z-w/2+r,y-h/2+r,math.pi),(z+w/2-r,y-h/2+r,-math.pi/2),(z+w/2-r,y+h/2-r,0),(z-w/2+r,y+h/2-r,math.pi/2)]:
  for j in range(4):q=start+j*math.pi/6;p.append((zz+r*math.cos(q),yy+r*math.sin(q)))
 return p
for side in [-1,1]:

 for y,doors,start,count in [(.14,[-21,-11,0,12,24],-26.86,84),(2.95,[-17.94],-22.22,23)]:
  for i in range(count):
   z=start+i*.64
   if any(abs(z-door)<.75 for door in doors):continue
   p=rounded_rect(z,y,.29,.38)
   mesh('Upper deck window' if y>2 else 'Main deck window',[skin(zz,yy,side,.024) for zz,yy in p],[tuple(range(len(p)))],'glass')
  for z in doors:
   p=rounded_rect(z,y-.24,.98,1.74,.14)
   for j in range(len(p)):tube('Entry door seam',skin(*p[j],side,.03),skin(*p[(j+1)%len(p)],side,.03),.014,'metal',segments=4)
   tube('Entry door handle',skin(z-.14,y-.37,side,.05),skin(z+.14,y-.37,side,.05),.023,'metal',segments=6)
 tube('Pitot probe',skin(-27.3,.9,side),skin(-27.3,.9,side,.28)[:2]+(-28.17,),.027,'metal',segments=8)
# Clip a thin offset copy of the actual pressure shell. In the upper nose
# quadrant u increases from the centreline around to the cabin, even where
# the old (z,y) side projection becomes singular. Coordinates in metres.
def nose_u(p):return p.x+.85*(p.z+26.25)
def clip(points,distance):
 result=[]
 for a,b in zip(points[-1:]+points[:-1],points):
  da,db=distance(a),distance(b)
  # Interpolate from the inside so adjacent triangles share the same vertex.
  if da*db<0:result.append(a.lerp(b,da/(da-db)) if da>0 else b.lerp(a,db/(db-da)))
  if db>=0:result.append(b)
 return result

def glazing(shell):

 panes={
  'Windshield':[(-1,2.66),(1.26,2.58),(1.34,2.64),(1.55,3.27),(1.46,3.34),(-1,3.41)],
  'SlidingWindow':[(1.46,2.58),(2.71,2.52),(2.83,2.58),(2.84,3.28),(1.69,3.32)],
  'AftWindow':[(2.95,2.55),(3.68,2.58),(3.75,2.66),(3.70,3.18),(3.56,3.26),(2.96,3.27)]
 }
 shell.calc_loop_triangles()
 triangles=[]
 for tri in shell.loop_triangles:
  if any(shell.vertices[i].co.y<21 or shell.vertices[i].co.x<-.0001 for i in tri.vertices):continue
  points=[]
  for index in tri.vertices:
   v=shell.vertices[index]
   x,back,up=v.co+v.normal*.008
   points.append(Vector((x,up,-back)))
  triangles.append(points)
 for name,outline in panes.items():
  vertices=[];indices={};faces=[]
  def vertex(p):
   key=tuple(p)
   if key not in indices:
    indices[key]=len(vertices);vertices.append(key)
   return indices[key]
  for points in triangles:
   if name=='Windshield':
    # Half of the 110 mm centre post, then bevel the two inner corners.
    points=clip(points,lambda p:p.x-.055)
    points=clip(points,lambda p:p.y-2.73+.42*p.x)
    points=clip(points,lambda p:3.32+.60*p.x-p.y)
   for (u,y),(u1,y1) in zip(outline[-1:]+outline[:-1],outline):
    points=clip(points,lambda p:(u1-u)*(p.y-y)-(y1-y)*(nose_u(p)-u))
    if len(points)<3:break
   if len(points)>=3:faces.append(tuple(vertex(p) for p in points))
  mesh(name+'_R',vertices,faces,'glass',smooth=True)
  mesh(name+'_L',[(-x,y,z) for x,y,z in vertices],[f[::-1] for f in faces],'glass',smooth=True)


loft('Wing body fairing',[(-12,2.3,1.3,-1.55),(-8,3.16,1.84,-1.65),(0,3.92,1.91,-1.7),(7,3.93,1.86,-1.64),(11,3.31,1.62,-1.56),(14,2.55,1.45,-1.46)],'paint',segments=48)
def wing_at(x):return interpolate(WS,abs(x))
def foil(t):return .11*(.2969*math.sqrt(max(0,t))-.126*t-.3516*t*t+.2843*t**3-.1036*t**4)/.2
def wing_surface(name,side,xs,lo,hi,parent=BODY,pivot=(0,0,0)):
 vs=[];steps=12
 for x in xs:
  lead,trail,y=wing_at(x)
  for sign in [1,-1]:
   for j in range(steps+1):t=lo+(hi-lo)*j/steps;p=(side*x,y+sign*foil(t)*(trail-lead),lead+t*(trail-lead));vs.append(tuple(p[k]-pivot[k]for k in range(3)))
 row=2*(steps+1);fs=[]
 for i in range(len(xs)-1):
  for upper in range(2):
   for j in range(steps):a=i*row+upper*(steps+1)+j;b=a+row;fs.append((a,b,b+1,a+1)if upper==0 else(a,a+1,b+1,b))
  for j in [0,steps]:a=i*row+j;b=a+row;fs.append((a,a+steps+1,b+steps+1,b))
 fs.extend([tuple(range(steps+1))+tuple(reversed(range(steps+1,row))),tuple(range((len(xs)-1)*row,(len(xs)-1)*row+steps+1))+tuple(reversed(range((len(xs)-1)*row+steps+1,len(xs)*row)))])
 return mesh(name,vs,fs,'paint',parent,True)
for side,label in[(-1,'L'),(1,'R')]:
 xs=[2.65+29.15*i/35 for i in range(36)];wing_surface('Swept main wing '+label,side,xs,.12,.72)
 p=(side*17,0,1);slat=empty('Slat_'+label,p,BODY);wing_surface('Leading edge slat '+label,side,xs,0,.115,slat,p)
 for j,(xa,xb)in enumerate([(3.42,11.65),(11.71,23.1)]):
  x=(xa+xb)/2;l,t,y=wing_at(x);p=(side*x,y,l+(t-l)*.72);node=empty('Flap_'+label+'_'+str(j),p,BODY);wing_surface('Slotted flap '+label,side,[xa+(xb-xa)*i/15 for i in range(16)],.725,1,node,p)
  for xx in [xa+2,(xa+xb)/2,xb-1]:
   ll,tt,yy=wing_at(xx);boat=loft('Flap track canoe',[(-1,.025,.025,0),(0,.18,.18,0),(2,.17,.16,0),(2.65,.02,.02,0)],'wing',segments=12);boat.location=V((side*xx,yy-.29,tt-1.5))
 xa,xb=23.15,31.8;x=(xa+xb)/2;l,t,y=wing_at(x);p=(side*x,y,l+(t-l)*.72);node=empty('Aileron_'+label,p,BODY);wing_surface('Outboard aileron '+label,side,[xa+(xb-xa)*i/13 for i in range(14)],.725,1,node,p)
 for j,(xa,xb)in enumerate([(4.2,8.1),(8.16,11.6),(11.74,15.6),(15.66,19.3),(19.36,23)]):
  x=(xa+xb)/2;l,t,y=wing_at(x);p=(side*x,y+foil(.54)*(t-l)+.02,l+(t-l)*.54);node=empty('Spoiler_'+label+'_'+str(j),p,BODY);vs=[]
  for xx,c in[(xa,.54),(xb,.54),(xb,.70),(xa,.70)]:ll,tt,yy=wing_at(xx);q=(side*xx,yy+foil(c)*(tt-ll)+.03,ll+(tt-ll)*c);vs.append(tuple(q[k]-p[k]for k in range(3)))
  mesh('Spoiler panel',vs,[(0,1,2,3)],'wing',node)

 node=empty('Winglet_'+label,parent=BODY)
 mesh('Winglet panel '+label,[(side*31.8,1.34,12.05),(side*32.22,3.15,14.8),(side*32.22,3.15,16),(side*31.8,1.34,15.91)],[(0,1,2,3)],'paint',node)
 tube('Nav_'+label,(side*31.75,1.38,12.18),(side*31.85,1.38,12.18),.106,'red' if side<0 else 'green')
 tube('Strobe_'+label,(side*31.75,1.36,15.78),(side*31.85,1.36,15.78),.085,'lamp')
 tube('Landing_'+label,(side*5,-1.6,-8.3),(side*5,-1.6,-8.54),.15,'lamp')
 mesh('Horizontal stabilizer '+label,[(side*.45,2.04,24.7),(side*11.08,3.45,36.6),(side*11.08,3.45,38.19),(side*.45,2.04,32.65)],[(0,1,2,3)],'wing')
 p=(side*5.6,2.8,35.4)
 node=empty('Elevator_'+label,p,BODY)
 vs=[(side*.45,2.04,32.67),(side*11.08,3.45,38.2),(side*11.08,3.45,39.25),(side*.45,2.04,35.43)]
 mesh('Elevator surface '+label,[tuple(v[k]-p[k]for k in range(3))for v in vs],[(0,1,2,3)],'wing',node)
fs=[(0,1,2,3),(7,6,5,4),(0,4,5,1),(1,5,6,2),(2,6,7,3),(3,7,4,0)]
fin=[(side*x,y,z) for side in [-1,1] for x,y,z in [(.39,2.85,22.35),(.11,13.76,35.34),(.075,13.76,38.18),(.21,2.85,33.1)]]
mesh('Vertical stabilizer',fin,fs,'paint')
node=empty('Rudder',(0,2.85,33.11),BODY)
# Align local yaw axis with the swept hinge via a stationary carrier.
carrier=empty('FinHinge',(0,2.85,33.11),BODY)
angle=math.atan2(5.08,10.91)
carrier.rotation_euler.x=angle
node.parent=carrier
node.location=V((0,0,0))
rudder=[(side*x,y*math.cos(angle)+z*math.sin(angle),z*math.cos(angle)-y*math.sin(angle)) for side in [-1,1] for x,y,z in [(.2,0,0),(.074,10.91,5.08),(.05,10.91,6.71),(.13,0,3.42)]]
mesh('Rudder trailing surface',rudder,fs,'paint',node)
def open_loft(name,rings,mat,parent,segments=48):
 o=loft(name,rings,mat,parent,segments);old=o.data;vs=[v.co.copy()for v in old.vertices];faces=[tuple(p.vertices)for p in old.polygons if len(p.vertices)==4];data=bpy.data.meshes.new(name+' open');data.from_pydata(vs,[],faces);data.materials.append(M[mat]);data.update();o.data=data
 for f in data.polygons:f.use_smooth=True
 return o
for i,mount in enumerate(D['authoring']['engineMounts']):
 p=(mount['x'],mount['y'],mount['z']);engine=empty('Engine_'+str(i+1),p,BODY);x,y,z=p

 # The leading edge of each pylon rises from the fan case to the spar.
 lead,trail,wy=wing_at(x)
 vs=[(x+dx,yy,zz) for dx in [-.22,.22] for yy,zz in [(y+1,z-.85),(wy,lead+.35),(wy,lead+3.12),(y+.69,z+3.35)]]
 mesh('Engine pylon',vs,fs,'wing')
 def barrel(name,stations,mat,parent=engine):
  open_loft(name,[(a,r,r,0)for a,r in stations],mat,parent)
 barrel('Nacelle outer '+str(i+1),[(-1.9,1.44),(-1.65,1.54),(-.94,1.57),(.55,1.54)],'paint')
 barrel('Polished intake lip',[(-1.9,1.44),(-2,1.36),(-1.92,1.27),(-1.64,1.25)],'metal')
 barrel('Acoustic inlet barrel',[(-1.64,1.25),(-.88,1.2)],'graphite')
 fan=empty('Fan_'+str(i+1),(0,0,-.88),engine)
 tube('Fan backing',(0,0,.08),(0,0,.15),1.22,'graphite',fan,segments=40)
 for j in range(22):
  q=j*math.tau/22
  vs=[(r*math.cos(a),r*math.sin(a),zz)for r,a,zz in[(.26,q,-.04),(1.18,q+.18,0),(1.19,q+.34,.02),(.56,q+.42,-.04),(.26,q+.26,-.08)]]
  mesh('Swept fan blade',vs,[(0,1,2,3,4)],'metal',fan)
 loft('Fan spinner',[(-.52,.03,.03,0),(-.21,.23,.23,0),(.1,.37,.37,0)],'metal',fan,segments=32)
 aft=empty('Reverse_'+str(i+1),(0,0,.55),engine)
 barrel('Reverser cowl '+str(i+1),[(0,1.54),(.72,1.49),(1.63,1.34)],'paint',aft)
 barrel('Cascade liner',[(.5,1.39),(1.35,1.37)],'graphite')
 for j in range(36):
  q=j*math.tau/36
  tube('Reverser cascade',(1.45*math.cos(q),1.45*math.sin(q),.56),(1.42*math.cos(q+.06),1.42*math.sin(q+.06),1.18),.024,'metal',engine,segments=5)
 barrel('Bypass duct',[(1.4,1.43),(2.16,1.32),(2.1,1.21),(1.8,.93)],'graphite')
 barrel('Exhaust nozzle',[(1.37,1.08),(2.1,.95),(3.25,.72),(3.42,.67)],'metal')
 loft('Exhaust plug',[(3,.55,.55,0),(3.53,.34,.34,0),(4.02,.05,.05,0)],'graphite',engine,segments=32)
GEAR=empty('Undercarriage',parent=AIR);wheel_index=0
def tyre(center,radius,width,parent):
 global wheel_index
 node=empty('Wheel_'+str(wheel_index),center,parent);wheel_index+=1;vs=[];n=28
 for ax,rr in[(-width*.5,.76),(-width*.47,.94),(-width*.28,1),(width*.28,1),(width*.47,.94),(width*.5,.76)]:
  for j in range(n):q=j*math.tau/n;vs.append((ax,radius*rr*math.cos(q),radius*rr*math.sin(q)))
 faces=[]
 for j in range(5):
  for k in range(n):a=j*n+k;b=j*n+(k+1)%n;faces.append((a,b,b+n,a+n))
 mesh('Wheel tyre',vs,faces,'rubber',node,True);tube('Alloy wheel hub',(-width*.52,0,0),(width*.52,0,0),radius*.5,'metal',node,segments=20)

 # Close both sidewalls around the rim.
 for i in [0,5]:
  mesh('Sidewall',vs[i*n:i*n+n],[tuple(range(n))],'rubber',node)
 tube('Hub cap',(-width*.57,0,0),(width*.57,0,0),radius*.24,'wing',node)
for group in D['geometry']['runwayContact']['groups']:
 name=group['node']
 x,y,z=group['pivot'].values()
 leg=empty(name,(x,y,z),GEAR)
 nose=group['kind']=='nose'
 truck=empty('NoseSteering',parent=leg) if nose else leg
 dy=group['axles'][0]['y']-y
 tube('Oleo',(0,0,0),(0,dy+.73,0),.155 if nose else .21,'wing',leg)
 tube('Chrome piston',(0,dy+.86,0),(0,dy,0),.12,'metal',truck)
 tube('Drag brace',(0,0,1.2),(0,dy+.65,0),.09,'metal',leg)
 for axle in group['axles']:
  ax,ay,az=axle.values()
  tyre((ax-x,ay-y,az-z),group['radius'],2*group['tyreProfile'][0]['halfWidth'],truck)
  tube('Axle',(0,dy,az-z),(ax-x,dy,az-z),.115,'metal',truck)
 if not nose:
  tube('Truck beam',(0,dy,-.735),(0,dy,.735),.17,'wing',leg)
  side=1 if x>0 else -1
  tube('Side brace',(-side*1,0,-.8),(0,dy+.73,0),.11,'metal',leg)
  door=empty(name.replace('Gear','Door'),(x+side*.65,-3.18 if abs(x)<3 else -2.03,z),GEAR)
  box('Gear door',(-side*.5,0,0),(1,.08,2.84),'wing',door)
 else:
  for side,label in [(-1,'L'),(1,'R')]:
   door=empty('NoseDoor_'+label,(side*.57,-2.98,z-.4),GEAR)
   box('Nose gear door',(-side*.25,0,0),(.5,.07,2.6),'wing',door)
assert wheel_index==18
for z in [-14,2,15]:
 rx,ry,cy,hump=profile(z)
 tube('Dorsal antenna',(0,cy+ry+hump-.04,z),(0,cy+ry+hump+.44,z+.24),.055,'wing',segments=8,r2=.014)
for name,y in [('Beacon_top',3.32),('Beacon_bottom',-3.65)]:tube(name,(0,y,0),(0,y+.07,0),.14,'red')
bpy.context.view_layer.update()
def unit(v,a,b):return max(0,min(1,(v-a)/(b-a)))
def atlas(region,u,v):
 x,y,w,h=UV['regions'][region];return((x+u*w)/UV['size'],1-(y+v*h)/UV['size'])
for o in g.parts:
 if o.data.materials[0]!=M['paint']:continue
 layer=o.data.uv_layers.new(name='PaintUV1');o['uvLayout']='b747-400-uv1';points=[(p.x,p.z,-p.y)for v in o.data.vertices for p in[o.matrix_world@v.co]]

 for poly in o.data.polygons:
  side='left' if sum(points[i][0] for i in poly.vertices)<0 else 'right'
  for idx in poly.loop_indices:
   x,y,z=points[o.data.loops[idx].vertex_index]
   if o.name.startswith(('Nacelle','Reverser')):
    mount=next(a for a in D['authoring']['engineMounts'] if abs(x-a['x'])<2)
    uv=atlas('engine',unit(z-mount['z'],*UV['domains']['engineZ']),.5)
   elif o.name.startswith(('Swept main','Leading edge','Slotted flap','Outboard aileron')):
    uv=atlas('wing',unit(abs(x),*UV['domains']['wingX']),unit(z,*UV['domains']['wingZ']))
   else:
    region='tail' if o.name.startswith(('Vertical','Rudder')) else 'winglet' if o.name.startswith('Winglet') else 'fuselage'
    u=unit(z,*UV['domains'][region+'Z'])
    uv=atlas(region+'-'+side,u if side=='left' else 1-u,1-unit(y,*UV['domains'][region+'Y']))
   layer.data[idx].uv=uv
revision=D['defaultAppearance']['assetVersion']
model=OUT/pathlib.Path(D['visual']['assetVersions'][str(revision)]['path']).name
AIR['uvLayout']='b747-400-uv1';AIR['assetRevision']=revision;AIR['wheelCount']=18;AIR['decks']=2
import bmesh
for o in g.parts:
 bm=bmesh.new()
 bm.from_mesh(o.data)
 bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces))
 bm.to_mesh(o.data)
 bm.free()
 o.data.update()
# Inherit the final outward normals and tessellation before mirroring.
glazing(pressure_shell.data)
bpy.ops.object.select_all(action='SELECT');bpy.ops.export_scene.gltf(filepath=str(model),export_format='GLB',export_yup=True,export_apply=True,export_animations=False,export_materials='EXPORT',export_extras=True,export_cameras=False,export_lights=False)
report={'originalAsset':True,'dimensionsM':D['authoring']['dimensionsM'],'wheelCount':wheel_index,'decks':2,'engines':4,'reversers':[1,2,3,4],'triangles':sum(sum(len(p.vertices)-2 for p in o.data.polygons)for o in g.parts),'materials':len(M),'meshObjects':len(g.parts),'contacts':D['geometry']['contacts'],'logicalCoordinateFrame':'X right, Y up, nose -Z'};model.with_name(model.stem+'-metadata.json').write_text(json.dumps(report,indent=2)+'\n');print('AIRCRAFT_REPORT',json.dumps({k:v for k,v in report.items()if k!='contacts'}))

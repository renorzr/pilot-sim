#!/usr/bin/env python3
"""Original A330-300 / A330-342. Independent pressure-shell stations, door bays,
Trent 700 three-shaft nacelles, four-wheel main bogies and swept winglets; shared primitive tools only.
Dimensions are nominal, surfaces/mechanics are authored visual approximations.
"""
import bpy,math,json,pathlib,argparse,sys,hashlib
ROOT=pathlib.Path(__file__).resolve().parents[2];sys.path.insert(0,str(ROOT/'ops'))
from aircraft_geometry import AircraftGeometry,V,material
from a330_cockpit_geometry import build_cockpit
p=argparse.ArgumentParser();p.add_argument('--output-dir',type=pathlib.Path,default=ROOT/'public/assets/aircraft');p.add_argument('--skip-preview',action='store_true');p.add_argument('--asset-version',default='2',choices=['2']);a=p.parse_args(sys.argv[sys.argv.index('--')+1:]);a.output_dir.mkdir(parents=True,exist_ok=True)
D=globals().get('AIRCRAFT_DEFINITION')or json.loads((ROOT/'game/src/aircraft/definitions/a330-342.json').read_text());UV=json.loads((ROOT/D['authoring']['uvContract']).read_text())
bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False)
M={k:material(n,c,m,r)for k,n,c,m,r in [('paint','Livery paint a330-342-uv1',(1,1,1),.15,.3),('wing','A330 alloy',(.6,.65,.68),.4,.35),('glass','A330 glazing',(.012,.04,.06),.6,.15),('rubber','Tyre',(.01,.015,.02),.01,.85),('metal','Fan alloy',(.45,.5,.52),.75,.25),('dark','Engine core',(.025,.03,.035),.35,.5)]}
for k,c in [('red',(.9,.02,.02)),('green',(.02,.8,.1)),('lamp',(.95,.97,1))]:M[k]=material(k,c,.1,.25,3)
g=AircraftGeometry(M);empty,mesh,tube,loft,box=g.empty,g.mesh,g.tube,g.loft,g.box
AIR=empty('SkylineA330342');BODY=empty('Airframe',parent=AIR);g.body=BODY
ST=D['authoring']['fuselageStations'];WS=D['authoring']['wingStations']
def interp(st,x):
 for a,b in zip(st,st[1:]):
  if a[0]<=x<=b[0]:t=(x-a[0])/(b[0]-a[0]);return tuple(a[j]+(b[j]-a[j])*t for j in range(1,len(a)))
 return st[0][1:]if x<st[0][0]else st[-1][1:]
def profile(z):return interp(ST,z)
rings=[]
for left,right in zip(ST,ST[1:]):
 n=max(3,math.ceil((right[0]-left[0])/.45))
 for i in range(n):z=left[0]+(right[0]-left[0])*i/n;rings.append((z,*profile(z)))
rings.append(ST[-1]);cockpit_report=build_cockpit(g,rings,profile,D['geometry']['cockpitEye']['z'])
def skin(z,y,side,offset=.025):
 rx,ry,cy=profile(z);return(side*(rx*math.sqrt(max(0,1-((y-cy)/ry)**2))+offset),y,z)
for side in [-1,1]:
 for i in range(83):
  z=-22.5+i*.59
  if any(abs(z-door)<.7 for door in [-23.2,-9.5,11.4,23.74]):continue
  # Rounded octagonal cabin glass, one deck.
  points=[skin(z+.18*math.cos(q),1.03+.23*math.sin(q),side)for q in [j*math.tau/12 for j in range(12)]];mesh('Cabin window',points,[tuple(range(12))],'glass')
 for z in [-23.2,-9.5,11.4,23.74]:
  points=[skin(z+zz,yy,side,.035)for zz,yy in [(-.48,-.7),(.48,-.7),(.48,1.45),(-.48,1.45)]]
  for x,y in zip(points,points[1:]+points[:1]):tube('Door seam',x,y,.016,'wing',segments=5)
 tube('Pitot probe',(side*2.2,.3,-26.5),(side*2.35,.2,-27.5),.025,'metal',segments=8)
loft('A330-300 wing body fairing',[(-8.6,2.3,1.4,-1.25),(-5,3.4,1.45,-1.35),(3,3.7,1.4,-1.3),(10,3.3,1.1,-1.15),(13,2.2,.4,-.8)],'paint',segments=40)
def wing_at(x):return interp(WS,abs(x))
def wing(name,side,xs,lo,hi,parent=BODY,pivot=(0,0,0)):
 vs=[];n=10
 for x in xs:
  l,t,y=wing_at(x)
  for sign in [1,-1]:
   for j in range(n+1):u=lo+(hi-lo)*j/n;h=.11*math.sin(math.pi*u)*(t-l);v=(side*x,y+sign*h,l+u*(t-l));vs.append(tuple(v[k]-pivot[k]for k in range(3)))
 row=2*(n+1);fs=[]
 for i in range(len(xs)-1):
  for upper in range(2):
   for j in range(n):v=i*row+upper*(n+1)+j;fs.append((v,v+row,v+row+1,v+1))
 return mesh(name,vs,fs,'paint',parent,True)
for side,label in [(-1,'L'),(1,'R')]:
 xs=[2.4+27.75*i/32 for i in range(33)];wing('A330 swept wing '+label,side,xs,.12,.72)
 pivot=(side*16,.5,3);node=empty('Slat_'+label,pivot,BODY);wing('A330 slat '+label,side,xs,0,.115,node,pivot)
 for j,(lo,hi)in enumerate([(2.5,12),(12.1,23)]):
  x=(lo+hi)/2;l,t,y=wing_at(x);pivot=(side*x,y,l+(t-l)*.72);node=empty('Flap_'+label+'_'+str(j),pivot,BODY);wing('A330 flap '+label,side,[lo+(hi-lo)*i/12 for i in range(13)],.725,1,node,pivot)
 x=26.5;l,t,y=wing_at(x);pivot=(side*x,y,l+(t-l)*.72);node=empty('Aileron_'+label,pivot,BODY);wing('A330 aileron '+label,side,[23.1+7.05*i/12 for i in range(13)],.725,1,node,pivot)
 for j,(lo,hi)in enumerate([(4,9),(10,16),(17,23)]):
  x=(lo+hi)/2;l,t,y=wing_at(x);pivot=(side*x,y+.25,l+(t-l)*.5);node=empty('Spoiler_'+label+'_'+str(j),pivot,BODY);box('Spoiler panel',(0,0,0),(hi-lo,.035,(t-l)*.18),'wing',node)
 node=empty('Winglet_'+label,parent=BODY);mesh('A330 swept winglet',[(side*30,1.8,8.9),(side*30.15,5.5,10.3),(side*30.15,5.6,11.5),(side*30,1.8,10.8)],[(0,1,2,3)],'paint',node)
 mesh('A330 horizontal stabilizer',[(side*.5,1.6,23.34),(side*9.7,2.5,30.14),(side*9.7,2.5,32.34),(side*.5,1.6,29.34)],[(0,1,2,3)],'wing')
 pivot=(side*5,2,29.34);node=empty('Elevator_'+label,pivot,BODY);mesh('A330 elevator',[tuple(v[k]-pivot[k]for k in range(3))for v in [(side*.5,1.6,28.84),(side*9.7,2.5,31.54),(side*9.7,2.5,32.64),(side*.5,1.6,31.44)]],[(0,1,2,3)],'paint',node)
 for name,c,z in [('Strobe_', 'lamp',10.5),('Landing_','lamp',-6.2)]:tube(name+label,(side*(30 if z>0 else 6),1.9 if z>0 else-.4,z),(side*(30 if z>0 else 6),1.9 if z>0 else-.4,z-.12),.09 if z>0 else .17,c,segments=10)
 tube('Nav_'+label,(side*30,1.9,9),(side*30,1.9,9.1),.09,'red'if side<0 else'green',segments=10)
fin=[(-.18,1.5,19),(-.1,12.19,27.3),(-.1,12.19,29.3),(-.18,1.5,29.5),(.18,1.5,19),(.1,12.19,27.3),(.1,12.19,29.3),(.18,1.5,29.5)];faces=[(0,1,2,3),(4,7,6,5),(0,4,5,1),(1,5,6,2),(2,6,7,3),(3,7,4,0)]
fin=[(x,y,z+2.34)for x,y,z in fin]
mesh('Vertical stabilizer',fin,faces,'paint');node=empty('Rudder',(0,1.5,31.54),BODY);mesh('Rudder trailing surface',[(-.09,0,0),(-.06,10.69,.1),(-.06,10.69,1.2),(-.09,0,2.12),(.09,0,0),(.06,10.69,.1),(.06,10.69,1.2),(.09,0,2.12)],faces,'paint',node)
def open_loft(name,rings,mat,parent):
 o=loft(name,rings,mat,parent,48);old=o.data;new=bpy.data.meshes.new(name);new.from_pydata([v.co for v in old.vertices],[],[tuple(f.vertices)for f in old.polygons if len(f.vertices)==4]);new.materials.append(M[mat]);new.update();o.data=new
 for f in new.polygons:f.use_smooth=True
 return o
# Trent 700: broad round inlet, 26 swept fan blades, long bypass sleeve,
# exposed core nozzle and a tapered three-shaft exhaust cone. No CF6 mesh reuse.
for side,label in [(-1,'L'),(1,'R')]:
 ex,ey,ez=D['authoring']['engines']['mount'];engine=empty('Engine_'+label,(side*ex,ey,ez),BODY)
 mesh('Trent 700 pylon',[(side*ex-.25,-.1,-4),(side*ex+.25,-.1,-4),(side*ex+.3,-1.65,-5),(side*ex-.3,-1.65,-5),(side*ex-.2,-.1,0),(side*ex+.2,-.1,0),(side*ex+.25,-1.65,-.2),(side*ex-.25,-1.65,-.2)],[(0,1,2,3),(4,7,6,5),(0,4,5,1),(2,6,7,3)],'wing')
 open_loft('Trent 700 nacelle',[(-3.5,1.48,1.48,0),(-3.25,1.64,1.64,0),(-2.4,1.75,1.75,0),(-.6,1.70,1.70,0),(.8,1.55,1.55,0)],'paint',engine)
 open_loft('Trent 700 rolled intake lip',[(-3.25,1.64,1.64,0),(-3.55,1.51,1.51,0),(-3.58,1.37,1.37,0),(-3.4,1.30,1.30,0),(-2.9,1.285,1.285,0)],'metal',engine)
 open_loft('Trent 700 acoustic inlet',[(-2.9,1.285,1.285,0),(-1.8,1.235,1.235,0)],'dark',engine)
 fan=empty('Fan_'+label,(0,0,-1.8),engine);tube('Trent fan backing',(0,0,.03),(0,0,.09),1.235,'dark',fan,segments=52)
 for i in range(D['authoring']['engines']['fanBlades']):
  q=i*math.tau/D['authoring']['engines']['fanBlades']
  vs=[(r*math.cos(ang),r*math.sin(ang),z)for r,ang,z in [(.24,q,0),(.7,q+.14,-.02),(1.235,q+.26,.04),(1.235,q+.39,.06),(.7,q+.29,.02),(.24,q+.22,-.03)]]
  mesh('Trent swept fan blade',vs,[(0,1,2,3,4,5)],'metal',fan)
 loft('Trent spinner',[(-.65,.01,.01,0),(-.4,.20,.20,0),(0,.34,.34,0)],'dark',fan,40)
 # White spinner spiral is original linework on the rotating fan joint.
 for i in range(22):
  q=i*.22;r=.045+i*.010
  tube('Spinner spiral',(r*math.cos(q),r*math.sin(q),-.6+i*.025),((r+.01)*math.cos(q+.22),(r+.01)*math.sin(q+.22),-.575+i*.025),.012,'lamp',fan,segments=5)
 rev=empty('Reverse_'+label,(0,0,.65),engine)
 open_loft('Trent translating reverser sleeve',[(0,1.58,1.58,0),(.75,1.47,1.47,0),(1.65,1.22,1.22,0)],'paint',rev)
 open_loft('Trent reverser cascade',[(.7,1.53,1.53,0),(1.1,1.43,1.43,0)],'dark',engine)
 for i in range(24):
  q=i*math.tau/24;tube('Trent cascade rail',(1.49*math.cos(q),1.49*math.sin(q),.72),(1.40*math.cos(q),1.40*math.sin(q),1.12),.018,'metal',engine,segments=5)
 open_loft('Trent core nozzle',[(1.4,1.0,1.0,0),(2.6,.83,.83,0),(3.2,.70,.70,0)],'metal',engine)
 loft('Trent exhaust cone',[(2.1,.68,.68,0),(3.4,.43,.43,0),(4.3,.01,.01,0)],'dark',engine,40)
GEAR=empty('Undercarriage',parent=AIR);gear=D['authoring']['gear'];mx,my,mz=gear['mainPivot'];axle_y=gear['mainAxleY'];nx,ny,nz=gear['noseAxle']
for side,label in [(-1,'L'),(1,'R')]:
 node=empty('MainGear_'+label,(side*mx,my,mz),GEAR);tube('Main strut',(0,0,0),(0,axle_y,0),.16,'metal',node,segments=12);w=empty('MainWheels_'+label,(0,axle_y,0),node)
 for zz in [-.8,.8]:
  tube('Axle',(-.6,0,zz),(.6,0,zz),.12,'metal',w,segments=12)
  for xx in [-.4,.4]:tube('Main tyre',(xx-.16,0,zz),(xx+.16,0,zz),gear['mainTyreRadius'],'rubber',w,segments=24)
 door=empty('MainDoor_'+label,(side*3,-1.5,gear['doorsZ'][1]),GEAR);box('Main door',(side*.8,0,0),(1.7,.06,3.2),'paint',door)
 door=empty('NoseDoor_'+label,(side*.5,-2.2,gear['doorsZ'][0]),GEAR);box('Nose door',(side*.23,0,0),(.45,.06,2.6),'paint',door)
node=empty('NoseGear',gear['nosePivot'],GEAR);steer=empty('NoseSteering',parent=node);tube('Nose strut',(0,0,0),(nx,ny,nz),.13,'metal',steer,segments=12);w=empty('NoseWheels',(nx,ny,nz),steer)
for xx in [-.35,.35]:tube('Nose tyre',(xx-.13,0,0),(xx+.13,0,0),gear['noseTyreRadius'],'rubber',w,segments=24)
for name,y in [('Beacon_top',3.02),('Beacon_bottom',-2.7)]:tube(name,(0,y,1),(0,y+.06,1),.12,'red',segments=12)
bpy.context.view_layer.update()
def unit(v,lo,hi):return max(0,min(1,(v-lo)/(hi-lo)))
def atlas(region,u,v):x,y,w,h=UV['regions'][region];return((x+u*w)/2048,1-(y+v*h)/2048)
for o in g.parts:
 if o.data.materials[0]!=M['paint']:continue
 layer=o.data.uv_layers.new(name='A330342PaintUV1');o['uvLayout']='a330-342-uv1';points=[(v.x,v.z,-v.y)for vertex in o.data.vertices for v in [o.matrix_world@vertex.co]]
 ancestor=o.parent
 while ancestor and not ancestor.name.startswith('Engine_'):ancestor=ancestor.parent
 for poly in o.data.polygons:
  center=[sum(points[i][k]for i in poly.vertices)/len(poly.vertices)for k in range(3)];side='left'if center[0]<0 else'right'
  for idx in poly.loop_indices:
   x,y,z=points[o.data.loops[idx].vertex_index]
   if o.name.startswith(('Vertical stabilizer','Rudder trailing')):u=unit(z,*UV['domains']['tailZ']);uv=atlas('tail-'+side,u if side=='left'else 1-u,1-unit(y,1.5,12.19))
   elif ancestor:
    q=math.atan2(x-(-9.8 if side=='left'else 9.8),y+1.8);u=unit(z+3.2,*UV['domains']['engineZ']);uv=atlas('engine-'+side,u if side=='left'else 1-u,unit(q,-math.pi,math.pi))
   elif 'winglet'in o.name:uv=atlas('wingtip-'+side,unit(z,8.5,12),1-unit(y,1.5,5.7))
   elif o.name.startswith(('A330 swept wing','A330 slat','A330 flap','A330 aileron')):uv=atlas('wing-'+side+('-top'if center[1]>=wing_at(center[0])[2]else'-bottom'),unit(abs(x),2.4,30.5),unit(z,-7.5,11))
   else:
    rx,ry,cy=profile(z);u=unit(z,*UV['domains']['fuselageZ']);uv=atlas('fuselage-'+side,u if side=='left'else 1-u,math.acos(max(-1,min(1,(y-cy)/max(.01,ry))))/math.pi)
   layer.data[idx].uv=uv
AIR['uvLayout']='a330-342-uv1';AIR['assetRevision']=int(a.asset_version);AIR['wheelCount']=10;AIR['decks']=1
asset=D['visual']['assetVersions'][a.asset_version];output=a.output_dir/pathlib.Path(asset['path']).name
M['paint'].name=asset['paintMaterial']
bpy.ops.object.select_all(action='SELECT');bpy.ops.export_scene.gltf(filepath=str(output),export_format='GLB',export_yup=True,export_apply=True,export_animations=False,export_materials='EXPORT',export_extras=True,export_cameras=False,export_lights=False)
report={'assetVersion':int(a.asset_version),'cockpit':cockpit_report,'originalAsset':True,'sha256':hashlib.sha256(output.read_bytes()).hexdigest(),'dimensionsM':D['authoring']['dimensionsM'],'wheelCount':10,'decks':1,'engines':2,'engineType':D['authoring']['engines']['type'],'root':'SkylineA330342','uvLayout':UV['version'],'triangles':sum(sum(len(f.vertices)-2 for f in o.data.polygons)for o in g.parts),'contacts':D['geometry']['contacts'],'logicalCoordinateFrame':'X right, Y up, nose -Z'};output.with_name(output.stem+'-metadata.json').write_text(json.dumps(report,indent=2)+'\n');print('AIRCRAFT_REPORT',json.dumps(report))

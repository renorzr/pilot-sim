"""A330 six-pane flight deck and a cut, stitched nose crown.

Metres, X right/Y up/nose -Z. Shared real-aircraft window topology, with a
model-local datum and each template's own pressure-shell boundary. Dimensions
are visual estimates from the cited multi-view evidence, not Airbus CAD.
Only this module needs Blender; the reference record is also consumed by QA.
"""
import math
import numpy as np
from mathutils import Vector
from mathutils.geometry import delaunay_2d_cdt
from aircraft_geometry import V

FRAME = .045
SEAL = .012
# Right-hand OUTER frame contours, local to the -203 cockpit-eye station.
# Each pane is planar; the last fixed pane has the characteristic cut upper aft corner.
def contours(datum):
    dz = datum + 23.8
    def wind(x, y): return (x, y, -25.65 + .4*x + .9*(y-.95) + dz)
    def sliding(z, y): return (1.68 + .38*(z+24.83) - .4*(y-1.10), y, z+dz)
    def fixed(z, y): return (2.26 + .26*(z+23.29) - .48*(y-1.08), y, z+dz)
    return {
        'windshield': [wind(.055,.95), wind(1.58,1.10), wind(1.48,2.10), wind(.055,2.02)],
        'sliding': [sliding(-24.83,1.10), sliding(-23.45,1.08), sliding(-23.37,2.15), sliding(-24.01,2.13)],
        'fixed': [fixed(-23.29,1.08), fixed(-22.15,1.04), fixed(-22.14,1.78), fixed(-22.52,2.10), fixed(-23.20,2.15)],
    }

def normal(poly):
    n=(Vector(poly[1])-Vector(poly[0])).cross(Vector(poly[2])-Vector(poly[0])).normalized()
    if n.dot(Vector((1,1,-1))) < 0: n=-n
    return n

def inset(poly, width):
    """True constant-distance inset in the pane's plane, with joined mitres."""
    origin=Vector(poly[0]);u=(Vector(poly[1])-origin).normalized();n=normal(poly);v=n.cross(u)
    points=[Vector(((Vector(p)-origin).dot(u),(Vector(p)-origin).dot(v))) for p in poly]
    area=sum(a.x*b.y-b.x*a.y for a,b in zip(points,points[1:]+points[:1]));sgn=1 if area>0 else -1
    result=[]
    for i,p in enumerate(points):
        a=(p-points[i-1]).normalized();b=(points[(i+1)%len(points)]-p).normalized()
        na=Vector((-a.y,a.x))*sgn;nb=Vector((-b.y,b.x))*sgn
        bis=na+nb;delta=bis*(width/bis.dot(na))
        q=p+delta;result.append(tuple(origin+u*q.x+v*q.y))
    return result

def inside(p, poly):
    hit=False
    for a,b in zip(poly,poly[1:]+poly[:1]):
        if (a.y>p.y)!=(b.y>p.y) and p.x < (b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x: hit=not hit
    return hit

def build_cockpit(g, rings, profile, datum):
    """Keep original shell outside the crown; replace crown with constrained faces.

    Every window is a constrained hole. Its frame, gasket and glazing share
    edge vertices. There is no intact pressure shell underneath the glass and
    no coplanar overlay relying on an arbitrary lateral offset.
    """
    panels=contours(datum);dz=datum+23.8
    lo=1  # Start at the first full ring, before the radome shoulder.
    hi=min(i for i,r in enumerate(rings) if r[0] >= -21.35+dz)
    shell=g.loft('A330 single deck pressure shell',rings,'paint',segments=64)
    # Same vertices, faces, UV inputs and smooth flags away from this local cut.
    old=shell.data;faces=[]
    for f in old.polygons:
        ids=list(f.vertices)
        # The wrap-around segment has min index 0; use its angular indices instead.
        angular={i%64 for i in ids}
        crown=(len(ids)==4 and lo<=min(ids)//64<hi and (angular.issubset(set(range(17))) or angular.issubset(set(range(48,64))|{0})))
        if not crown: faces.append(tuple(ids))
    import bpy
    new=bpy.data.meshes.new('A330 pressure shell with cockpit crown opening')
    new.from_pydata([v.co for v in old.vertices],[],faces);new.materials.append(g.materials['paint']);new.update();shell.data=new
    for f in new.polygons:f.use_smooth=True
    bpy.data.meshes.remove(old)

    # Fit a single radial surface in station / meridian coordinates. The
    # angular scale is a typical cockpit radius, so distances in the chart
    # are comparable in both directions. Mirror the interpolation constraints
    # as well as the mesh: the centre meridian then has zero transverse slope.
    nose=rings[0][0]
    start,end=rings[lo][0],rings[hi][0]
    scale=2.
    def axis(z):
        # Average over a short interval to round off changes of slope at
        # the pressure-shell stations without changing the original loft.
        return sum(profile(z+k*.035)[2] for k in range(-5,6))/11
    def param(p):
        x,y,z=p
        return Vector((z-nose,scale*math.atan2(x,y-axis(z))))
    def original(z,q):
        rx,ry,cy=profile(z)
        return (rx*math.sin(q),cy+ry*math.cos(q),z)
    coords=[];space=[];edges=[]
    def add(p):
        coords.append(param(p));space.append(p);return len(coords)-1
    perimeter=[add(original(start,k*math.tau/64)) for k in range(17)]
    perimeter.extend(add(original(r[0],math.pi/2)) for r in rings[lo+1:hi+1])
    perimeter.extend(add(original(end,k*math.tau/64)) for k in range(15,-1,-1))

    boundary=len(coords)

    # Sample the *straight* outer frame edges. Share each new vertex with
    # the paint strip so there are no T-junctions or chordal shortcuts across
    # the curved shell. The inset, gasket and glass stay in their v2 planes.
    holes=[];strips={}
    for name,poly in panels.items():
        ids=[];strips[name]=[]
        for a,b in zip(poly,poly[1:]+poly[:1]):
            count=math.ceil(math.dist(a,b)/.14)
            strips[name].append(len(ids))
            for k in range(count):
                ids.append(add(tuple(x+(y-x)*k/count for x,y in zip(a,b))))
        edges.extend(zip(ids,ids[1:]+ids[:1]))
        holes.append([coords[i] for i in ids])
        strips[name]=(strips[name],[space[i] for i in ids])

    # Fit a smooth cubic radial basis spline between frame samples.
    # Separate guide heights keep the sill rising from the nose and round
    # the brow into each model's own roof instead of lofting through the
    # original (higher than the sill) upper radome station.
    guides=list(space)
    # The -203 starts lower and reaches the level cabin roof earlier.
    tip=rings[0][3]
    level=profile(end)[1]==profile(end-.3)[1]
    for t,h in [(.5,.48+.65*tip),(.95,.67+.20*tip),(1.45,.81),(1.72,.89)]:
        z=nose+t
        rx,_,cy=profile(z)
        for k in range(8):
            q=k*math.pi/16
            guides.append((rx*math.sin(q),cy+(h-cy)*math.cos(q),z))
    for t,h in [(3.25,2.35),(3.85,2.63)]:
        guides.append((0,h,nose+t))
    # Carry the roof's round section forward over the flat panes. Let
    # the shoulder ease back to the existing elliptical section aft.
    roof=[(4.15,2.73),(4.75,2.86),(5.45,2.94)] if level else [(4.15,2.73),(4.75,2.82),(5.45,2.87)]
    for t,height in roof:
        z=nose+t
        for q in (0.,.2,.4,.6):
            r=height-axis(z)
            guides.append((r*math.sin(q),axis(z)+r*math.cos(q),z))
    for z in (end-.32,end+.25):
        guides.extend(original(z,k*math.tau/64) for k in range(17))
    guides.extend((-x,y,z) for x,y,z in list(guides) if x>1e-6)
    knots=np.array([tuple(param(p)) for p in guides])
    radii=np.array([math.hypot(x,y-axis(z)) for x,y,z in guides])
    def basis(uv):
        return np.linalg.norm(knots-uv,axis=1)**3
    affine=np.column_stack((np.ones(len(knots)),knots))
    kernel=np.array([basis(p) for p in knots])
    # Regularise the fit near the narrow posts. Actual boundary vertices
    # remain exact, only the tangent field and free samples use the fit.
    kernel+=np.eye(len(knots))*.012
    system=np.block([[kernel,affine],[affine.T,np.zeros((3,3))]])
    weights=np.linalg.solve(system,np.r_[radii,0.,0.,0.])
    # Filter the lighting field over a wider footprint than the position
    # fit to avoid printing individual frame samples in specular highlights.
    system[:len(knots),:len(knots)]+=np.eye(len(knots))*.45
    smooth=np.linalg.solve(system,np.r_[radii,0.,0.,0.])
    def surface(t,u,coeff=weights):
        z=nose+t
        r=basis((t,u))@coeff[:-3]+coeff[-3:]@(1,t,u)
        return (r*math.sin(u/scale),axis(z)+r*math.cos(u/scale),z)
    def tangent_normal(t,u):
        dt=Vector(surface(t+.1,u,smooth))-Vector(surface(t-.1,u,smooth))
        du=Vector(surface(t,u+.15,smooth))-Vector(surface(t,u-.15,smooth))
        return dt.cross(du).normalized()

    # Even spacing on the centreline and a setback from every constraint
    # prevent near-zero slivers in the final, UV-split triangle mesh.
    rows=math.ceil((end-start)/.105)
    for i in range(rows-1,0,-1):
        t=start-nose+(end-start)*i/rows
        perimeter.append(add(surface(t,0)))
    edges.extend(zip(perimeter,perimeter[1:]+perimeter[:1]))
    constraints=np.array([tuple(p) for p in coords])
    a,b=constraints[np.array(edges).T]
    delta=b-a
    length2=np.sum(delta**2,axis=1)
    def near_edge(p):
        distance=p-a
        fraction=np.clip(np.sum(distance*delta,axis=1)/length2,0,1)
        return np.min(np.sum((distance-fraction[:,None]*delta)**2,axis=1))<.065**2
    for i in range(1,rows):
        t=start-nose+(end-start)*i/rows
        for j in range(1,32):
            u=scale*math.pi*j/64
            if near_edge((t,u)):continue
            if not any(inside(Vector((t,u)),poly) for poly in holes):
                add(surface(t,u))
    points,_,triangles,origins,_,_=delaunay_2d_cdt(coords,edges,[],0,1e-7,True)
    positions=[];patch_normals=[]
    for i,p in enumerate(points):
        if not origins[i]:raise ValueError('Unexpected intersecting cockpit contours')
        positions.append(space[origins[i][0]])
        patch_normals.append(None if origins[i][0]<boundary else tangent_normal(*p))
    outline=[coords[i] for i in perimeter]
    visible=[]
    for f in triangles:
        centroid=sum((points[i] for i in f),Vector((0,0)))/len(f)
        if inside(centroid,outline) and not any(inside(centroid,poly) for poly in holes):visible.append(tuple(f))
    def oriented(vs,fs,side):
        out=[]
        for f in fs:
            a,b,c=[Vector(vs[i]) for i in f[:3]];n=(b-a).cross(c-a)
            if n.dot(Vector((side,1,-.5)))<0:f=tuple(reversed(f))
            out.append(f)
        return out
    crown_parts=[]
    report={'datumZ':datum,'source':'ops/assets/aircraft/a330-cockpit-reference.json','frameWidthM':FRAME,'sealWidthM':SEAL,'shellCutZ':[rings[lo][0],rings[hi][0]],'panes':{}}
    for side,label in [(1,'R'),(-1,'L')]:
        mirror=lambda ps:[(side*p[0],p[1],p[2]) for p in ps]
        vs=mirror(positions)
        part=g.mesh('Cockpit crown '+label,vs,oriented(vs,visible,side),'paint',smooth=True)
        crown_parts.append((part,side))
        for name,outer in panels.items():
            inner=inset(outer,FRAME);glass=inset(outer,FRAME+SEAL);count=len(outer)
            corners,rim=strips[name]
            fs=[]
            for i,(first,last) in enumerate(zip(corners,corners[1:]+[len(rim)])):
                for j in range(first,last):
                    fs.append((i,count+j,count+(j+1)%len(rim)))
                fs.append((i,count+last%len(rim),(i+1)%count))
            vs=mirror(inner+rim)
            g.mesh('Cockpit frame '+label+' '+name,vs,oriented(vs,fs,side),'paint')
            vs=mirror(inner+glass)
            fs=[(i,(i+1)%count,(i+1)%count+count,i+count) for i in range(count)]
            g.mesh('Cockpit seal '+label+' '+name,vs,oriented(vs,fs,side),'dark')
            vs=mirror(glass);fs=[(0,i,i+1) for i in range(1,count-1)]
            o=g.mesh('Cockpit glass '+label+' '+name,vs,oriented(vs,fs,side),'glass');o['cockpitPane']=name;o['geometryVersion']=3
            if side==1:
                n=normal(glass);area=sum((Vector(glass[i])-Vector(glass[0])).cross(Vector(glass[i+1])-Vector(glass[0])).length/2 for i in range(1,count-1))
                report['panes'][name]={'outer':outer,'glass':glass,'normal':list(n),'areaM2':area,'rakeFromVerticalDeg':math.degrees(math.asin(abs(n.y)))}
    # Weld patch and shell vertices before UV projection. Keep the original
    # shell's face order/triangulation and inward winding (the established
    # runtime material is double-sided), reversing only the new patch faces.
    # This shares smooth normals at the seam without retessellating the body.
    coords3=[tuple(v.co) for v in shell.data.vertices]
    faces3=[tuple(f.vertices) for f in shell.data.polygons]
    index={tuple(round(c,6) for c in p):i for i,p in enumerate(coords3)}
    # Carry normals through the actual weld map. Looking them up by rounded
    # position loses individual samples when Blender casts to float32.
    custom_normals={}
    for part,side in crown_parts:
        mapping=[]
        for v in part.data.vertices:
            p=tuple(v.co);k=tuple(round(c,6) for c in p)
            if k not in index:index[k]=len(coords3);coords3.append(p)
            mapping.append(index[k])
        for i,n in zip(mapping,patch_normals):
            if n is not None:
                custom_normals[i]=V((-side*n.x,-n.y,-n.z))
        for f in part.data.polygons:
            ids=[mapping[i] for i in f.vertices]
            faces3.append(tuple([ids[0]]+list(reversed(ids[1:]))))
        g.parts.remove(part);bpy.data.objects.remove(part,do_unlink=True)
    old=shell.data;joined=bpy.data.meshes.new('Stitched A330 cockpit pressure shell')
    joined.from_pydata(coords3,[],faces3);joined.materials.append(g.materials['paint']);joined.update();shell.data=joined;bpy.data.meshes.remove(old)
    for f in joined.polygons:f.use_smooth=True
    joined.use_auto_smooth=True;joined.auto_smooth_angle=math.pi
    joined.normals_split_custom_set_from_vertices([custom_normals.get(v.index,tuple(v.normal)) for v in joined.vertices])
    return report

"""A330 six-pane flight deck and a cut, stitched nose crown.

Metres, X right/Y up/nose -Z. Shared real-aircraft window topology, with a
model-local datum and each template's own pressure-shell boundary. Dimensions
are visual estimates from the cited multi-view evidence, not Airbus CAD.
Only this module needs Blender; the reference record is also consumed by QA.
"""
import math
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
    lo=max(i for i,r in enumerate(rings) if r[0] <= -26.35+dz)
    hi=min(i for i,r in enumerate(rings) if r[0] >= -21.65+dz)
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

    def param(p):
        rx,ry,cy=profile(p[2]);return Vector((p[2],math.atan2(p[0]/rx,(p[1]-cy)/ry)))
    def original(z,q):
        rx,ry,cy=profile(z);return (rx*math.sin(q),cy+ry*math.cos(q),z)
    def centre(z):
        # The central post follows the windshield plane, with smooth ramps to
        # the existing nose ahead of it and original roof behind it.
        bottom=-25.65+dz;top=-25.65+.9*(2.02-.95)+dz
        yl=original(rings[lo][0],0)[1];end=-23.65+dz;yr=original(end,0)[1]
        if z<bottom:t=(z-rings[lo][0])/(bottom-rings[lo][0]);y=yl+(.95-yl)*t
        elif z<=top:y=.95+(z-bottom)/.9
        elif z<end:t=(z-top)/(end-top);t=t*t*(3-2*t);y=2.02+(yr-2.02)*t
        else:y=original(z,0)[1]
        return (0,y,z)
    coords=[];space=[];edges=[]
    def add(p):
        coords.append(param(p));space.append(p);return len(coords)-1
    # Clockwise perimeter in (z,q). Include original vertices on all three
    # interfaces with the unmodified shell; centreline is mirrored exactly.
    perimeter=[]
    for k in range(17):perimeter.append(add(original(rings[lo][0],k*math.tau/64)))
    for i in range(lo+1,hi+1):perimeter.append(add(original(rings[i][0],math.pi/2)))
    for k in range(15,-1,-1):perimeter.append(add(original(rings[hi][0],k*math.tau/64)))
    zs=sorted(set([r[0] for r in rings[lo+1:hi]]+[-25.65+dz,-25.65+.9*(2.02-.95)+dz,-23.65+dz]),reverse=True)
    for z in zs:perimeter.append(add(centre(z)))
    edges.extend(zip(perimeter,perimeter[1:]+perimeter[:1]))
    holes=[]
    for poly in panels.values():
        ids=[add(p) for p in poly];edges.extend(zip(ids,ids[1:]+ids[:1]));holes.append([coords[i] for i in ids])
    # Interior roof support keeps the crown rounded behind the planar panes.
    for z in [-23.5+dz,-22.5+dz]:
        for q in [.2,.4]:add(original(z,q))
    points,_,triangles,origins,_,_=delaunay_2d_cdt(coords,list(edges),[],0,1e-7,True)
    # Refine the skin's UV sampling without subdividing the constrained pane
    # edges. Long sparse triangles otherwise bend the historical nose cheatline
    # because its cylindrical atlas is nonlinear on this faceted crown.
    initial_positions=[space[o[0]] for o in origins]
    initial_triangles=[f for f in triangles if not any(inside(sum((points[i] for i in f),Vector((0,0)))/len(f),poly) for poly in holes)]
    # Preserve a smooth normal field from the coarse structural crown. UV-only
    # refinement must not introduce specular ripples from skinny new triangles.
    coarse_normals=[Vector((0,0,0)) for _ in points]
    for f in initial_triangles:
        a,b,c=[Vector(initial_positions[i]) for i in f]
        n=(b-a).cross(c-a)
        if n.dot(Vector((1,1,-.5)))<0:n=-n
        for i in f:coarse_normals[i]+=n
    for i,n in enumerate(coarse_normals):
        if abs(points[i].y)<1e-6:n.x=0
        n.normalize()
    input_normals=[None]*len(coords)
    for i,orig in enumerate(origins):input_normals[orig[0]]=coarse_normals[i]
    def cross(a,b):return a.x*b.y-a.y*b.x
    z=rings[lo][0]+.14
    while z<rings[hi][0]-.01:
        q=.055
        while q<math.pi/2-.01:
            p=Vector((z,q))
            if not any(inside(p,poly) for poly in holes):
                for f in initial_triangles:
                    a,b,c=[points[i] for i in f];den=cross(b-a,c-a)
                    u=cross(p-a,c-a)/den;v=cross(b-a,p-a)/den
                    if min(u,v,1-u-v)>1e-5:
                        value=Vector(initial_positions[f[0]])*(1-u-v)+Vector(initial_positions[f[1]])*u+Vector(initial_positions[f[2]])*v
                        coords.append(p);space.append(tuple(value))
                        n=coarse_normals[f[0]]*(1-u-v)+coarse_normals[f[1]]*u+coarse_normals[f[2]]*v
                        input_normals.append(n.normalized());break
            q+=.055
        z+=.14
    points,_,triangles,origins,_,_=delaunay_2d_cdt(coords,list(edges),[],0,1e-7,True)
    positions=[];patch_normals=[]
    for i,p in enumerate(points):
        if not origins[i]:raise ValueError('Unexpected intersecting cockpit contours')
        positions.append(space[origins[i][0]]);patch_normals.append(input_normals[origins[i][0]])
    visible=[]
    for f in triangles:
        centroid=sum((points[i] for i in f),Vector((0,0)))/len(f)
        if not any(inside(centroid,poly) for poly in holes):visible.append(tuple(f))
    def oriented(vs,fs,side):
        out=[]
        for f in fs:
            a,b,c=[Vector(vs[i]) for i in f[:3]];n=(b-a).cross(c-a)
            if n.dot(Vector((side,1,-.5)))<0:f=tuple(reversed(f))
            out.append(f)
        return out
    crown_parts=[];custom_normals={}
    report={'datumZ':datum,'source':'ops/assets/aircraft/a330-cockpit-reference.json','frameWidthM':FRAME,'sealWidthM':SEAL,'shellCutZ':[rings[lo][0],rings[hi][0]],'panes':{}}
    for side,label in [(1,'R'),(-1,'L')]:
        mirror=lambda ps:[(side*p[0],p[1],p[2]) for p in ps]
        vs=mirror(positions)
        for p,n,q in zip(vs,patch_normals,points):
            if abs(q.x-rings[lo][0])<1e-5 or abs(q.x-rings[hi][0])<1e-5 or abs(q.y-math.pi/2)<1e-5:continue
            # Below the glazing, retain the original rounded pressure-shell
            # normal field. Sparse structural facets should not print vertical
            # specular streaks through a historical nose colour band.
            z,angle=q.x,q.y;rx,ry,cy=profile(z)
            before=profile(z-.015);after=profile(z+.015)
            dx,dy,dc=[(after[i]-before[i])/.03 for i in range(3)]
            original_n=Vector((math.sin(angle)/rx,math.cos(angle)/ry,-dx/rx*math.sin(angle)**2-dy/ry*math.cos(angle)**2-dc/ry*math.cos(angle))).normalized()
            w=max(0,min(1,(1.30-angle)/.35));w=w*w*(3-2*w)
            fade=max(0,min(1,min(z-rings[lo][0],rings[hi][0]-z)/.4));w*=fade*fade*(3-2*fade)
            n=(n*w+original_n*(1-w)).normalized()
            custom_normals[tuple(round(c,6) for c in V(p))]=V((-side*n.x,-n.y,-n.z))
        crown_parts.append(g.mesh('Cockpit crown '+label,vs,oriented(vs,visible,side),'paint',smooth=True))
        for name,outer in panels.items():
            inner=inset(outer,FRAME);glass=inset(outer,FRAME+SEAL);count=len(outer)
            for kind,a,b,mat in [('frame',outer,inner,'paint'),('seal',inner,glass,'dark')]:
                vs=mirror(a+b);fs=[(i,(i+1)%count,(i+1)%count+count,i+count) for i in range(count)]
                g.mesh('Cockpit '+kind+' '+label+' '+name,vs,oriented(vs,fs,side),mat)
            vs=mirror(glass);fs=[(0,i,i+1) for i in range(1,count-1)]
            o=g.mesh('Cockpit glass '+label+' '+name,vs,oriented(vs,fs,side),'glass');o['cockpitPane']=name;o['geometryVersion']=2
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
    for part in crown_parts:
        mapping=[]
        for v in part.data.vertices:
            p=tuple(v.co);k=tuple(round(c,6) for c in p)
            if k not in index:index[k]=len(coords3);coords3.append(p)
            mapping.append(index[k])
        for f in part.data.polygons:
            ids=[mapping[i] for i in f.vertices]
            faces3.append(tuple([ids[0]]+list(reversed(ids[1:]))))
        g.parts.remove(part);bpy.data.objects.remove(part,do_unlink=True)
    old=shell.data;joined=bpy.data.meshes.new('Stitched A330 cockpit pressure shell')
    joined.from_pydata(coords3,[],faces3);joined.materials.append(g.materials['paint']);joined.update();shell.data=joined;bpy.data.meshes.remove(old)
    for f in joined.polygons:f.use_smooth=True
    joined.use_auto_smooth=True;joined.auto_smooth_angle=math.pi
    joined.normals_split_custom_set_from_vertices([custom_normals.get(tuple(round(c,6) for c in v.co),tuple(v.normal)) for v in joined.vertices])
    return report

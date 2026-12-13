#!/usr/bin/env python3
"""Offline authoring topology gate. Requires the pinned build's terrain-grid QA
input and numerical numpy/shapely environment, not required in browser builds."""
from qa_sources import batch_path
import gzip,json,math,pathlib
import numpy as np
from shapely.geometry import LineString
from shapely import STRtree,points
ROOT=pathlib.Path(__file__).resolve().parents[1];results=[]
for era,id in [('modern-v2','hongkong'),('2010-v2','hongkong-2010-v1')]:
    m=json.loads((ROOT/f'ops/assets/hongkong/resources/{era}-terrain.json').read_text());raw=gzip.decompress((ROOT/'ops/assets/hongkong/resources'/m['file']).read_bytes());p=np.frombuffer(raw,dtype='<i4',offset=12,count=m['vertices']*3).reshape(-1,3)/100;idx=np.cumsum(np.frombuffer(raw,dtype='<i4',offset=12+m['vertices']*12)).reshape(-1,3)
    tri=p[idx];normals=np.cross(tri[:,1]-tri[:,0],tri[:,2]-tri[:,0]);deg=int(np.count_nonzero(np.linalg.norm(normals,axis=1)<.00001));down=int(np.count_nonzero(normals[:,1]<0));dupes=len(idx)-len(np.unique(np.sort(idx,axis=1),axis=0));edges=np.sort(np.concatenate([idx[:,[0,1]],idx[:,[1,2]],idx[:,[2,0]]]),axis=1);u,c=np.unique(edges,axis=0,return_counts=True);nonmanifold=int(np.count_nonzero(c>2));mid=p[u[c==1]].mean(axis=1)
    d=json.loads((batch_path('hongkong') / f'terrain-grid-{id}.json').read_text());M=6378137*math.pi/180;scale=M*math.cos(d['origin']['latitude']*math.pi/180);co=math.cos(d['heading']*math.pi/180);si=math.sin(d['heading']*math.pi/180)
    def project(p):
        a=(p[0]-d['origin']['longitude'])*scale;b=(p[1]-d['origin']['latitude'])*M;return(a*co-b*si,-(a*si+b*co))
    segments=[]
    for f in d['sea']:
        for ring in [f['geometry']]+f.get('holes',[]):
            ps=[project(p) for p in ring];segments.extend(LineString([a,b]) for a,b in zip(ps,ps[1:]))
    tree=STRtree(segments);ix,dist=tree.query_nearest(points(mid[:,0],mid[:,2]),return_distance=True,all_matches=False);dists=np.zeros(len(mid));dists[ix[0]]=dist
    internal_indices=np.flatnonzero((dists>.1)&(np.max(np.abs(mid[:,[0,2]]),axis=1)<29999.99));unmatched=[]
    # Snapping a sub-centimetre coastal sliver may collapse one edge onto two
    # collinear edges. Check geometric closure as well as index incidence; do
    # not mistake a T junction within the advertised quantization for a hole.
    lines=[LineString(p[e][:,[0,2]]) for e in u[c==1]];line_tree=STRtree(lines);tolerance=m['quantizationM']*2
    for i in internal_indices:
        line=lines[i];near=[lines[j].buffer(tolerance,cap_style='square') for j in line_tree.query(line.buffer(tolerance)) if j!=i]
        remainder=line.difference(__import__('shapely').union_all(near))
        if remainder.length>tolerance:unmatched.append(int(i))
    internal=len(unmatched)
    result={'layout':era,'meshSha256':m['sha256'],'triangles':len(idx),'degenerateFaces':deg,'downwardFaces':down,'duplicateFaces':dupes,'nonmanifoldEdges':nonmanifold,'internalOpenEdges':internal,'quantizedCollinearEdgeJunctions':len(internal_indices)-internal,'boundaryEdges':len(mid),'boundaryToleranceM':.1,'geometricSeamToleranceM':tolerance};results.append(result);print(json.dumps(result),flush=True)
    assert not(deg or down or dupes or nonmanifold or internal),result
(batch_path('hongkong') / 'topology-v2.json').write_text(json.dumps(results,indent=2)+'\n')

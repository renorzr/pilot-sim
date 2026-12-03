"""Bounded marine derivative from pinned oriented Shanghai OSM coastlines.
The mainland shoreline's upstream source clipping endpoints close WEST along the
selection bounds, never straight through the municipality. Island rings remain
land holes. This avoids misclassifying the mainland when the PBF omits Jiangsu.
"""
def sea_polygons(osm):
 from shapely.geometry import LineString,Polygon,box
 from shapely.ops import linemerge,unary_union
 coast=[f for f in osm['features']if f['tags'].get('natural')=='coastline'];merged=linemerge(unary_union([LineString(f['geometry'])for f in coast]));lines=list(merged.geoms)if hasattr(merged,'geoms')else[merged];lines.sort(key=lambda l:-l.length);south,west,north,east=osm['bounds'];main=lines[0];ps=list(main.coords)
 # This pinned source has its mainland clipping endpoints on the west side.
 assert ps[0][0]<121.4 and ps[-1][0]<121.4
 land=[Polygon(ps+[(west,ps[-1][1]),(west,south),(ps[0][0],south)]).buffer(0)]
 for line in lines[1:]:
  qs=list(line.coords)
  if len(qs)<4:continue
  poly=Polygon(qs).buffer(0)
  if not poly.is_empty:land.append(poly)
 sea=box(west,south,east,north).difference(unary_union(land));polys=[sea]if sea.geom_type=='Polygon'else list(sea.geoms)
 for i,p in enumerate(polys):osm['features'].append({'id':'derived/sea/'+str(i),'tags':{'natural':'water','water':'sea','name':'Yangtze estuary / East China Sea'},'geometry':[[round(x,7),round(y,7)]for x,y in p.exterior.coords],'holes':[[[round(x,7),round(y,7)]for x,y in r.coords]for r in p.interiors],'derivation':'OSM mainland shoreline, western display-bound closure and source island rings; not a surveyed coast beyond Shanghai PBF coverage.'})
 osm['seaDerivation']={'method':'Pinned Shanghai mainland shoreline with west-side source-bound closure and island holes','license':'ODbL-1.0','sourceCoastlineCount':len(coast),'polygonCount':len(polys)}

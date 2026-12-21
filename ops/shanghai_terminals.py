"""Assemble terminal relations independently of the cached node/way extract."""
import osmium
from shapely.geometry import Polygon


def terminal_relations(pbf):
    features = []
    areas = osmium.FileProcessor(str(pbf)).with_areas(osmium.filter.TagFilter(('aeroway', 'terminal'))).with_filter(
        osmium.filter.EntityFilter(osmium.osm.AREA),
    ).with_filter(osmium.filter.TagFilter(('aeroway', 'terminal')))
    for area in areas:
        if area.from_way():
            continue
        def coords(ring):
            return [[n.lon, n.lat] for n in ring]
        for i, ring in enumerate(area.outer_rings()):
            outer = coords(ring)
            holes = [coords(inner) for inner in area.inner_rings(ring)]
            polygon = Polygon(outer, holes)
            if not polygon.is_valid or not polygon.area:
                raise ValueError(f'Invalid terminal relation {area.orig_id()}')
            features.append({
                'id': f'relation/{area.orig_id()}' + (f'/{i}' if i else ''),
                'version': area.version, 'tags': dict(area.tags),
                'geometry': outer, 'holes': holes,
            })
    if not any(f['id'] == 'relation/21913345' for f in features):
        raise ValueError('Missing SHA T2 multipolygon')
    return features


def hongqiao_bridges(features):
    """Retracted bridge axes. T2 gate nodes lie on the apron, T1's on the wall."""
    from shapely.geometry import Point
    from shapely.ops import nearest_points

    def metres(p):
        return ((p[0] - 121.33) * 95200, (p[1] - 31.2) * 111320)

    def geo(p):
        return [round(121.33 + p.x / 95200, 7), round(31.2 + p.y / 111320, 7)]

    def nodes(tag):
        return [(f, Point(metres(f['geometry'][0]))) for f in features
                if f['tags'].get('aeroway') == tag and len(f['geometry']) == 1]

    stands = nodes('parking_position')
    for building in features:
        if building['id'] not in ('relation/21913345', 'way/93184730'):
            continue
        wall = Polygon(list(map(metres, building['geometry']))).exterior
        for gate, point in nodes('gate'):
            door = nearest_points(wall, point)[0]
            distance = point.distance(door)
            if distance > 40:
                continue
            # Two gates can share a concourse corner. Set each door back
            # along its nearer wall so the rotundas never occupy one face.
            if door.coords[0] in wall.coords and distance > 1:
                at = wall.project(door)
                door = min((wall.interpolate((at + d) % wall.length) for d in (-6, 6)),
                           key=point.distance)
                distance = point.distance(door)
            refs = [building['id'], gate['id']]
            if distance < 1:
                stand, point = min(stands, key=lambda pair: pair[1].distance(door))
                refs.append(stand['id'])
                distance = point.distance(door)
            # Keep the free end well short of the parked nose.
            scale = min(1, 20 / distance) if len(refs) == 2 else min(.52, 18 / distance)
            end = Point(door.x + scale * (point.x - door.x),
                        door.y + scale * (point.y - door.y))
            yield {'id': 'derived/bridge/' + gate['id'], 'sources': refs,
                   'tags': {'aeroway': 'jet_bridge', 'ref': gate['tags']['ref']},
                   'geometry': [geo(door), geo(end)]}

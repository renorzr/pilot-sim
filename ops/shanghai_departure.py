"""Pinned Pudong D6 entry, shared by the offline source-pack builder."""
import math


def pudong_entry(pack, departure):
    runway = next(r for r in pack['runways'] if r['ends'][0]['id'] == '17R')
    a, b = runway['ends']
    rad = math.pi / 180
    lx, lz = 6378137 * rad * math.cos(a['latitude'] * rad), 6378137 * rad
    east = (b['longitude'] - a['longitude']) * lx
    north = (b['latitude'] - a['latitude']) * lz
    heading = math.atan2(east, north)

    def project(q):
        e, n = (q[0] - a['longitude']) * lx, (q[1] - a['latitude']) * lz
        return (e * math.cos(heading) - n * math.sin(heading),
                -e * math.sin(heading) - n * math.cos(heading))

    def point(q, source, kind='source-network-point'):
        return dict(x=round(q[0], 3), z=round(q[1], 3), sourceId=source,
                    name='D6' if kind == 'source-network-point' else '17R', kind=kind)

    features = {f['id']: f for f in pack['osm']['features']}
    hold = departure['hold']
    # The hold lies on the last segment of 469923825. Continue through the
    # connected source D6 curve instead of inventing a perpendicular entry.
    entry = [{**departure['taxiPoints'][-1]}]
    entry.append(point(project(features['way/469923825']['geometry'][-1]), 'way/469923825'))
    entry.extend(point(project(q), 'way/89371225') for q in features['way/89371225']['geometry'][1:])
    dx, dz = entry[1]['x'] - hold['x'], entry[1]['z'] - hold['z']
    hold['yaw'] = math.atan2(dx, -dz)
    hold['note'] = 'Game CG stop on source D6; heading follows the cleared source entry tangent.'
    # The source curve ends 11 m off the operational runway axis. Bridge that
    # mismatch smoothly entirely inside the runway, then stop 50 m further on.
    p = entry[-1]
    dx, dz = p['x'] - entry[-2]['x'], p['z'] - entry[-2]['z']
    length = math.hypot(dx, dz)
    controls = [(p['x'], p['z']), (p['x'] + dx / length * 35, p['z'] + dz / length * 35),
                (0, p['z'] - 65), (0, p['z'] - 100)]
    source = 'OurAirports:17R/35L'
    for i in range(1, 9):
        t = i / 8
        weights = [(1-t)**3, 3*(1-t)**2*t, 3*(1-t)*t*t, t**3]
        entry.append(point(tuple(sum(w*c[j] for w, c in zip(weights, controls)) for j in [0, 1]), source, 'game-lineup-alignment'))
    entry.append(point((0, p['z'] - 150), source, 'runway-centerline'))
    departure['entryPoints'] = entry
    departure['entryDistanceM'] = round(sum(math.hypot(q['x']-p['x'], q['z']-p['z']) for p, q in zip(entry, entry[1:])), 3)
    departure['lineup'] = dict(x=0, z=entry[-1]['z'], yaw=0, sourceId=source,
                              remainingRunwayM=round(math.hypot(east, north) + entry[-1]['z'], 3))
    departure['sourceFeatureIds'] = list(dict.fromkeys(departure['sourceFeatureIds'] + ['way/89371225']))
    departure['notes'][1] = 'Entry follows source D6 ways 469923825 and 89371225; an estimated smooth 100m alignment inside the runway bridges the source/operational-axis offset, followed by 50m on the runway centreline.'
    return departure

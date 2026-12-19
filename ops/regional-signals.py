"""Build a small signal overlay without republishing immutable OSM road tiles."""
import argparse
import gzip
import hashlib
import json
from pathlib import Path

import osmium

ROOT = Path(__file__).resolve().parents[1]


def verified(path, digest, size=None):
    if size is not None and path.stat().st_size != size:
        raise ValueError(f'Incorrect size: {path}')
    with path.open('rb') as f:
        if hashlib.file_digest(f, 'sha256').hexdigest() != digest:
            raise ValueError(f'Incorrect hash: {path}')


class Signals(osmium.SimpleHandler):
    def __init__(self):
        super().__init__()
        self.nodes = {}
        self.ways = {}

    def node(self, n):
        if n.tags.get('highway') != 'traffic_signals':
            return
        direction = n.tags.get('traffic_signals:direction', n.tags.get('direction', 'both'))
        if direction in ('both', 'forward', 'backward'):
            self.nodes[n.id] = (n.location.lon, n.location.lat, direction)

    def way(self, w):
        hits = {n.ref: self.nodes[n.ref] for n in w.nodes if n.ref in self.nodes}
        if hits:
            self.ways[f'way/{w.id}'] = hits


def build(city, pbf):
    assets = ROOT / 'public'
    name = f'assets/cities/{city}/traffic-region-v1.json'
    lock = json.loads((ROOT / 'ops/assets/store-lock.json').read_text())
    file = next(f for pack in lock['packs'] for f in pack['files'] if pack['prefix'] + f['path'] == name)
    verified(assets / name, file['sha256'], file['bytes'])
    manifest = json.loads((assets / name).read_text())
    verified(pbf, manifest['provenance']['sha256'])
    signals = Signals()
    signals.apply_file(str(pbf), filters=[osmium.filter.KeyFilter('highway')])
    routes = {}
    for tile in manifest['tiles']:
        path = assets / tile['path']
        verified(path, tile['sha256'], tile['bytes'])
        raw = gzip.decompress(path.read_bytes())
        if len(raw) != tile['decodedBytes'] or hashlib.sha256(raw).hexdigest() != tile['decodedSha256']:
            raise ValueError(f'Incorrect decoded tile: {path}')
        data = json.loads(raw)
        if data['id'] != tile['id'] or len(data['routes']) != tile['routes']:
            raise ValueError(f'Incorrect tile metadata: {path}')
        for r in data['routes']:
            key = r['id']
            if key not in signals.ways or r['bridge'] or r['layer'] or r['tunnel']:
                continue
            stops = []
            for node, (lon, lat, direction) in signals.ways[key].items():
                for i, point in enumerate(r['points']):
                    if point != [lon, lat, 0]:
                        continue
                    if i and direction != 'backward' and r['oneway'] != -1:
                        stops.append([i, node, 1])
                    if i+1 < len(r['points']) and direction != 'forward' and r['oneway'] != 1:
                        stops.append([i, node, -1])
            if stops and routes.setdefault(key, stops) != stops:
                raise ValueError(f'Inconsistent signal indices: {key}')
    result = {'identity': manifest['identity'], 'source': manifest['provenance']['sha256'],
              'license': '© OpenStreetMap contributors, ODbL-1.0', 'routes': routes}
    out = ROOT / f'game/src/airports/data/{city}-signals.json'
    out.write_text(json.dumps(result, separators=(',', ':')).replace('"way/', '\n"way/') + '\n')
    print(city, len(manifest['tiles']), len(routes), sum(map(len, routes.values())))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('city')
    parser.add_argument('pbf', type=Path)
    args = parser.parse_args()
    build(args.city, args.pbf)

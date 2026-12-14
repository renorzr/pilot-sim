"""Rebuild the v3 scenery supplement from the pinned HK PBF (pyosmium)."""
import hashlib
import json
from pathlib import Path
import sys

import osmium

root = Path(__file__).resolve().parent / 'assets/hongkong'
lock = json.loads((root / 'source-lock.json').read_text())
source = next(s for s in lock['sources'] if s['id'] == 'osm-modern')
pbf = Path(sys.argv[1])
with pbf.open('rb') as stream:
    if hashlib.file_digest(stream, 'sha256').hexdigest() != source['sha256']:
        raise ValueError('Hong Kong PBF mismatch')

roads = []
class Link(osmium.SimpleHandler):
    def way(self, way):
        interchange = way.id in (485688292,485688297,588733979,588733980,588827905,
                                 588837217,588837221,588837238,598007189,598007190)
        if not interchange and way.tags.get('highway') != 'motorway':
            return
        name = way.tags.get('name:en', '')
        if not interchange and not name.endswith('Hong Kong Link Road') and way.id not in (1080261823,1080261825):
            return
        roads.append(dict(id='way/'+str(way.id), interchange=interchange, bridge=way.tags.get('bridge'),
                          tunnel=way.tags.get('tunnel'), geometry=[[p.lon,p.lat] for p in way.nodes]))

Link().apply_file(str(pbf), locations=True)
data = dict(sourceId='osm-modern', sha256=source['sha256'], coordinates='WGS84 lon,lat',
            attribution='© OpenStreetMap contributors, ODbL 1.0', roads=roads,
            islandA=[113+50/60+31/3600,22+16/60+57/3600],
            # WGS84 bounds of grading controls, then estimated metres AMSL.
            removeBridgePixels=[187,191,194],
            # Smooth the 30 m stair steps within the Landsat island envelope.
            islandRing=[[113.8407,22.2825],[113.8411,22.2830],[113.8418,22.28324],
                        [113.8433,22.2832],[113.8444,22.28302],[113.8465,22.28253],
                        [113.8471,22.2822],[113.84734,22.28168],[113.84715,22.28124],
                        [113.84665,22.28097],[113.84585,22.28086],[113.8433,22.28145],
                        [113.8414,22.28194],[113.8409,22.28213],[113.8407,22.2825]],
            grades=[[113.9307,22.29095,113.934,22.2941,18],
                    [113.839,22.280,113.848,22.285,5],
                    [113.9465,22.310,113.962,22.325,6],
                    [113.937,22.2996,113.9465,22.314,6]],
            # Piecewise deck profile in degrees longitude and estimated m AMSL.
            profile=[[113.843,5],[113.846,10],[113.854,17],[113.875,17],
                     [113.886,28],[113.892,28],[113.902,18],[113.925,16],[113.9326,19]],
            canopies=[555092071,555092088,637116493,637116494,1390699642])
(root/'layouts/modern-v3.patch.json').write_text(json.dumps(data,ensure_ascii=False,separators=(',',':'))+'\n')

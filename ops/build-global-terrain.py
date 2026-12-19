"""Build the offline global terrain (numpy, h5py, Pillow, pyshp)."""
import base64
import hashlib
import json
import urllib.request
from pathlib import Path

import h5py
import numpy as np
import shapefile
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / 'qa/global'
CACHE.mkdir(parents=True, exist_ok=True)
LOCK = ROOT / 'ops/assets/global-terrain-sources-v1.json'
OUT = ROOT / 'public/assets/terrain/v1'
OUT.mkdir(parents=True, exist_ok=True)
DATA = ROOT / 'game/src/terrain/data/global-v1.json'
urls = ['https://oceania.generic-mapping-tools.org/server/earth/earth_relief/earth_relief_06m_g.grd',
        *['https://naturalearth.s3.amazonaws.com/10m_physical/ne_10m_' + x + '.zip'
          for x in ('land', 'lakes')]]
sources = {}
for url in urls:
    path = CACHE / url.split('/')[-1]
    if not path.exists():
        urllib.request.urlretrieve(url, path)
    sources[url] = hashlib.sha256(path.read_bytes()).hexdigest()
if LOCK.exists() and sources != json.loads(LOCK.read_text()):
    raise ValueError('v1 source changed')
LOCK.write_text(json.dumps(sources, indent=2) + '\n')

with h5py.File(CACHE / 'earth_relief_06m_g.grd') as f:
    z = f['z']
    raw = z[:, :-1]
    assert raw.shape == (1801, 3600) and not np.any(raw == z.attrs['_FillValue'])
    height = np.maximum(0, np.rint(raw * z.attrs['scale_factor'])).astype('<u2')

# Supersample before voting to avoid inflating thin islands and rivers.
scale = 5
mask = Image.new('L', (3600*scale, 1801*scale))
draw = ImageDraw.Draw(mask)
for name, code in [('land', 1), ('lakes', 2)]:
    with shapefile.Reader(str(CACHE / f'ne_10m_{name}.zip')) as reader:
        for shape in reader.iterShapes():
            for polygon in shapefile.organize_polygon_rings(
                    [shape.points[i:j] for i, j in zip(shape.parts, list(shape.parts[1:])+[len(shape.points)])]):
                for i, ring in enumerate(polygon):
                    draw.polygon([((x+180)*10*scale+2, (y+90)*10*scale+2)
                                  for x, y in ring], code if not i else 1 if code == 2 else 0)
pixels = np.asarray(mask).reshape(1801, scale, 3600, scale)
land = (pixels != 0).sum(axis=(1, 3)) >= 13
lake = (pixels == 2).sum(axis=(1, 3)) >= 13
# One estimated water level per connected lake. The filtered DEM can
# otherwise tilt a large lake towards a mountainous shore.
unseen = set(zip(*np.nonzero(lake)))
while unseen:
    pool = [unseen.pop()]
    for j, i in pool:
        for point in [(j-1, i), (j+1, i), (j, (i-1)%3600), (j, (i+1)%3600)]:
            if point in unseen:
                unseen.remove(point)
                pool.append(point)
    where = tuple(zip(*pool))
    height[where] = np.median(height[where])
height[~land] = 0
# South pole is continental ice. A pole has exactly one physical value.
height[0] = int(np.rint(raw[0, 0] * 0.5))
land[0] = True
grid = (height << 2) | (~land).astype('<u2') | (lake.astype('<u2') << 1)
assert np.all(grid < 32768)
# High bit encodes a run of sea. Other words are directly addressable MSL + class.
flat = grid.reshape(-1)
indices = np.flatnonzero(flat != 1)
runs = np.diff(np.r_[-1, indices, flat.size])-1
words = []
for index, count in zip(np.r_[indices, flat.size], runs):
    while count:
        words.append(32768 + min(count, 32766))
        count -= min(count, 32766)
    if index < flat.size:
        words.append(flat[index])
packed = np.asarray(words, dtype='<u2').tobytes()
manifest = dict(version=1, west=-180, south=-90, samplesPerDegree=10, columns=3600, rows=1801,
                datum='MSL metres', missing=65535, classes=['land', 'sea', 'inland water'],
                tileDegrees=10, sha256=hashlib.sha256(grid.tobytes()).hexdigest(),
                tiles={}, data=base64.b64encode(packed).decode())
# Display tiles carry relief and mask with a shared border for slope lighting.
for j in range(18):
    for i in range(36):
        tile = grid[j*100:j*100+101, np.arange(i*100, i*100+101) % 3600]
        if np.all(tile == 1):
            continue
        key = f'{i}-{j}'
        payload = tile.tobytes()
        manifest['tiles'][key] = hashlib.sha256(payload).hexdigest()
        (OUT / (key + '.bin')).write_bytes(payload)
DATA.write_text(json.dumps(manifest, separators=(',', ':'))+'\n')

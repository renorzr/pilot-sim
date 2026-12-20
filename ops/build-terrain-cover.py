"""Build the display-only WorldCover atlas from the regional terrain lock."""
import hashlib
import json
import os
import time
from pathlib import Path

import numpy as np
import rasterio
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / 'qa/region-sources'
DEST = ROOT / 'public/assets/terrain/cover'
LOCK = json.loads((ROOT / 'ops/assets/region-sources-v1.json').read_text())
os.environ['GDAL_DISABLE_READDIR_ON_OPEN'] = 'EMPTY_DIR'
CACHE.mkdir(exist_ok=True, parents=True)
DEST.mkdir(exist_ok=True, parents=True)
# Tree, scrub, grass, crop, built, bare, snow, wetland, mangrove, moss.
# Water and no-data carry no land colour. Never bake a second shoreline.
PALETTE = {10:'506449',20:'9d8969',30:'a19a72',40:'a49c70',50:'888483',
           60:'b7a280',70:'d7d7d4',90:'728466',95:'466650',100:'94906d'}
SIZE, PAD, SIDE = 250, 3, 6


def overview(tile, digest):
    path = CACHE / (tile+'.npy')
    if not path.exists():
        for attempt in range(4):
            try:
                with rasterio.open(LOCK['water'].format(tile=tile)) as src:
                    data = src.read(1, out_shape=(2250, 2250))
                break
            except rasterio.errors.RasterioIOError:
                if attempt == 3:
                    raise
                time.sleep(2**attempt)
    else:
        data = np.load(path)
    if hashlib.sha256(data.tobytes()).hexdigest() != digest:
        raise ValueError(tile+' WorldCover digest mismatch')
    if not path.exists():
        np.save(path, data)
    return data


def reduce_cover(data):
    total = np.zeros((SIZE, SIZE, 4), np.float32)
    for code, rgb in PALETTE.items():
        count = (data == code).reshape(SIZE, 9, SIZE, 9).sum(axis=(1,3))
        total += count[..., None] * np.array([*bytes.fromhex(rgb), 1])
    # Normalise over dry samples only. Sparse land falls back to relief.
    total[:,:,:3] /= np.maximum(1, total[:,:,3:])
    total[:,:,3] = np.minimum(1, total[:,:,3]/12)
    return total


sources = {}
for region in LOCK['regions'].values():
    for name, digest in region['worldCover'].items():
        if digest.startswith('offshore:'):
            continue
        assert sources.setdefault(name, digest) == digest
assert len(sources) == SIDE**2
tiles = {}
for name in sorted(sources):
    print(name, flush=True)
    x = int(name[4:]) * (-1 if name[3]=='W' else 1)
    y = int(name[1:3]) * (-1 if name[0]=='S' else 1)
    tiles[x,y] = reduce_cover(overview(name, sources[name]))

# Fade over ~25 km at the outside of the union, including concave corners.
# Pad each internal border with the already feathered neighbouring pixels.
j, i = np.indices((SIZE, SIZE)) + .5
for (x,y), tile in tiles.items():
    distance = np.full_like(i, 20.)
    for dx in (-1,0,1):
        for dy in (-1,0,1):
            if (x+dx*3,y+dy*3) in tiles:
                continue
            a = np.maximum(0, np.abs(i-(dx+.5)*SIZE)-SIZE/2)
            b = np.maximum(0, np.abs(j-(-dy+.5)*SIZE)-SIZE/2)
            distance = np.minimum(distance, np.hypot(a,b))
    t = distance / 20
    tile[:,:,3] *= t*t*(3-2*t)
    # Premultiply to avoid dark rims when filtering over empty cells.
    tile[:,:,:3] *= tile[:,:,3:]
    tile[:,:,3] *= 255

stride = SIZE+2*PAD
atlas = np.zeros((SIDE*stride,SIDE*stride,4), np.uint8)
for k,(x,y) in enumerate(tiles):
    row, col = divmod(k,SIDE)
    for dx in (-1,0,1):
        for dy in (-1,0,1):
            neighbour = tiles.get((x+3*dx,y-3*dy))
            if neighbour is None:
                continue
            def section(offset, index):
                start = index*stride+PAD
                if offset < 0:
                    return slice(start-PAD,start), slice(-PAD,None)
                if offset > 0:
                    return slice(start+SIZE,start+SIZE+PAD), slice(PAD)
                return slice(start,start+SIZE), slice(None)
            rows, r = section(dy,row)
            cols, c = section(dx,col)
            atlas[rows,cols] = np.rint(neighbour[r,c])
path = DEST/'atlas.webp'
# Even fully transparent RGB participates in bilinear interpolation.
# Default WebP "lossless" encoding is allowed to discard those values.
Image.fromarray(atlas).save(path, lossless=True, exact=True, method=4)
with Image.open(path) as image:
    if not np.array_equal(atlas, np.asarray(image)):
        raise ValueError('Cover colour changed during encoding')
digest = hashlib.sha256(path.read_bytes()).hexdigest()
target = path.with_name('v1-'+digest[:16]+'.webp')
path.replace(target)
manifest = dict(version=1, source=LOCK['water'], overview=LOCK['overview'],
                tiles=list(tiles), side=SIDE, size=SIZE, pad=PAD, sha256=digest,
                path=target.relative_to(ROOT/'public').as_posix())
(ROOT/'game/src/terrain/data/cover-v1.json').write_text(json.dumps(manifest,indent=2)+'\n')

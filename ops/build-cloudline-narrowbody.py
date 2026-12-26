"""Cloudline A321 and glazed 737. Run from the repository root with NODE_PATH
pointing to the offline @resvg/resvg-js, dejavu-fonts-ttf and basisu installation.
"""
import json, subprocess, tempfile
from pathlib import Path
from cloudline import ROOT, OUTPUT, ICE, BLUE, DEEP, PEARL, artwork, cloudline, group, path, rect, text
from hashlib import sha256


def classic(layout, side):
    # The Classic has side projections including the fin. Cabin windows and
    # doors are painted at the TACA stations, the flight deck has mesh glazing.
    left = side == 'left'
    x, y = layout['centerX'], layout['centerY'] + (0 if left else layout['sideHeight'])
    sweep = ''
    for offset, color in [(0, ICE), (8, BLUE), (15, PEARL), (20, DEEP)]:
        curve = 'M-1024 122 C-600 118 -564 24 -122 24 S460 93 525 -109 L700 -570 H1024 V300 H-1024Z'
        sweep += group(f'translate(0 {offset})', path(curve, color))
    for station in range(-676, 616, 22):
        if abs(station+60) >= 19:
            sweep += rect(station,-27,13,17,'#24324a',rx=5,stroke='#a0acb7')
    for station in (-760,-71,654):
        overwing = station == -71
        sweep += rect(station,-34 if overwing else -67,34 if overwing else 44,
                      60 if overwing else 115,'none',rx=7,stroke='#929ca9')
        sweep += rect(station+9,-1,14,3,'#9da3aa')
    body = sweep if left else group('scale(-1 1)', sweep)
    # Keep both titles upright. The fin shears aft above the cabin roof.
    title = ''.join(artwork('cloudline_air_horizontal.svg'))
    body += group(f'translate({-670 if left else 245} -104) scale(.38)',title)
    body += group(f'translate({771 if left else -927} -387) scale(.46)',
                  artwork('cloudline_air_icon.svg')[0].replace(DEEP,'#FFFFFF'))
    body += text(458 if left else -537,-43,'YJ-733',19,DEEP)
    return group(f'translate({x} {y})',body)


def build(model, revision):
    layout = json.loads((ROOT/f'ops/assets/aircraft/{model}-uv1.json').read_text())
    source = ROOT/f'game/src/aircraft/{model}-livery-manifest.json'
    catalog = json.loads(source.read_text())
    assert catalog['uvLayout'] == layout['version']
    key = 'yunji-'+model
    folder = OUTPUT/key/f'v{revision}'
    folder.mkdir(parents=True,exist_ok=True)
    parts = [rect(0,0,2048,2048,PEARL)]
    for side in ('left','right'):
        if model == '737-300':
            parts.append(classic(layout,side))
        else:
            parts.extend(cloudline(layout,side))
    svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2048 2048">'+''.join(parts)+'</svg>'
    textures = {}
    with tempfile.TemporaryDirectory(dir=folder) as tmp:
        for size in (2048,4096):
            png = Path(tmp)/'paint.png'
            ktx = Path(tmp)/f'paint-{size}.ktx2'
            subprocess.run(['node','-e',"""
                const {Resvg}=require('@resvg/resvg-js'),fs=require('node:fs');
                const [png,size]=process.argv.slice(1);
                const font={loadSystemFonts:false,fontFiles:[require.resolve('dejavu-fonts-ttf/ttf/DejaVuSans-Bold.ttf')]};
                const image=new Resvg(fs.readFileSync(0),{font,fitTo:{mode:'width',value:Number(size)}});
                fs.writeFileSync(png,image.render().asPng());
            """,str(png),str(size)],input=svg.encode(),check=True)
            subprocess.run(['basisu','-ktx2','-mipmap','-no_multithreading','-comp_level','1',
                            '-q','220','-file',png,'-output_file',ktx],check=True)
            dest = folder/ktx.name
            data = ktx.read_bytes()
            if dest.exists() and dest.read_bytes()!=data:
                raise ValueError(f'Choose a new revision for {key}')
            ktx.replace(dest)
            textures[str(size)] = dict(path=dest.relative_to(ROOT/'public').as_posix(),width=size,
                                       height=size,bytes=len(data),sha256=sha256(data).hexdigest())
    catalog['liveries'][key] = dict(name='云际',revision=revision,textures=textures)
    data = json.dumps(catalog,indent=2,ensure_ascii=False)+'\n'
    source.write_text(data)
    (OUTPUT/f'{model}-manifest.json').write_text(data)


build('a321-211',1)
build('737-300',2)

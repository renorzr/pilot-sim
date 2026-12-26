"""Original UV artwork for Ural Airlines VQ-BOZ (August 2019)."""
import argparse, json
from cloudline import ROOT, OUTPUT, encode, group, path, rect, text

parser = argparse.ArgumentParser()
parser.add_argument('--toktx', default='toktx')
args = parser.parse_args()
args.output_dir = OUTPUT
layout = json.loads((ROOT/'ops/assets/aircraft/a321-211-uv1.json').read_text())
white, blue, red, ice = '#f8fafc', '#053ab7', '#ef153e', '#58c3f6'
parts = [rect(0,0,2048,2048,white)]

def panel(region, art, base=white):
    x,y,w,h = layout['regions'][region+'-'+side]
    parts.append(rect(x-16,y-16,w+32,h+32,base))
    parts.append(f'<svg x="{x}" y="{y}" width="{w}" height="{h}">{art}</svg>')

# Three interlocking swept ribbons in a 180 by 180 box.
mark = (path('M47 22 C-55 110 12 153 173 101 C32 119 4 98 47 22Z',blue)
        + path('M9 133 C90 -25 173 -39 144 84 C138 11 82 42 9 133Z',ice)
        + path('M32 4 C190 73 239 172 94 169 C183 152 104 62 32 4Z',red))
for side in ('left','right'):
    left = side=='left'
    def mirror(w, art):
        return art if left else group(f'translate({w} 0) scale(-1 1)',art)
    def at(x,w):
        return x if left else 1984-x-w

    sweep = 'M973 448 Q1460 426 1788 184 Q1900 92 1984 0 V448Z'
    body = mirror(1984,group('translate(0 -8)',path(sweep,red))+path(sweep,blue))
    body += group(f'translate({at(283,166)} 113) scale(.92 1.52)',mark)
    body += group(f'translate({at(458,525)} 151) scale(1.78 1) skewX(-16)',text(0,0,'URAL AIRLINES',35,blue))
    body += text(at(291,151),318,'WWW.URALAIRLINES.COM',10,blue)
    body += text(at(1505,90),155,'VQ-BOZ',17,'#172345',2)
    body += text(at(1510,90),243,'AIRBUS A321',10,blue)
    for i,col in enumerate((white,blue,red)):
        body += rect(at(126,21),218+i*6,21,6,col)
    panel('fuselage',body)
    fin = 'M228 0 C375 241 344 496 71 640 H416 V0Z'
    tail = mirror(416,group('translate(-15 0)',path(fin,red))+path(fin,blue))
    tail += group('translate(%d 243) scale(.71 1.08)'%(153 if left else 135),mark)
    tail += group('translate(%d 481) scale(.69 1)'%(105 if left else 158),text(0,0,'УРАЛЬСКИЕ АВИАЛИНИИ',13,blue))
    panel('tail',tail)
    arc = 'M0 0 H480 V73 Q297 10 0 4Z'
    engine = group('translate(0 2)',path(arc,red))+path(arc,blue)
    panel('engine',mirror(480,engine+group('translate(0 224) scale(1 -1)',engine)))
    panel('wingtip','',red)
    for face in ('top','bottom'):
        x,y,w,h = layout['regions'][f'wing-{side}-{face}']
        parts.append(rect(x-16,y-16,w+32,h+32,'#dce2e7'))

key='ural-vq-boz-2019'
paint=encode(args,key,1,parts)
paint['name']='Ural Airlines VQ-BOZ · 2019'
manifest=json.loads((ROOT/'game/src/aircraft/a321-211-livery-manifest.json').read_text())
assert manifest['uvLayout']==layout['version']
manifest['liveries'][key]=paint
data=json.dumps(manifest,indent=2,ensure_ascii=False)+'\n'
(ROOT/'game/src/aircraft/a321-211-livery-manifest.json').write_text(data)
(OUTPUT/'a321-211-manifest.json').write_text(data)

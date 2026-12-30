"""Draw Cloudline (--yunji) or the 1993 B-165 paint directly in the 747-400 UV islands.

Pass --fonts pointing at a truetype directory with liberation2 and arphic.
No photography or font files are embedded in the shipped paint.
"""
import argparse
import hashlib
import json
import math
from pathlib import Path
import subprocess
import tempfile
from PIL import Image, ImageDraw, ImageFont

root = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser()
parser.add_argument('--fonts', type=Path, default=Path('/usr/share/fonts/truetype'))
parser.add_argument('--toktx', default='toktx')
parser.add_argument('--yunji', action='store_true')
options = parser.parse_args()
uv = json.loads((root/'ops/assets/aircraft/b747-400-uv1.json').read_text())
white, blue, red, ink = '#FCFCFF', '#172C63', '#C52431', '#101939'
paint = Image.new('RGB', (uv['size'],)*2, white)
draw = ImageDraw.Draw(paint)
fonts = {'bold': 'liberation2/LiberationSans-Bold.ttf', 'italics': 'liberation2/LiberationSans-BoldItalic.ttf',
         'kai': 'arphic/ukai.ttc'}

# Project side views in metres. Text always reads in viewer coordinates.
def project(z, y):
    u = (z-z0)/(z1-z0)
    return round(x0+w*(u if left else 1-u)), round(y0+h*(y1-y)/(y1-y0m))

def panel(color, *points):
    draw.polygon([project(z,y) for z,y in points], color)

def title(value, z, y, width, height, face='bold'):
    font = ImageFont.truetype(str(options.fonts/fonts[face]), 160)
    a,b,c,d = font.getbbox(value)
    glyphs = Image.new('L', (c-a,d-b))
    ImageDraw.Draw(glyphs).text((-a,-b), value, 255, font=font)
    mask = glyphs.resize((round(width*w/(z1-z0)),round(height*h/(y1-y0m))), Image.Resampling.LANCZOS)
    x,yy = project(z,y)
    paint.paste(ink, (x-mask.width//2,yy-mask.height//2,x-mask.width//2+mask.width,yy-mask.height//2+mask.height), mask)

def cloudline(region):
    from cloudline import artwork, group, DEEP, ICE, BLUE, PEARL
    from io import BytesIO
    import cairosvg

    def logo(cx, cy, width, height, title=False, flip=False):
        file = 'cloudline_air_horizontal.svg' if title else 'cloudline_air_icon.svg'
        parts = artwork(file)
        if title:
            # The fleet lockup sits in a low bay. Restore cap heights for
            # the lower resolution atlas while keeping the official paths.
            icon, zh, en = parts
            art = icon + group('translate(0 -37) scale(1 1.42)',zh) + group('translate(-70 -89) scale(1.08 2)',en)
        else:
            art = ''.join(parts)
        if not title and region!='engine':
            art = art.replace(DEEP, '#FFFFFF')
        box = '0 0 1120 180' if title else '0 62 340 216'
        svg = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{box}" preserveAspectRatio="none">{art}</svg>'
        png = cairosvg.svg2png(bytestring=svg.encode(), output_width=width, output_height=height)
        layer = Image.open(BytesIO(png)).convert('RGBA')
        if flip:
            layer = layer.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
        paint.paste(layer, (cx-width//2, cy-height//2), layer)

    def mark(z, y, width, height, title=False):
        logo(*project(z,y), round(w*width/(z1-z0)), round(h*height/(y1-y0m)), title)

    draw.rectangle((x0-12,y0-12,x0+w+12,y0+h+12), PEARL if region=='fuselage' else DEEP)
    if region=='engine':
        # Two upright side elevations per shared island. U increases aft.
        for i in range(2):
            cy = y0+325+i*650
            for inset,colour in [(0,BLUE),(30,ICE),(54,PEARL)]:
                edge = [(x0+x,cy+round(186+56*math.cos(math.pi*x/w))-inset) for x in range(-10,w+12,2)]
                draw.polygon(edge+[(x,cy*2-y) for x,y in reversed(edge)],colour)
            logo(x0+192,cy,236,166,flip=bool(i))
        return
    if region=='fuselage':
        # Rise behind the last pair of doors. Both halves meet at identical
        # stations on the belly, nose and tail cone, with overscan for mips.
        for dy,colour in [(0,ICE),(.26,BLUE),(.47,PEARL),(.59,DEEP)]:
            def wave(z):
                t=max(0,min(1,(z+32)/27))
                return -3.3+2.25*t*t*(3-2*t)+.00055*max(0,z-4)**2+.089*max(0,z-24.5)**2
            panel(colour,(-31,-4.2),(41,-4.2),*((z,min(5.16,wave(z)-dy)) for z in (41-i*.2 for i in range(361))))
        # Between lower and upper glazing, clear of the upper deck door.
        mark(-10.2,1.56,13.75,1.8,True)
        title('YJ-744',20.1,1.19,2.68,.52)
        title('BOEING 747-400',-23.9,-1.05,3.98,.34,'italics')
    elif region=='tail':
        mark(32,8.05,5.3,3.35)
    else:
        for offset,colour in [(0,BLUE),(.19,ICE)]:
            panel(colour,(11,1),(18,1),*((z,1.69+.085*(z-13.2)**2-offset) for z in range(18,10,-1)))
        mark(15.05,2.57,1.2,.77)

for name,(x0,y0,w,h) in uv['regions'].items():
    region,_,side = name.partition('-')
    left = side=='left'
    if region=='wing':
        draw.rectangle((x0-8,y0-8,x0+w+8,y0+h+8),'#D1D6DC')
        # Corrosion protection between the spars.
        stations=json.loads((root/'game/src/aircraft/definitions/b747-400.json').read_text())['authoring']['wingStations']
        def spar(t):
            return [(x0+w*x/32,y0+h*(11+a+(b-a)*t)/28) for x,a,b,y in stations]
        draw.polygon(spar(.23)+spar(.65)[::-1],'#AFB7C0')
        for t in [.13,.225,.65,.715]:
            draw.line(spar(t),'#929BA7',width=3)
        continue
    if options.yunji:
        if region!='engine':
            z0,z1 = uv['domains'][region+'Z']
            y0m,y1 = uv['domains'][region+'Y']
        cloudline(region)
        continue
    if region=='engine':
        draw.rectangle((x0-8,y0-8,x0+w+8,y0+h+8),'#F3F5FA')
        continue
    z0,z1 = uv['domains'][region+'Z']
    y0m,y1 = uv['domains'][region+'Y']
    if region=='fuselage':
        panel('#BFC5CE',(-31,-4),(41,-4),(41,1.04),(25,-.65),(-27,-.65),(-31,-.85))
        panel(ink,(-29,3.1),(-25.58,2.57),(-26.4,2.34),(-28.4,1.87))
        # Wrap the cheatlines under the radome and lift them at the tail.
        for color,lo,hi in [(blue,.07,.69),(red,-.52,-.065)]:
            def band(y):
                return [(-30.8,-.47+y*.4),(-29.6,-.18+y*.7),(-27,y),(22,y),(29,.54+y*.84),(39,1.93+y*.32)]
            panel(color,*band(lo),*band(hi)[::-1])
        title('中華航空公司' if left else '司公空航華中',-22.5,1.78,7.28,1.21,'kai')
        title('CHINA AIRLINES',-11.15,1.76,11.9,.68)
        title('B-165',-26.2,-1.42,1.62,.39)
        title('BOEING 747-400',20.65,-1.01,4.48,.29,'italics')
    elif region=='tail':
        panel(blue,(22,2.6),(26.8,3.56),(29.1,4.18),(30.25,4.99),(38.71,13.89),(31.35,2.6))
        panel(red,(32.18,2.62),(38.74,13.85),(33.77,2.62))
        title('B-165',29.94,6.25,2.02,.51)
        x,y=project(29.94,7.46)
        draw.rectangle((x-105,y-70,x+105,y+70),red)
        sign=-1 if left else 1
        draw.rectangle((min(x,x+105*sign),y-70,max(x,x+105*sign),y),blue)
        x+=sign*53
        y-=35
        draw.polygon([(x+math.cos(i*math.pi/12)*r,y+math.sin(i*math.pi/12)*r)
                      for i,r in enumerate([27,13]*12)],white)
        for r,color in [(15,blue),(13,white)]:
            draw.ellipse((x-r,y-r,x+r,y+r),color)
    else:
        panel(blue,(12,1.18),(13.5,1.67),(15.57,3.2),(14.17,1.18))
        panel(red,(14.39,1.18),(15.59,3.22),(14.95,1.18))

livery='yunji-b747-400' if options.yunji else 'china-airlines-b165-1993'
target=root/'public/assets/aircraft/liveries'
folder=target/livery/'v1'
folder.mkdir(parents=True,exist_ok=True)
textures={}
with tempfile.TemporaryDirectory() as tmp:
    for size in [2048,4096]:
        png=Path(tmp)/'atlas.png'
        paint.resize((size,size),Image.Resampling.LANCZOS).save(png)
        ktx=folder/f'paint-{size}.ktx2'
        subprocess.run([options.toktx,'--t2','--encode','uastc','--threads','1','--uastc_quality','2',
                        '--zcmp','15','--genmipmap','--assign_oetf','srgb','--assign_primaries','bt709',ktx,png],check=True)
        with ktx.open('rb') as f:
            digest=hashlib.file_digest(f,'sha256').hexdigest()
        textures[size]=dict(path=str(ktx.relative_to(root/'public')),sha256=digest,
                            bytes=ktx.stat().st_size,width=size,height=size)
        print(size,ktx.stat().st_size,flush=True)
entry=dict(name='云际' if options.yunji else 'China Airlines B-165 · 1993',revision=1,textures=textures)
manifest=json.loads((root/'game/src/aircraft/b747-400-livery-manifest.json').read_text())
assert manifest['uvLayout']==uv['version']
manifest['revision']=2
manifest['liveries'][livery]=entry
for file in [target/'b747-400-manifest.json',root/'game/src/aircraft/b747-400-livery-manifest.json']:
    file.write_text(json.dumps(manifest,indent=2,ensure_ascii=False)+'\n')

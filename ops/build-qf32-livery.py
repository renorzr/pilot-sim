#!/usr/bin/env python3
"""Author a period-inspired VH-OQA paint on the existing A380 UV1 contract.
Original vector reconstruction from the FAA QF32 overview photograph; no photo,
third-party aircraft texture or runtime font is bundled. Qantas marks identify
this historical aircraft. Requires CairoSVG/Pillow and KTX-Software toktx 4.4.2.
"""
import argparse, hashlib, json, math, pathlib, subprocess
import cairosvg
from PIL import Image
ROOT = pathlib.Path(__file__).resolve().parents[1]
p = argparse.ArgumentParser(); p.add_argument('--toktx', default='toktx'); args = p.parse_args()
layout = json.loads((ROOT/'ops/assets/aircraft/a380-uv1.json').read_text())
key = 'qantas-vh-oqa-2010'; folder = ROOT/'public/assets/aircraft/liveries'/key/'v1'
folder.mkdir(parents=True, exist_ok=True)
WHITE, RED, INK = '#f5f5f2', '#d71920', '#292e33'
def rect(x,y,w,h,c): return f'<rect x="{x}" y="{y}" width="{w}" height="{h}" fill="{c}"/>'
def text(x,y,s,size,c=INK,extra=''): return f'<text x="{x}" y="{y}" font-family="DejaVu Sans" font-size="{size}" fill="{c}" {extra}>{s}</text>'
def panel(name,content,c=WHITE):
 x,y,w,h=layout['regions'][name]
 return rect(x-16,y-16,w+32,h+32,c)+f'<svg x="{x}" y="{y}" width="{w}" height="{h}" viewBox="0 0 {w} {h}">{content}</svg>'
# Hand-drawn flying kangaroo: flowing tail, bent hind legs, forearms and ears.
# Canonical motif faces right; mirror to face the nose on each side, never the titles.
roo = ('M 105 342 C 159 357 198 375 238 402 C 258 415 273 420 287 417 '
       'C 276 400 270 380 274 361 L 286 349 L 300 342 L 316 330 '
       'L 304 322 L 296 306 L 288 293 L 283 300 L 276 286 '
       'L 276 312 C 268 323 267 335 273 349 L 329 363 '
       'L 346 356 L 356 361 L 337 377 L 316 369 '
       'C 323 393 334 410 342 424 C 351 442 349 459 338 470 '
       'L 317 487 L 359 510 L 375 528 L 343 517 L 293 496 '
       'C 287 489 294 478 304 465 L 310 455 '
       'C 288 459 280 469 269 480 L 242 510 L 223 517 '
       'L 242 493 L 256 463 C 236 445 222 425 202 406 '
       'C 170 377 136 358 105 342 Z')
parts=[rect(0,0,2048,2048,WHITE)]
for side in ['left','right']:
 xf=lambda z:(z+32)/72.7*1984 if side=='left' else (40.7-z)/72.7*1984
 yf=lambda y:math.acos(max(-1,min(1,(y-.5)/4.15)))/math.pi*448
 # The red sweep joins the fin and reaches forward on the underside aft body.
 sweep=[(xf(23.5),0),(xf(40.7),0),(xf(40.7),448),(xf(16),448),(xf(20),yf(-1.7)),(xf(26),yf(2.5))]
 content='<path d="M '+' L '.join(f'{x},{y}'for x,y in sweep)+' Z" fill="'+RED+'"/>'
 content+=f'<g transform="translate({min(xf(-26),xf(-14.5))} 0) scale(1.25 1)">'+text(0,yf(1.0),'QANTAS',48,extra='font-weight="bold" font-style="oblique"')+'</g>'
 content+=text(min(xf(-25.6),xf(-15)),yf(-.7),'Spirit of Australia',16)
 content+=text(min(xf(-28.8),xf(-25.5)),yf(-.25),'Nancy-Bird Walton',7.5)
 content+=text(min(xf(15),xf(21)),yf(1.2),'VH-OQA',17)
 parts.append(panel('fuselage-'+side,content))
 motif=f'<path d="{roo}" fill="#fff"/>'
 motif='<g transform="'+('translate(466 0) scale(-1 1)' if side=='left' else 'translate(-50 0)')+'">'+motif+'</g>'
 parts.append(panel('tail-'+side,motif,RED))
 # White nacelles with a red kangaroo on each outward-facing side.
 # Engine atlas v=.25/.75 are the outboard nacelle sides; v=0/.5 are belly/crown.
 engine=''
 for cy in [56,168]:
  symbol=f'<path d="{roo}" fill="{RED}"/>'
  engine+=f'<g transform="translate(180 {cy-48}) scale(.23 .23) translate(-105 -286)">{symbol}</g>'
 if side=='left':engine='<g transform="translate(480 0) scale(-1 1)">'+engine+'</g>'
 parts.append(panel('engine-'+side,engine))
 parts.append(panel('wingtip-'+side,'',RED))
 for face in ['top','bottom']:parts.append(panel('wing-'+side+'-'+face,''))
svg='<svg xmlns="http://www.w3.org/2000/svg" width="2048" height="2048" viewBox="0 0 2048 2048">'+''.join(parts)+'</svg>'
(folder/'paint.svg').write_text(svg+'\n');textures={}
for size in [2048,4096]:
 png=folder/f'paint-{size}.png';ktx=folder/f'paint-{size}.ktx2'
 cairosvg.svg2png(bytestring=svg.encode(),write_to=str(png),output_width=size,output_height=size)
 with Image.open(png)as im:im.convert('RGB').save(png)
 subprocess.run([args.toktx,'--t2','--encode','uastc','--uastc_quality','2','--zcmp','18','--genmipmap','--assign_oetf','srgb','--assign_primaries','bt709',str(ktx),str(png)],check=True)
 textures[str(size)]={'path':f'assets/aircraft/liveries/{key}/v1/{ktx.name}','sha256':hashlib.sha256(ktx.read_bytes()).hexdigest(),'bytes':ktx.stat().st_size,'width':size,'height':size}
path=ROOT/'game/src/aircraft/a380-livery-manifest.json';manifest=json.loads(path.read_text())
manifest['liveries'][key]={'revision':1,'textures':textures}
for path in [path,ROOT/'public/assets/aircraft/liveries/a380-manifest.json']:path.write_text(json.dumps(manifest,indent=2)+'\n')
print(json.dumps(manifest['liveries'][key]))

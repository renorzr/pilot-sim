#!/usr/bin/env python3
"""Original period-inspired Sichuan B-6419 paint, independent A319 UV1."""
import pathlib,json,math,subprocess,hashlib,argparse,cairosvg
from PIL import Image
ROOT=pathlib.Path(__file__).resolve().parents[1];p=argparse.ArgumentParser();p.add_argument('--toktx',default='toktx');a=p.parse_args();u=json.loads((ROOT/'ops/assets/aircraft/a319-uv1.json').read_text());key='sichuan-b6419-2018';folder=ROOT/'public/assets/aircraft/liveries'/key/'v1';folder.mkdir(parents=True,exist_ok=True)
WHITE,RED,BLUE='#f2f4f2','#d7192b','#253867'
def rect(x,y,w,h,c):return f'<rect x="{x}" y="{y}" width="{w}" height="{h}" fill="{c}"/>'
def text(x,y,s,n,c=RED,font='DejaVu Sans'):return f'<text x="{x}" y="{y}" font-family="{font}" font-weight="bold" font-size="{n}" fill="{c}">{s}</text>'
def panel(name,content,c=WHITE):
 x,y,w,h=u['regions'][name];return rect(x-16,y-16,w+32,h+32,c)+f'<svg x="{x}" y="{y}" width="{w}" height="{h}" viewBox="0 0 {w} {h}">{content}</svg>'
parts=[rect(0,0,2048,2048,WHITE)]
for side in ['left','right']:
 xf=lambda z:(z+14.65)/33.84*1984 if side=='left'else(19.19-z)/33.84*1984
 yf=lambda y:math.acos(max(-1,min(1,(y-1.05)/1.98)))/math.pi*448
 content=text(min(xf(-10),xf(-5)),yf(2.3),'四川航空',46,BLUE,'Noto Sans CJK SC')+text(min(xf(-2),xf(7)),yf(2.3),'SICHUAN AIRLINES',31,BLUE)+text(min(xf(12),xf(15)),yf(1.8),'B-6419',16,BLUE)
 band=[(-14.6,.3),(-9,.6),(7,1.3),(13,2.0),(19.19,2.8),(19.19,-1),(-10,-.2),(-14.6,.2)]
 content+='<path d="M '+' L '.join(f'{xf(z)},{yf(y)}'for z,y in band)+' Z" fill="'+RED+'"/>'
 parts.append(panel('fuselage-'+side,content))
 # Original stylized soaring bird and sun, identifying the airline's red tail.
 bird='<circle cx="264" cy="350" r="112" fill="#fff" stroke="'+BLUE+'" stroke-width="12"/><path d="M180 315 Q222 321 256 344 Q270 330 287 333 Q318 320 345 296 Q331 339 284 350 L267 363 L245 360 L256 350 Q216 332 180 315Z" fill="'+BLUE+'"/>'
 for row in range(5):
  y=377+row*15;bird+=f'<path d="M165 {y} Q220 {y-3} 258 408 Q300 {y+12} 359 {y-8}" fill="none" stroke="{BLUE}" stroke-width="7"/>'

 if side=='right':bird='<g transform="translate(416 0) scale(-1 1)">'+bird+'</g>'
 parts.append(panel('tail-'+side,bird,RED));parts.append(panel('engine-'+side,text(120,130,'SICHUAN',32,RED)));parts.append(panel('wingtip-'+side,'',RED))
 for face in ['top','bottom']:parts.append(panel('wing-'+side+'-'+face,''))
svg='<svg xmlns="http://www.w3.org/2000/svg" width="2048" height="2048">'+''.join(parts)+'</svg>';(folder/'paint.svg').write_text(svg+'\n');textures={}
for n in [2048,4096]:
 png=folder/f'paint-{n}.png';out=folder/f'paint-{n}.ktx2';cairosvg.svg2png(bytestring=svg.encode(),write_to=str(png),output_width=n,output_height=n)
 with Image.open(png)as im:im.convert('RGB').save(png)
 subprocess.run([a.toktx,'--t2','--encode','uastc','--uastc_quality','2','--zcmp','18','--genmipmap','--assign_oetf','srgb','--assign_primaries','bt709',str(out),str(png)],check=True)
 textures[str(n)]={'path':f'assets/aircraft/liveries/{key}/v1/{out.name}','sha256':hashlib.sha256(out.read_bytes()).hexdigest(),'bytes':out.stat().st_size,'width':n,'height':n}
m={'uvLayout':'a319-uv1','liveries':{key:{'revision':1,'textures':textures}}}
for path in [ROOT/'game/src/aircraft/a319-livery-manifest.json',ROOT/'public/assets/aircraft/liveries/a319-manifest.json']:
 existing=json.loads(path.read_text()) if path.exists() else {'uvLayout':'a319-uv1','liveries':{}}
 existing['liveries'].update(m['liveries']);path.write_text(json.dumps(existing,indent=2)+'\n')
print(json.dumps(m))

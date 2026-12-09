#!/usr/bin/env python3
"""Original period-inspired Air France identity drawn on the A330's own UVs."""
import pathlib,json,subprocess,hashlib,argparse,cairosvg
from PIL import Image
ROOT=pathlib.Path(__file__).resolve().parents[1];p=argparse.ArgumentParser();p.add_argument('--toktx',default='toktx');a=p.parse_args();u=json.loads((ROOT/'ops/assets/aircraft/a330-uv1.json').read_text());key='air-france-fgzcp-2009';folder=ROOT/'public/assets/aircraft/liveries'/key/'v1';folder.mkdir(parents=True,exist_ok=True)
def rect(x,y,w,h,c):return f'<rect x="{x}" y="{y}" width="{w}" height="{h}" fill="{c}"/>'
def text(x,y,s,n,c='#15284b'):return f'<text x="{x}" y="{y}" font-family="DejaVu Sans" font-weight="bold" font-size="{n}" fill="{c}">{s}</text>'
def panel(name,content,c='#f5f5f1'):
 x,y,w,h=u['regions'][name];return rect(x-16,y-16,w+32,h+32,c)+f'<svg x="{x}" y="{y}" width="{w}" height="{h}" viewBox="0 0 {w} {h}">{content}</svg>'
parts=[rect(0,0,2048,2048,'#f5f5f1')]
for side in ['left','right']:
 content=text(460 if side=='left'else 760,130,'AIR FRANCE',52)+text(1480 if side=='left'else 360,150,'F-GZCP',19)
 parts.append(panel('fuselage-'+side,content))
 stripes=''
 for i in range(6):
  x=90+i*41;stripes+=f'<path d="M{x} 600 L{x+140} 30 h25 L{x+25} 600Z" fill="'+('#ce2434'if i==5 else'#183d76')+'"/>'
 parts.append(panel('tail-'+side,stripes));parts.append(panel('engine-'+side,text(125,100,'AIR FRANCE',28)));parts.append(panel('wingtip-'+side,rect(0,0,480,22,'#183d76')))
 for face in ['top','bottom']:parts.append(panel('wing-'+side+'-'+face,''))
svg='<svg xmlns="http://www.w3.org/2000/svg" width="2048" height="2048">'+''.join(parts)+'</svg>';(folder/'paint.svg').write_text(svg+'\n');textures={}
for n in [2048,4096]:
 png=folder/f'paint-{n}.png';out=folder/f'paint-{n}.ktx2';cairosvg.svg2png(bytestring=svg.encode(),write_to=str(png),output_width=n,output_height=n)
 with Image.open(png)as im:im.convert('RGB').save(png)
 subprocess.run([a.toktx,'--t2','--encode','uastc','--uastc_quality','2','--zcmp','18','--genmipmap','--assign_oetf','srgb','--assign_primaries','bt709',str(out),str(png)],check=True)
 textures[str(n)]={'path':f'assets/aircraft/liveries/{key}/v1/{out.name}','sha256':hashlib.sha256(out.read_bytes()).hexdigest(),'bytes':out.stat().st_size,'width':n,'height':n}
m={'uvLayout':'a330-uv1','liveries':{key:{'revision':1,'textures':textures}}}
for path in ['game/src/aircraft/a330-203-livery-manifest.json','public/assets/aircraft/liveries/a330-203-manifest.json']:(ROOT/path).write_text(json.dumps(m,indent=2)+'\n')

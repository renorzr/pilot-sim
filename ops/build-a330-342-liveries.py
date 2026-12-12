#!/usr/bin/env python3
"""Original vector paint, independent A330-342 atlas; photos are references only.
See docs/A330-342.md for period sources and limits of the reconstruction.
"""
import pathlib,json,subprocess,hashlib,argparse,cairosvg
from PIL import Image
ROOT=pathlib.Path(__file__).resolve().parents[1]
p=argparse.ArgumentParser();p.add_argument('--toktx',default='toktx');p.add_argument('--output-dir',type=pathlib.Path,default=ROOT/'public/assets/aircraft/liveries');a=p.parse_args()
u=json.loads((ROOT/'ops/assets/aircraft/a330-342-uv1.json').read_text())
def rect(x,y,w,h,c):return f'<rect x="{x}" y="{y}" width="{w}" height="{h}" fill="{c}"/>'
def text(x,y,s,n,c='#143c48'):return f'<text x="{x}" y="{y}" font-family="DejaVu Sans" font-weight="bold" font-size="{n}" fill="{c}">{s}</text>'
def panel(name,content,c='#f5f5ef'):
 x,y,w,h=u['regions'][name];return rect(x-16,y-16,w+32,h+32,c)+f'<svg x="{x}" y="{y}" width="{w}" height="{h}" viewBox="0 0 {w} {h}">{content}</svg>'
def brush(x,y,scale=1,flip=False):
 # Original brushwing outline; no photo pixels or third-party SVGs embedded.
 return f'<g transform="translate({x} {y}) scale({-scale if flip else scale} {scale})"><path d="M0 60 Q100 27 248 0 L92 68 L30 98 L90 51Z" fill="#fff"/><path d="M36 69 Q122 27 207 17 L86 74Z" fill="#fff"/></g>'
manifest={'uvLayout':u['version'],'revision':1,'liveries':{}}
for key,historical in [('yunji-a330-342',False),('cathay-bhll-2010',True)]:
 folder=a.output_dir/key/'v1';folder.mkdir(parents=True,exist_ok=True);parts=[rect(0,0,2048,2048,'#f5f5ef')]
 for side in ['left','right']:
  left=side=='left';w=1984
  if historical:
   # Old livery: pearl-grey belly, broad jade band through windows, fine
   # burgundy accent, forward roman titles, aft registration, dark green fin.
   content=rect(0,246,w,202,'#c3c9c6')+rect(0 if left else 1774,193,210,48,'#17545b')+rect(0 if left else 1774,241,210,4,'#9c293e')+brush(150 if left else 1834,202,.18,not left)
   content+=text(275 if left else 980,233,'CATHAY PACIFIC',43)+text(1630 if left else 250,155,'B-HLL',20)
   content+=text(230 if left else 1630,141,"Asia's world city",11)
   # Period red Swire disc aft of the cabin titles.
   cx=1725 if left else 250
   content+=rect(cx-25,229,30,20,'#fff')+f'<path d="M{cx-25} 229 l30 20 v-20 l-30 20Z" fill="#a42e3c"/>'+text(cx+10,246,'SWIRE',18)
  else:
   content=rect(0,252,w,196,'#17394c')+rect(0,238,w,14,'#55c5bd')+text(370 if left else 1010,128,'YUNJI',66)+text(1580 if left else 250,212,'A330-342',22)
  parts.append(panel('fuselage-'+side,content))
  if historical:
   tail=rect(0,0,416,640,'#f5f5ef')+rect(0,120,416,390,'#17545b')+rect(0,510,416,12,'#9c293e')+brush(38 if left else 378,180,1.35,not left);tailColor='#f5f5ef'
  else:
   tail=''.join(f'<path d="M{x} {y} l{width} -85 v-48 l-{width} 85Z" fill="{c}"/>'for x,y,width,c in [(50,490,280,'#50c6bd'),(100,350,235,'#50c6bd'),(160,220,160,'#fff')]);tailColor='#17394c'
  parts.append(panel('tail-'+side,tail,tailColor))
  parts.append(panel('engine-'+side,(rect(226,90,28,35,'#263c4b')+text(228,113,'RR',16,'#fff'))if historical else text(65,112,'YUNJI',26), '#e3e6e0'if historical else'#f5f5ef'))
  parts.append(panel('wingtip-'+side,(rect(0,140,480,20,'#17545b')+rect(0,160,480,5,'#9c293e'))if historical else rect(0,0,480,28,'#50c6bd'),tailColor))
  for face in ['top','bottom']:
   wing=text(75,160,'B-HLL',42)if historical and ((left and face=='bottom')or(not left and face=='top'))else''
   parts.append(panel('wing-'+side+'-'+face,wing,'#c9cfce'))
 svg='<svg xmlns="http://www.w3.org/2000/svg" width="2048" height="2048">'+''.join(parts)+'</svg>'
 (folder/'paint.svg').write_text(svg+'\n');textures={}
 for n in [2048,4096]:
  png=folder/f'paint-{n}.png';out=folder/f'paint-{n}.ktx2';cairosvg.svg2png(bytestring=svg.encode(),write_to=str(png),output_width=n,output_height=n)
  with Image.open(png)as im:im.convert('RGB').save(png)
  subprocess.run([a.toktx,'--t2','--encode','uastc','--uastc_quality','2','--zcmp','18','--genmipmap','--assign_oetf','srgb','--assign_primaries','bt709',str(out),str(png)],check=True)
  textures[str(n)]={'path':f'assets/aircraft/liveries/{key}/v1/{out.name}','sha256':hashlib.sha256(out.read_bytes()).hexdigest(),'bytes':out.stat().st_size,'width':n,'height':n}
 manifest['liveries'][key]={'name':'国泰B-HLL · 2010'if historical else'云际 · A330-342','revision':1,'textures':textures}
 (folder/'sources.json').write_text(json.dumps({'author':'Pilot Sim original vector artwork','uvLayout':u['version'],'version':1,'references':['https://www.flickr.com/photos/darylchapman/4517878108/','https://www.flickr.com/photos/chrisjunker/4690175460/']if historical else[], 'notes':'Period-inspired reconstruction; exact paint colour and small stencils estimated. Reference photographs not redistributed.'},indent=2)+'\n')
 print(key,{k:v['bytes']for k,v in textures.items()})
(a.output_dir/'a330-342-manifest.json').write_text(json.dumps(manifest,indent=2)+'\n')
if a.output_dir.resolve()==(ROOT/'public/assets/aircraft/liveries').resolve():(ROOT/'game/src/aircraft/a330-342-livery-manifest.json').write_text(json.dumps(manifest,indent=2)+'\n')

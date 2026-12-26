"""Cloudline UV1 vector paint. Positions along the fuselage are in aircraft metres."""
import hashlib, json, pathlib, subprocess
import xml.etree.ElementTree as ET

ROOT = pathlib.Path(__file__).resolve().parents[1]
OUTPUT = ROOT/'public/assets/aircraft/liveries'

ICE, BLUE, DEEP, PEARL = '#A8D7E5', '#2587B9', '#102C46', '#F4F6F7'

def rect(x, y, w, h, fill, **attrs):
    return f'<rect x="{x:g}" y="{y:g}" width="{w:g}" height="{h:g}" fill="{fill}" '+ ' '.join(f'{k}="{v}"' for k,v in attrs.items())+'/>'

def text(x, y, value, size, fill, spacing=0):
    return f'<text x="{x:g}" y="{y:g}" font-family="DejaVu Sans" font-size="{size:g}" font-weight="bold" letter-spacing="{spacing:g}" fill="{fill}">{value}</text>'

def artwork(filename):
    root=ET.parse(ROOT/'public/assets/brand'/filename).getroot()
    for element in root.iter():
        element.tag=element.tag.split('}')[-1]
        element.attrib.pop('id',None)
    return [ET.tostring(child,encoding='unicode').strip() for child in root]

def group(transform, content):
    return f'<g transform="{transform}">{content}</g>'

def path(d, color):
    return f'<path d="{d}" fill="{color}"/>'

# Forward title bay, angular baseline adjustment, aft ID, sweep control
# points and fin projection. The 628 x 87 title block uses A320 outline units.
# A319: between -9.75 entry and -0.9 exit. A330: first two doors.
# A380: above the upper windows, between the -22 and -8 upper doors.
FITS = {
    # A321: between the forward doors at -14.3 and -5.5 m.
    'a321-211-uv1': ((-13.5, -6.3, 13, .91), (14.3, 148, 21, 'YJ-321'),
                     (805, 279, 1420, 1630, 1800), (156, 207, .61, 1.04)),
    'a319-uv1': ((-8.95, -1.65, 10, .93), (7.4, 149, 25, 'YJ-319'),
                 (770, 279, 1290, 1510, 1690), (165, 208, .61, 1.04)),
    'a330-342-uv1': ((-22, -10.6, 18, .88), (18.7, 161, 19, 'A330-342'),
                     (795, 273, 1460, 1690, 1870), (159, 195, .60, 1.11)),
    'a380-uv1': ((-20.9, -9, 6, .80), (21.9, 122, 20, 'YJ-380'),
                 (750, 278, 1420, 1660, 1840), (165, 202, .57, .87)),
}

def cloudline(layout, side):
    def panel(name, content, color):
        x,y,w,h=layout['regions'][name]
        return rect(x-16,y-16,w+32,h+32,color)+f'<svg x="{x}" y="{y}" width="{w}" height="{h}" viewBox="0 0 {w} {h}">{content}</svg>'

    x,y,w,h=layout['regions']['fuselage-'+side]
    fit=None if layout['version']=='a320-uv1' else FITS[layout['version']]
    if fit:
        bay, registration, sweep, tail=fit
        nose,end=layout['domains']['fuselageZ']
        def station(z):
            return (z-nose)*w/(end-nose)
    else:
        sweep=(800,279,1350,1510,1700)

    mid,level,bend,rise,crown=sweep
    left=side=='left'
    def oriented(width, content):
        return content if left else group(f'translate({width} 0) scale(-1 1)',content)

    # Angular distance from the crown. The two sweeps converge under the
    # nose and disappear into the fin root. Extend the colour into the gutter.
    waves=''
    for offset,colour in [(0,ICE),(14,BLUE),(25,PEARL),(31,DEEP)]:
        edge=f'M 0 495 C 355 495 427 {level} {mid} {level} S {bend} 335 {rise} 91 Q {rise+90} -60 {crown} -60 H 2010 V 500 H 0 Z'
        waves+=group(f'translate(0 {offset})',path(edge,colour))
    body=rect(x-16,y-16,w+32,h+32,PEARL)
    # Clip overscan to the padded island.
    # Compensate for unequal axial / angular UV density and foreshortening
    # above the windows. Keep all three approved outlines reading forwards.
    icon,zh,en=artwork('cloudline_air_horizontal.svg')
    title=group('translate(-11 49) scale(.47 .68)',icon)
    title+=group('translate(-104 8) scale(.85 1.18)',zh)
    title+=group('translate(-161 -24) scale(.91 1.48)',en)
    if fit:
        front,aft,dy,sy=bay
        sx=(station(aft)-station(front))/628
        start=station(front) if left else w-station(aft)
        labels=group(f'translate({start} {dy}) scale({sx} {sy})',title)
        z,baseline,size,mark=registration
        center=station(z) if left else w-station(z)
        labels+=f'<text x="{center}" y="{baseline}" text-anchor="middle" font-family="DejaVu Sans" font-weight="bold" font-size="{size}" fill="{DEEP}">{mark}</text>'
    else:
        labels=group(f'translate({300 if left else 1050} 0)',title)
        labels+=text(1305 if left else 573,154,'YJ-320',27,DEEP)
    body+=f'<svg x="{x-16}" y="{y-16}" width="{w+32}" height="{h+32}">'+group('translate(16 16)',oriented(w,waves)+labels)+'</svg>'

    # One projection across the hinge, upright on either side of the fin.
    emblem=artwork('cloudline_air_icon.svg')[0].replace(DEEP,'#FFFFFF')
    if fit:
        fx,fy,sx,sy=tail
        right=round(layout['regions']['tail-right'][2]-fx-340*sx)
        fin=group(f'translate({fx if left else right} {fy}) scale({sx} {sy})',emblem)
    else:
        fin=group(f'translate({165 if left else 43} 205) scale(.61 1.04)',emblem)
    # q=0 at top centre, wrap at +/- pi on the navy underside.
    engine=''
    for delta,colour in [(0,BLUE),(5,ICE),(10,PEARL)]:
        low,high=34+delta,66+delta
        curve=f'M0 {low} C180 {low} 199 {high} 371 {high} H480'
        engine+=path(curve+f' V{224-high} H371 C199 {224-high} 180 {224-low} 0 {224-low} Z',colour)
    tip=path('M0 116 Q270 193 480 94 V288 H0Z',BLUE)+path('M0 152 Q270 217 480 137 V288 H0Z',ICE)
    return [body,panel('tail-'+side,fin,DEEP),panel('engine-'+side,oriented(480,engine),DEEP),
            panel('wingtip-'+side,oriented(480,tip),DEEP),
            *(panel('wing-'+side+'-'+face,'',PEARL) for face in ['top','bottom'])]

def encode(args,key,revision,parts):
    import cairosvg
    from PIL import Image
    folder=args.output_dir/key/f'v{revision}'
    folder.mkdir(parents=True,exist_ok=True)
    svg='<svg xmlns="http://www.w3.org/2000/svg" width="2048" height="2048" viewBox="0 0 2048 2048">'+''.join(parts)+'</svg>'
    (folder/'paint.svg').write_text(svg+'\n')
    textures={}
    for size in [2048,4096]:
        png=folder/f'paint-{size}.png';ktx=folder/f'paint-{size}.ktx2'
        cairosvg.svg2png(bytestring=svg.encode(),write_to=str(png),output_width=size,output_height=size)
        with Image.open(png) as im:im.convert('RGB').save(png)
        subprocess.run([args.toktx,'--t2','--encode','uastc','--uastc_quality','2','--zcmp','18','--genmipmap','--assign_oetf','srgb','--assign_primaries','bt709',str(ktx),str(png)],check=True)
        textures[str(size)]={'path':f'assets/aircraft/liveries/{key}/v{revision}/{ktx.name}','sha256':hashlib.sha256(ktx.read_bytes()).hexdigest(),'bytes':ktx.stat().st_size,'width':size,'height':size}
    return {'revision':revision,'textures':textures}


def publish(model, out, updates):
    source=ROOT/f'game/src/aircraft/{model}-livery-manifest.json'
    manifest=json.loads(source.read_text())
    for key,version in updates.items():
        entry=manifest['liveries'][key]
        revision=version['revision']
        if revision==2 and 'versions' not in entry:
            entry={**({'name':entry['name']} if 'name' in entry else {}),
                   'revision':2,'versions':{'1':entry}}
            manifest['revision']=2
            manifest['liveries'][key]=entry
        if 'versions' in entry:
            entry['versions'][str(revision)]=version
        else:
            manifest['liveries'][key]=version
    data=json.dumps(manifest,indent=2)+'\n'
    (out/f'{model}-manifest.json').write_text(data)
    if out.resolve()==OUTPUT.resolve():
        source.write_text(data)

def build_v2(args,model):
    layout=json.loads((ROOT/f'ops/assets/aircraft/{model}-uv1.json').read_text())
    key='yunji-'+model
    parts=[rect(0,0,2048,2048,PEARL)]
    for side in ('left','right'):
        parts.extend(cloudline(layout,side))
    publish(model,args.output_dir,{key:encode(args,key,2,parts)})

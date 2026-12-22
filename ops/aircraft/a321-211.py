"""CFM A321ceo derivative. Reuse the A320 family loft, wing and engine tools."""
import pathlib

# Like the A319, specialize the family template before export. Fail on drift.
template = pathlib.Path(__file__).with_name('a320.py')
source = template.read_text()
def replace(old, new):
    global source
    if old not in source:
        raise ValueError('Family template changed at '+old)
    source = source.replace(old, new)

def section(start, end, body):
    replace(source[source.index(start):source.index(end,source.index(start))], body)

replace('skyline-320-uv1','skyline-321-211-uv1')
replace('Livery paint a320-uv1','Livery paint a321-211-uv1')
# The definition owns the extended pressure shell. Move cockpit and tail as
# rigid assemblies, then lay out a continuous cabin with four full-height doors.
replace('for side in[-1,1]:\n for i in range(43):','''WINDSHIELD_PANES=[[(z-2.97,q) for z,q in pane] for pane in WINDSHIELD_PANES]
doors=[(-14.3,'Forward entry'),(-5.5,'Forward auxiliary entry'),(6.4,'Aft auxiliary entry'),(17.0,'Aft entry')]
for side in[-1,1]:
 for i in range(52):''')
section('  z=-11.0+i*.55','  p=rounded_rect(z,1.57','''  z=-13.42+i*.57
  if any(abs(z-d)<.65 for d,_ in doors):continue
''')
section(' for z,label in [(-11.6','  h=1.95',' for z,label in doors:\n')
replace('-15.05','-18.02')
replace('1.67,.62,-14.25','1.67,.62,-17.22')
replace('1.75,.61,-15.0','1.75,.61,-17.97')
section(' # Swept sharklet',' fence=empty','')
replace('# Stabilizers have','tail_start=set(BODY.children)\n# Stabilizers have')
replace('# Nacelles are','for obj in set(BODY.children)-tail_start:obj.location.y-=3.97\n# Nacelles are')
replace('2.04,20.84','2.04,24.81')
replace('2.04,21.04','2.04,25.01')
replace('side*3.0,-.5,2.5','side*4.195,-.5,2.5')
replace('side*2.6,-2.15,2.5','side*3.795,-2.18,2.5')
replace('.65,.35,wheels','.62,.35,wheels')
replace(' def bay_skin(x,z,offset):',' def bay_skin(x,z,offset):\n  x+=1.195')
replace('pivot=(0,-.45,-11.5)','pivot=(0,-.45,-13.6)')
replace('side*.34,-.88,-11.7','side*.34,-.88,-13.8')
# Publish a texture-free model. Review the encoded atlas in the game viewer.
section('# Bind external paint','tris=sum','bpy.context.view_layer.update();')
section("'dimensionsM':{","'originalAsset'", "'dimensionsM':DEFINITION['authoring']['dimensionsM'],'contacts':DEFINITION['geometry']['contacts'],")
exec(compile(source,str(template),'exec'),globals())

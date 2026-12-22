"""Rebuild from the two local Mapzen Skadi archives (east then west)."""
import gzip, hashlib, json, math, sys
from pathlib import Path

root = Path(__file__).resolve().parents[4]
assets = root / 'public/assets/history/ural178'
d = json.loads((assets/'uubw-2019-v2.json').read_bytes())
d.update(airportId='ural178-2019-v3', layoutId='uubw/2019-v3', revision=3)
r = d['runways'][0]
a, b = r['ends']
sin, cos = math.sin(math.radians(r['trueHeading'])), math.cos(math.radians(r['trueHeading']))
def geo(x,s):
    return (a['longitude'] + (s+x*cos/sin)*(b['longitude']-a['longitude'])/4600,
            a['latitude'] + (s-x*sin/cos)*(b['latitude']-a['latitude'])/4600)

# Sample one archive at a time. Store MSL decimetres, row order increasing station.
def posts():
    for s in range(-35000,35001,250):
        for x in range(-35000,35001,250):
            yield geo(x,s)
grid = [None]*281**2
for degree,path,digest in zip([38,37],sys.argv[1:],[
 '86f0a69907109e5223879a3e20a6858c11afaf47beb56ab895d863e69dfecddf',
 '63c6093906e5a4a40f113b1c31fb3d3acb7734abae0034f03f7e7d70d8688aba']):
    with open(path,'rb') as f:
        assert hashlib.file_digest(f,'sha256').hexdigest()==digest
    with gzip.open(path) as f:
        tile=f.read()
    assert len(tile)==3601**2*2
    def sample(lon,lat):
        x,y=(lon-degree)*3600,(56-lat)*3600
        def at(i,j):
            k=2*(3601*(int(y)+j)+int(x)+i)
            h=int.from_bytes(tile[k:k+2],'big',signed=True)
            assert 0<h<500
            return h*(1-abs(i-x%1))*(1-abs(j-y%1))
        return round(sum(at(i,j) for i in range(2) for j in range(2))*10)
    for i,(lon,lat) in enumerate(posts()):
        if degree<=lon<degree+1:
            grid[i]=sample(lon,lat)
    if degree==38:
        print('Raw MSL', [sample(*p)/10 for p in [geo(0,0),geo(0,4600),d['impact'],d['stop']]])
    del tile
assert None not in grid
d['region']={'step':250,'radius':35000,'dm':grid}
# Digitised in the TCI frame. The cloud over the far third interrupts the parallel.
d['exits']=[220,1320,2280,3330,4390]
d['pavements']=[
 [0,-760,0,0,63],[0,4600,0,4675,60],[230,220,230,3330,34],
 *[[35,s,245,s,32] for s in d['exits']], [230,4390,350,4390,38],
 [-20,-600,-1880,1430,72],[-1800,1260,-1330,-110,42],[-1330,-110,-180,-550,40],
 [-1320,-130,-35,110,37],[-1450,270,-930,380,26],[-1260,-100,-350,-440,112],
 [-1740,870,-1450,15,145],[-1950,1210,-1770,1380,220],
 [-960,540,-330,-80,86],[-650,100,-660,410,95],
 [230,210,700,210,52],[310,-160,310,420,142],[420,60,420,360,90],
 [370,340,370,640,70],[330,4140,330,4420,70],[70,0,70,300,46]]
d['roads'] = d['roads'][1:]+[
 [650,480,650,-370,12],[650,-370,650,-447,12],[650,-812,650,-1510,12],
 [650,-300,1180,-380,10],[1180,-380,1720,350,9],[1720,350,1210,980,9],
 [1170,20,910,480,8],[910,480,650,480,8],[650,480,520,1730,8],
 [-2000,1280,-2570,460,11],[-2570,460,-3470,1340,11],[-3470,1340,-3050,3590,11],
 [-3050,3590,-3840,5100,10],[-3840,5100,-2730,5790,10],
 [-2840,3450,-2480,2460,8],[-2480,2460,-1900,2530,8],
 [-3100,3850,-3450,6640,9],[-3450,6640,-2460,6640,9],
 [-1050,8040,-2350,8750,5],[-2350,8750,-3100,8610,5],
 [420,5210,410,7740,5],[410,7740,265,7980,5],
 [3600,-1500,3660,2160,20],[3660,2160,4040,5930,20],[4040,5930,4420,8550,20],
 [3010,1310,2540,3780,10],[2540,3780,2320,7270,10],[2320,7270,3010,7990,8],
 [1350,9890,1970,10650,8],[1970,10650,1820,12120,9]]
d['bridge']=[650,-812,-447,14,7]
d['buildings']=[p for p in d['buildings'] if p[0] not in
 ['terminal','terminal-wing','cargo','services','warehouse','rail','utility','workshop','lab-3','lab-4','hangar-north','hangar-annex','fire']]
d['buildings'] += [
 ['terminal',450,-118,108,171,16],['terminal-wing',535,-95,60,112,11],
 ['rail',601,-105,26,275,7],['cargo',570,75,145,80,14],['services',555,350,115,87,9],
 ['depot',770,25,118,85,11],['hangar-f',850,285,165,100,18],
 ['hangar-g',1000,110,145,90,17],['hangar-h',1030,322,121,105,15],
 ['workshop',760,405,120,60,8],['warehouse',502,530,140,70,11],
 ['fire',404,4210,52,82,10],['lab-5',-1820,970,105,110,14],
 ['hangar-i',-2170,1140,134,190,20],['hangar-j',-2210,1360,138,148,22],
 ['lab-6',-865,-642,150,60,15],['lab-7',-532,-770,180,88,16],
 ['hangar-k',-725,503,92,128,15],['workshop-east',-570,421,114,97,11]]
d['belts'] += [[-270,480,-340,1240,4],[-480,4500,-320,5340,3],[-2480,1180,-2950,2360,6],
 [-2010,4760,-2710,5230,4],[1250,1750,1420,2460,3],[2070,4070,1240,4900,5],
 [1320,5640,1700,7350,3],[-3200,8900,-2600,9350,3],[360,9240,700,9910,2]]
# Estimate additional residential roofs from local brightness maxima in settled areas.
pixels=(assets/'floodplain-v2.bin').read_bytes()
def roof(x,s):
    i=3*pixels[768+((s+3000)//10)*1400+(x+7000)//10]
    r,g,b=pixels[i:i+3]
    return r+g+b if g-r<14 and b>80 else 0
d['settlements']=[]
for x0,s0,w,h in [(-4600,2600,3700,2600),(-4400,5200,1700,1750),(-4750,-1800,2000,4200),
                  (790,-330,950,1410),(1200,1740,480,1950),(2510,4600,800,2650),
                  (2700,-1370,760,2150),(1560,10200,900,1780),(3400,6000,1400,1720)]:
    for x in range(x0,x0+w,50):
        for s in range(s0,s0+h,50):
            score,u,v=max((roof(x+i,s+j),x+i,s+j) for i in range(0,40,10) for j in range(0,40,10))
            if score<407 or (u<1700 and -200<v<520 and u>0): continue
            n=len(d['buildings'])
            d['buildings'].append(['house-'+str(n),u,v,12+n%8,11+n%5,5+n%6])
payload=json.dumps(d,separators=(',',':')).replace('],[','],\n[').encode()
name='uubw-2019-v3.json'
(assets/name).write_bytes(payload)
manifest=dict(id=d['airportId'],airportId=d['airportId'],layoutId=d['layoutId'],levelId='history-ural178',
 path='assets/history/ural178/'+name,bytes=len(payload),sha256=hashlib.sha256(payload).hexdigest())
(root/'game/src/history/ural178/manifest-v3.json').write_text(json.dumps(manifest,indent=2)+'\n')
print(len(d['buildings']),len(payload))

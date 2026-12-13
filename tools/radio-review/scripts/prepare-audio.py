"""Prepare the fixed review pack from the local game's approved source assets.
Only authoring uses the game checkout/optional ASR cache; the Site is standalone.
"""
import array,difflib,hashlib,json,math,pathlib,re,subprocess,sys
ROOT=pathlib.Path(__file__).resolve().parents[1]
GAME=ROOT.parents[1]
if len(sys.argv)>1 and pathlib.Path(sys.argv[1]).resolve()!=GAME:
 raise SystemExit('Run the audio preparation script from the target checkout')
sys.path.insert(0,str(GAME/'ops'))
from qa_sources import read_review_input
catalogue=json.loads((GAME/'game/src/comms/phrase-catalogue.json').read_text())
reports=read_review_input('review.json') or []
reasons={(r['language'],r['actor'],r['clip']):r.get('reason') for r in reports}
names={'training':'海岸训练','daxing':'北京大兴','ground':'大兴地面','xiaoshan':'杭州萧山','kansai':'大阪关西','changi':'新加坡樟宜','lax':'洛杉矶','lga':'拉瓜迪亚','airline':'航线通话','pudong':'上海浦东','hongqiao':'上海虹桥','shuangliu':'成都双流'}
runways={'training':('27','二七','two seven'),'daxing':('17L','一七左','one seven left'),'ground':('17L','一七左','one seven left'),'xiaoshan':('07','零七','zero seven'),'kansai':('06R','零六右','zero six right'),'changi':('02L','零二左','zero two left'),'lax':('25R','二五右','two five right'),'lga':('04','零四','zero four'),'shuangliu':('02R','零二右','zero two right'),'pudong':('17R','一七右','one seven right'),'hongqiao':('18R','一八右','one eight right')}
def digest(data):return hashlib.sha256(data).hexdigest()
def norm(text):return ''.join(c for c in text.lower().replace('两','二').replace('〇','零') if c.isalnum())
def energy_snap(samples,frame,span=600):
 a=max(0,frame-span);b=min(len(samples)-120,frame+span)
 if b<=a:return frame
 return min(range(a,b,24),key=lambda f:sum(v*v for v in samples[f:f+120]))+60
items=[]
(ROOT/'audio').mkdir(exist_ok=True);(ROOT/'data').mkdir(exist_ok=True)
for key,p in catalogue['clips'].items():
 if len(p['parts'])>1:continue
 ident=digest(key.encode())[:20];source=p['source'] if not p['parts'] else catalogue['phrases'][p['parts'][0]]
 path=GAME/'public'/source['file'];original=path.read_bytes();assert digest(original)==source['sha256']
 raw=subprocess.check_output(['ffmpeg','-v','error','-nostdin','-i',str(path),'-ar','24000','-ac','1','-f','s16le','-'])
 samples=array.array('h');samples.frombytes(raw)
 if sys.byteorder!='little':samples.byteswap()
 frames=len(samples);duration=frames/24000
 flac=ROOT/'audio'/(ident+'.flac')
 subprocess.run(['ffmpeg','-v','error','-nostdin','-y','-f','s16le','-ar','24000','-ac','1','-i','pipe:0','-map_metadata','-1','-c:a','flac','-compression_level','8',str(flac)],input=raw,check=True)
 words=[]
 for model in ['base','tiny']:
  candidate=read_review_input(p['source']['sha256']+'-'+model+'-alignment.json')
  if candidate is not None:words=candidate;break
 texts=[v.strip() for v in re.findall(r'[^，。！？,.;!?]+[，。！？,.;!?]*\s*',p['text']) if v.strip()]
 actual='';times=[]
 for w in words:
  for char in norm(w['text']):actual+=char;times.append((w['start'],w['end']))
 target=norm(p['text']);mapping={a+i:b+i for a,b,n in difflib.SequenceMatcher(None,target,actual,autojunk=False).get_matching_blocks() for i in range(n)}
 boundaries=[0];offset=0
 for text in texts[:-1]:
  offset+=len(norm(text));before=max((i for i in mapping if i<offset),default=-1);after=min((i for i in mapping if i>=offset),default=len(target))
  guess=duration*offset/max(1,len(target))
  if before>=0 and after<len(target) and offset-before<=3 and after-offset<=3:
   guess=(times[mapping[before]][1]+times[mapping[after]][0])/2
  frame=energy_snap(samples,round(guess*24000));frame=max(boundaries[-1]+960,min(frames-(len(texts)-len(boundaries))*960,frame));boundaries.append(frame)
 boundaries.append(frames)
 segments=[{'startFrame':boundaries[i],'endFrame':boundaries[i+1],'text':text,'intonation':'end' if re.search(r'[。！？.!?]$',text) else 'continue','tag':'callsign' if '云际三二零' in text or 'Skyline three two zero' in text else 'phrase'} for i,text in enumerate(texts)]
 waveform=[];bins=min(1600,frames)
 for i in range(bins):
  block=samples[i*frames//bins:(i+1)*frames//bins];waveform.append([round(min(block)/32768,4),round(max(block)/32768,4)])
 rw=runways.get(p['group']);spoken=rw[1] if rw and p['language']=='zh' else rw[2] if rw else None
 runway=rw[0] if spoken and norm(spoken) in norm(p['text']) else None
 items.append({'id':ident,'clipKey':key,'clip':key.split(':',2)[2],'group':p['group'],'airport':names[p['group']],'language':p['language'],'actor':p['actor'],'voice':'晓晓' if p['actor']=='xiaoxiao' else p['actor'].upper() if len(p['actor'])==1 else p['actor'].title(),'role':p['role'],'text':p['text'],'reason':reasons.get((p['language'],p['actor'],key.split(':',2)[2]),'single whole phrase'),'runway':runway,'runwaySpeech':spoken if runway else None,'callsign':'云际三二零' if p['language']=='zh' else 'Skyline three two zero','source':{'file':source['file'],'sha256':source['sha256'],'catalogueSourceSHA256':p['source']['sha256']},'audio':'/audio/'+ident+'.flac','audioSHA256':digest(flac.read_bytes()),'sampleRate':24000,'frames':frames,'duration':duration,'pcmSHA256':digest(raw),'waveform':waveform,'initialSegments':segments,'asrWords':words,'suggestedGapMs':90 if p['language']=='zh' else 70})
items.sort(key=lambda p:(0 if p['group'] in ['pudong','hongqiao','shuangliu'] else 1 if p['runway'] and p['group']!='training' else 2 if p['runway'] else 3,p['group'],p['clipKey']))
version=digest(json.dumps([(p['clipKey'],p['source']['sha256'],p['pcmSHA256'])for p in items],separators=(',',':')).encode())[:24]
pack={'schema':1,'version':version,'catalogueFingerprint':catalogue['fingerprint'],'sampleRate':24000,'items':items}
(ROOT/'data/queue.json').write_text(json.dumps(pack,ensure_ascii=False,separators=(',',':'))+'\n')
print('Prepared',len(items),'recordings;',sum((ROOT/'audio'/(p['id']+'.flac')).stat().st_size for p in items),'lossless audio bytes; dataset',version)

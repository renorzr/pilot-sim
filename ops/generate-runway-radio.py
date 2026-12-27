"""Bounded complete phrase generation, same cast, free Fish only; resumable."""
from qa_sources import batch_path
import os,sys,asyncio,concurrent.futures,hashlib,json,pathlib,subprocess,time,urllib.request,urllib.error,wave,threading,array,math
import edge_tts
from fish_credentials import load_fish_credential
ROOT=pathlib.Path(__file__).resolve().parents[1]
training='--training' in sys.argv
flight=training or '--flight' in sys.argv
WORK=ROOT/'game/qa/flight/voice' if flight else batch_path(os.environ.get('PILOT_RUNWAY_RADIO_WORK') or 'runway-radio/voice')
WORK.mkdir(parents=True,exist_ok=True)
OUT=ROOT/'public'/('assets/radio/runway-phrases/training' if training else 'assets/radio/runway-phrases/v1');OUT.mkdir(parents=True,exist_ok=True)
default_plan=WORK.parent/'training.json' if training else ROOT/'ops/assets/runway-radio/requests.json'
plan=json.loads(pathlib.Path(os.environ.get('PILOT_RUNWAY_RADIO_PLAN',default_plan)).read_text())
cast=json.loads((ROOT/'game/src/comms/pilot-voices.json').read_text())['voices'];key=load_fish_credential(required='--edge-only' not in sys.argv);MODEL='s2.1-pro-free';retry_plain='--retry-plain'in sys.argv;repair='--repair-failed'in sys.argv or retry_plain;lock=threading.Lock();completed=0
edges={'xiaoxiao':{'voice':'zh-CN-XiaoxiaoNeural','rate':'+24%','pitch':'-12Hz'},'guy':{'voice':'en-US-GuyNeural','rate':'+24%','pitch':'-10Hz'},'aria':{'voice':'en-US-AriaNeural','rate':'+22%','pitch':'-6Hz'}}
if flight:
 for lang,roles in json.loads((ROOT/'game/src/failure/cast.json').read_text()).items():
  edges['field-'+lang]={k:v for k,v in roles['field'].items() if k!='id'}
def digest(x):return hashlib.sha256(x).hexdigest()
signals=json.loads((ROOT/'ops/assets/pilot-voices/manifest.json').read_text())
def declaration(actor,signal):
 if actor=='guy':
  # Same English pilot as the report. Repeat one complete unit exactly three times.
  unit=WORK/(signal+'.mp3')
  with lock:
   if not unit.exists():
    asyncio.run(edge_tts.Communicate('Mayday.' if signal=='mayday' else 'Pan pan.',**edges[actor]).save(str(unit)))
  filters='loudnorm=I=-18:TP=-2:LRA=7,silenceremove=start_periods=1:start_duration=0.03:start_threshold=-45dB:start_silence=0.025,areverse,silenceremove=start_periods=1:start_duration=0.03:start_threshold=-45dB:start_silence=0.04,areverse'
 else:
  spec=signals[actor]['signals'][signal]
  unit=ROOT/'ops/assets/pilot-voices'/spec['file']
  assert spec['groups']==3 and digest(unit.read_bytes())==spec['sha256']
  filters='loudnorm=I=-18:TP=-2:LRA=7'
 pcm=subprocess.check_output(['ffmpeg','-v','error','-nostdin','-i',str(unit),'-af',filters,'-ar','24000','-ac','1','-f','s16le','-'])
 if actor=='guy':pcm=bytes(80*48).join([pcm]*3)
 return pcm+bytes(120*48)

def generate(item):
 global completed
 spoken=item['spokenText']
 request_text=item['input']
 if training and item['intonation']=='continue':
  if repair:request_text+='… '
  request_text+=('继续进近。' if item['language']=='zh' else ' continue approach.')
 prefix=b''
 for label,signal in [('MAYDAY, MAYDAY, MAYDAY.','mayday'),('PAN PAN, PAN PAN, PAN PAN.','pan')]:
  if request_text.startswith(label):
   prefix=declaration(item['actor'],signal)
   request_text=request_text[len(label):].strip()
 # Voice H can read a runway direction prompt aloud. Use the audited plain format.
 plain=training or retry_plain or (item['actor']=='h' and item['text'].startswith('跑道'))
 fingerprint=digest(json.dumps([item,request_text,digest(prefix),plain,repair,edges.get(item['actor']) or [MODEL,cast[item['actor']]['referenceId']]],sort_keys=True).encode())
 meta=WORK/(item['id']+'.json')
 if meta.exists()and not repair:
  data=json.loads(meta.read_text());p=ROOT/'public'/data['file']
  if data.get('requestHash')==fingerprint and p.exists()and digest(p.read_bytes())==data['sha256']:return(item['id'],data)
 actor=item['actor'];raw=WORK/(fingerprint+('.plain2'if retry_plain else'.plain'if repair else'')+'.mp3')
 if not raw.exists():
  if actor in edges:
   async def edge():await edge_tts.Communicate(request_text,**edges[actor]).save(str(raw.with_suffix('.partial.mp3')))
   for attempt in range(3):
    try:asyncio.run(edge());raw.with_suffix('.partial.mp3').replace(raw);break
    except Exception:
     if attempt==2:raise RuntimeError('Edge generation failed: '+actor)from None
     time.sleep(2**attempt)
  else:
   role='飞行员复诵'if item['role']=='pilot'else'管制员指令'
   payload={'text':request_text if (repair or plain) else f'[严肃克制，快速清晰的航空无线电{role}，跑道号码逐位读，不要播音腔]'+request_text,'reference_id':cast[actor]['referenceId'],'format':'mp3','sample_rate':44100,'mp3_bitrate':128,'temperature':.45 if plain else .3,'top_p':.7,'prosody':{'speed':1.0 if training else 1.08 if plain else 1.16,'volume':0,'normalize_loudness':True}}
   body=json.dumps(payload,ensure_ascii=False).encode()
   for attempt in range(4):
    try:
     request=urllib.request.Request('https://api.fish.audio/v1/tts',data=body,headers={'Authorization':'Bearer '+key,'Content-Type':'application/json','model':MODEL})
     with urllib.request.urlopen(request,timeout=50)as response:
      audio=response.read(8*1024*1024)
      if 'json'in response.headers.get('content-type','')or len(audio)<1000:raise RuntimeError('No usable audio')
     raw.with_suffix('.partial.mp3').write_bytes(audio);raw.with_suffix('.partial.mp3').replace(raw);break
    except urllib.error.HTTPError as error:
     if error.code not in[429,500,502,503,504]or attempt==3:raise RuntimeError(f'Free Fish synthesis HTTP {error.code} ({actor})')from None
     time.sleep(min(8,2**attempt))
    except Exception:
     if attempt==3:raise RuntimeError('Free Fish generation failed: '+actor)from None
     time.sleep(min(8,2**attempt))
 pcm=subprocess.check_output(['ffmpeg','-v','error','-nostdin','-i',str(raw),'-af','loudnorm=I=-18:TP=-2:LRA=7','-ar','24000','-ac','1','-f','s16le','-'])
 samples=array.array('h',pcm);assert len(samples)>4800,'Suspiciously short whole phrase'
 if training:
  from training_radio import trim_take
  samples=trim_take(samples,item)
  pcm=samples.tobytes()
 # Preserve complete words and their decay. Only remove near-silent outer padding.
 active=[i for i in range(0,len(samples),120)if max((abs(n)for n in samples[i:i+120]),default=0)>50]
 assert active,'Silent phrase';a=max(0,active[0]-1200);b=min(len(samples),active[-1]+2520);pcm=prefix+pcm[a*2:b*2];samples=array.array('h',pcm)
 target=OUT/(item['id']+'.tmp.wav')
 with wave.open(str(target),'wb')as f:f.setnchannels(1);f.setsampwidth(2);f.setframerate(24000);f.writeframes(pcm)
 sha=digest(target.read_bytes());file=(OUT/f'{item["id"]}-{sha[:12]}.wav').relative_to(ROOT/'public').as_posix();target.replace(ROOT/'public'/file)
 data={'file':file,'sha256':sha,'text':item['text'],'language':item['language'],'actor':actor,'role':item['role'],'intonation':item['intonation'],'requestHash':fingerprint,'spokenText':spoken,'frames':len(samples),'bytes':len(pcm)+44,'duration':len(samples)/24000,'peak':max(abs(n)for n in samples)/32768,'rms':math.sqrt(sum((n/32768)**2 for n in samples)/len(samples)),'source':{'file':file,'sha256':sha,'kind':'complete-generated-phrase','serviceModel':'edge-tts'if actor in edges else MODEL,'referenceId':edges[actor]['voice']if actor in edges else cast[actor]['referenceId'],'generationMode':'plain-text-retry2'if plain else'plain-text'if repair else'directed','rawSHA256':digest(raw.read_bytes()),'start':0,'end':len(samples)/24000}}
 if prefix:data['source']['signal']={'groups':3,'sha256':digest(prefix),'frames':len(prefix)//2}
 meta.write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n')
 with lock:
  completed+=1
  if completed%20==0:print('Generated',completed,'/',len(plan['requests']),flush=True)
 return(item['id'],data)
jobs=[job for job in plan['requests'] if not job.get('cut')]
if flight and not repair:
 previous=ROOT/('game/src/comms/training-voices.json' if training else 'game/src/comms/flight-voices.json')
 if previous.exists():
  recorded=json.loads(previous.read_text())['phrases']
  jobs=[job for job in jobs if job['id'] not in recorded]
if '--edge-only' in sys.argv:jobs=[item for item in jobs if item['actor'] in edges]
if flight or '--cloudline' in sys.argv:
 def record(item):
  try:generate(item)
  except Exception as e:print('Failed',item['id'],type(e).__name__,str(e) if isinstance(e,RuntimeError) else '',flush=True);return False
  return True
 with concurrent.futures.ThreadPoolExecutor(2 if training else 4)as fish,concurrent.futures.ThreadPoolExecutor(4)as edge:
  tasks=[(edge if item['actor'] in edges else fish).submit(record,item)for item in jobs]
  sys.exit(0 if all(t.result() for t in tasks)else 1)
if repair:
 audit_file=batch_path(os.environ.get('PILOT_RUNWAY_RADIO_AUDIT') or 'runway-radio/voice-audit.json', file=True);audit=json.loads(audit_file.read_text())if audit_file.exists()else{}
 jobs=[i for i in jobs if i['actor']not in edges and (WORK/(i['id']+'.json')).exists() and (lambda p:p['source'].get('generationMode')!=('plain-text-retry2'if retry_plain else'plain-text')and(i['id']in audit and not audit[i['id']]['passed']or i['text'].startswith('跑道')and p['duration']>2.8))(json.loads((WORK/(i['id']+'.json')).read_text()))]
 print('Regenerating',len(jobs),'uncertain complete phrases with exact plain text',flush=True)
with concurrent.futures.ThreadPoolExecutor(max_workers=4)as pool:dict(pool.map(generate,jobs))
generated={i['id']:json.loads((WORK/(i['id']+'.json')).read_text())for i in plan['requests']}
result={'schema':1,'phrases':{**plan['reused'],**generated},'labels':plan['labels'],'instructions':plan['instructions'],'texts':plan['texts']}
pathlib.Path(os.environ.get('PILOT_RUNWAY_RADIO_PHRASES',str(ROOT/'ops/assets/runway-radio/phrases.json'))).write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n')
print('Complete runway phrase bank:',len(generated),'new whole takes; no digit splicing.',flush=True)

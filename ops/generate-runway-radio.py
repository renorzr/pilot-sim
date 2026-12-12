"""Bounded complete phrase generation, same cast, free Fish only; resumable."""
import os,sys,asyncio,concurrent.futures,hashlib,json,pathlib,subprocess,time,urllib.request,urllib.error,wave,threading,array,math
import edge_tts
from fish_credentials import load_fish_credential
ROOT=pathlib.Path(__file__).resolve().parents[1];WORK=pathlib.Path(os.environ.get('PILOT_RUNWAY_RADIO_WORK',str(ROOT/'qa/multi-runway-20261203/voice')));WORK.mkdir(parents=True,exist_ok=True)
OUT=ROOT/'public/assets/radio/runway-phrases/v1';OUT.mkdir(parents=True,exist_ok=True)
plan=json.loads((pathlib.Path(os.environ.get('PILOT_RUNWAY_RADIO_PLAN',str(ROOT/'ops/assets/runway-radio/requests.json')))).read_text());cast=json.loads((ROOT/'game/src/comms/pilot-voices.json').read_text())['voices'];key=load_fish_credential(required=True);MODEL='s2.1-pro-free';retry_plain='--retry-plain'in sys.argv;repair='--repair-failed'in sys.argv or retry_plain;lock=threading.Lock();completed=0
edges={'xiaoxiao':{'voice':'zh-CN-XiaoxiaoNeural','rate':'+24%','pitch':'-12Hz'},'guy':{'voice':'en-US-GuyNeural','rate':'+24%','pitch':'-10Hz'},'aria':{'voice':'en-US-AriaNeural','rate':'+22%','pitch':'-6Hz'}}
def digest(x):return hashlib.sha256(x).hexdigest()
def generate(item):
 global completed
 meta=WORK/(item['id']+'.json')
 if meta.exists()and not repair:
  data=json.loads(meta.read_text());p=ROOT/'public'/data['file']
  if p.exists()and digest(p.read_bytes())==data['sha256']:return(item['id'],data)
 actor=item['actor'];raw=WORK/(item['id']+('.plain2'if retry_plain else'.plain'if repair else'')+'.mp3')
 if not raw.exists():
  if actor in edges:
   async def edge():await edge_tts.Communicate(item['text'],**edges[actor]).save(str(raw.with_suffix('.partial.mp3')))
   for attempt in range(3):
    try:asyncio.run(edge());raw.with_suffix('.partial.mp3').replace(raw);break
    except Exception:
     if attempt==2:raise RuntimeError('Edge generation failed: '+actor)from None
     time.sleep(2**attempt)
  else:
   role='飞行员复诵'if item['role']=='pilot'else'管制员指令'
   payload={'text':item['text']if repair else f'[严肃克制，快速清晰的航空无线电{role}，跑道号码逐位读，不要播音腔]'+item['text'],'reference_id':cast[actor]['referenceId'],'format':'mp3','sample_rate':44100,'mp3_bitrate':128,'temperature':.45 if retry_plain else .3,'top_p':.7,'prosody':{'speed':1.08 if retry_plain else 1.16,'volume':0,'normalize_loudness':True}}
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
 # Preserve complete words and their decay. Only remove near-silent outer padding.
 active=[i for i in range(0,len(samples),120)if max((abs(n)for n in samples[i:i+120]),default=0)>50]
 assert active,'Silent phrase';a=max(0,active[0]-1200);b=min(len(samples),active[-1]+2520);pcm=pcm[a*2:b*2];samples=array.array('h',pcm)
 target=OUT/(item['id']+'.tmp.wav')
 with wave.open(str(target),'wb')as f:f.setnchannels(1);f.setsampwidth(2);f.setframerate(24000);f.writeframes(pcm)
 sha=digest(target.read_bytes());file=f'assets/radio/runway-phrases/v1/{item["id"]}-{sha[:12]}.wav';target.replace(ROOT/'public'/file)
 data={'file':file,'sha256':sha,'text':item['text'],'language':item['language'],'actor':actor,'role':item['role'],'intonation':'end','frames':len(samples),'bytes':len(pcm)+44,'duration':len(samples)/24000,'peak':max(abs(n)for n in samples)/32768,'rms':math.sqrt(sum((n/32768)**2 for n in samples)/len(samples)),'source':{'file':file,'sha256':sha,'kind':'complete-generated-phrase','serviceModel':'edge-tts'if actor in edges else MODEL,'referenceId':edges[actor]['voice']if actor in edges else cast[actor]['referenceId'],'generationMode':'plain-text-retry2'if retry_plain else'plain-text'if repair else'directed','rawSHA256':digest(raw.read_bytes()),'start':0,'end':len(samples)/24000}}
 meta.write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n')
 with lock:
  completed+=1
  if completed%20==0:print('Generated',completed,'/',len(plan['requests']),flush=True)
 return(item['id'],data)
jobs=plan['requests']
if repair:
 audit_file=pathlib.Path(os.environ.get('PILOT_RUNWAY_RADIO_AUDIT',str(ROOT/'qa/multi-runway-20261203/voice-audit.json')));audit=json.loads(audit_file.read_text())if audit_file.exists()else{}
 jobs=[i for i in jobs if i['actor']not in edges and (WORK/(i['id']+'.json')).exists() and (lambda p:p['source'].get('generationMode')!=('plain-text-retry2'if retry_plain else'plain-text')and(i['id']in audit and not audit[i['id']]['passed']or i['text'].startswith('跑道')and p['duration']>2.8))(json.loads((WORK/(i['id']+'.json')).read_text()))]
 print('Regenerating',len(jobs),'uncertain complete phrases with exact plain text',flush=True)
with concurrent.futures.ThreadPoolExecutor(max_workers=4)as pool:dict(pool.map(generate,jobs))
generated={i['id']:json.loads((WORK/(i['id']+'.json')).read_text())for i in plan['requests']}
result={'schema':1,'phrases':{**plan['reused'],**generated},'labels':plan['labels'],'instructions':plan['instructions'],'texts':plan['texts']}
pathlib.Path(os.environ.get('PILOT_RUNWAY_RADIO_PHRASES',str(ROOT/'ops/assets/runway-radio/phrases.json'))).write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n')
print('Complete runway phrase bank:',len(generated),'new whole takes; no digit splicing.',flush=True)

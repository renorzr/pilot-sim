"""Generate only the three human-rejected takes, on the approved free Fish model.
The output is a new review round; nothing is automatically approved or shipped.
"""
from qa_sources import batch_path
import array,hashlib,json,math,pathlib,re,subprocess,time,urllib.request,urllib.error,wave
from radio_pronunciation import reading
from fish_credentials import load_fish_credential
ROOT=pathlib.Path(__file__).resolve().parents[1]
STAGE=batch_path('radio-review-production-20261203/retakes')
MODEL='s2.1-pro-free';RATE=24000
snapshot=json.loads((ROOT/'ops/assets/radio-reviewed/round-1.json').read_text())
cast=json.loads((ROOT/'game/src/comms/pilot-voices.json').read_text())['voices']
key=load_fish_credential(required=True)
def sha(data):return hashlib.sha256(data).hexdigest()
def norm(s):return ''.join(c for c in s.lower().replace('两','二').replace('〇','零')if c.isalnum())
def encode_pcm(raw,target):
 with wave.open(str(target),'wb')as f:f.setnchannels(1);f.setsampwidth(2);f.setframerate(RATE);f.writeframes(raw)
def snap(samples,frame):
 lo=max(120,frame-1440);hi=min(len(samples)-120,frame+1440)
 if hi<=lo:return frame
 return min(range(lo,hi,24),key=lambda x:sum(v*v for v in samples[x-120:x+120]))
items=[]
for entry in snapshot['items']:
 if entry['review']['status']!='needs-record':continue
 original=entry['item'];actor=original['actor'];text=original['text']
 direction='[严肃克制，干练自然的航空无线电通话，快速清晰，完整读出全部文字，不要播音腔]'
 payload={'text':direction+reading(text,original['language'])[1],'reference_id':cast[actor]['referenceId'],'format':'mp3','sample_rate':44100,'mp3_bitrate':128,'temperature':.3 if actor=='j'else .5,'top_p':.7,'prosody':{'speed':1.16,'volume':0,'normalize_loudness':True}}
 request_id=sha(json.dumps({'model':MODEL,'payload':payload},ensure_ascii=False,sort_keys=True).encode())
 raw_path=STAGE/(request_id+'.mp3')
 if not raw_path.exists():
  body=json.dumps(payload,ensure_ascii=False).encode()
  for attempt in range(3):
   try:
    request=urllib.request.Request('https://api.fish.audio/v1/tts',data=body,headers={'Authorization':'Bearer '+key,'Content-Type':'application/json','model':MODEL})
    with urllib.request.urlopen(request,timeout=50)as response:
     raw=response.read(8*1024*1024)
     if 'json'in response.headers.get('Content-Type','')or len(raw)<1000:raise ValueError('No usable audio returned')
    raw_path.with_suffix('.partial.mp3').write_bytes(raw);raw_path.with_suffix('.partial.mp3').replace(raw_path);break
   except urllib.error.HTTPError as error:
    if error.code not in [429,500,502,503,504]or attempt==2:raise RuntimeError(f'Free Fish synthesis HTTP {error.code} ({actor})')from None
    time.sleep(2**attempt)
   except Exception as error:
    if attempt==2:raise RuntimeError(str(error).replace(key,'[redacted]'))from None
    time.sleep(2**attempt)
 raw=subprocess.check_output(['ffmpeg','-v','error','-i',str(raw_path),'-af','loudnorm=I=-18:TP=-2:LRA=7','-ar',str(RATE),'-ac','1','-f','s16le','-'])
 samples=array.array('h',raw);frames=len(samples);duration=frames/RATE
 if duration<1.5:raise ValueError('Replacement take suspiciously short: '+original['clipKey'])
 donor=STAGE/(request_id+'.wav');encode_pcm(raw,donor);source_sha=sha(donor.read_bytes())
 source_file=f'assets/radio/phrases/donors/retake-{actor}-{source_sha[:20]}.wav';target=ROOT/'public'/source_file;target.parent.mkdir(parents=True,exist_ok=True);target.write_bytes(donor.read_bytes())
 ident=sha((original['clipKey']+':retake:'+source_sha).encode())[:20]
 audio=f'/audio/retakes/{ident}.flac';flac=ROOT/'tools/radio-review'/audio.lstrip('/');flac.parent.mkdir(parents=True,exist_ok=True)
 subprocess.run(['ffmpeg','-v','error','-y','-i',str(donor),'-map_metadata','-1','-c:a','flac','-compression_level','8',str(flac)],check=True)
 segments_text=[m.strip()for m in re.findall(r'[^，。！？,.;!?]+[，。！？,.;!?]*\s*',text)if m.strip()]
 offsets=[];n=0;total=sum(len(norm(t))for t in segments_text)
 for t in segments_text[:-1]:n+=len(norm(t));offsets.append(n/total)
 cuts=[0]
 for idx,offset in enumerate(offsets):cuts.append(max(cuts[-1]+960,min(frames-(len(segments_text)-idx-1)*960,snap(samples,round(offset*frames)))))
 cuts.append(frames)
 segments=[{'startFrame':cuts[n],'endFrame':cuts[n+1],'text':t,'tag':'callsign'if norm(t)==norm(original['callsign'])else'phrase','intonation':'end'if re.search(r'[。.!?！？]$',t)else'continue'}for n,t in enumerate(segments_text)]
 peaks=[]
 for n in range(1600):
  block=samples[round(n*frames/1600):round((n+1)*frames/1600)]
  peaks.append([round(min(block,default=0)/32768,4),round(max(block,default=0)/32768,4)])
 item={**original,'id':ident,'reason':'retake after human review','replacesId':original['id'],'replacementReason':entry['review']['notes'],'round':'retakes','source':{'file':source_file,'sha256':source_sha,'provider':'Fish Audio','serviceModel':MODEL,'referenceId':cast[actor]['referenceId'],'requestSHA256':request_id},'audio':audio,'audioSHA256':sha(flac.read_bytes()),'pcmSHA256':sha(raw),'frames':frames,'duration':duration,'sampleRate':RATE,'waveform':peaks,'initialSegments':segments,'asrWords':[]}
 items.append(item);print('Prepared replacement',original['clipKey'],round(duration,3),'seconds',flush=True)
assert len(items)==3
version=sha(json.dumps([[i['clipKey'],i['source']['sha256'],i['pcmSHA256']]for i in items],separators=(',',':')).encode())[:24]
queue={'schema':1,'version':version,'catalogueFingerprint':json.loads((ROOT/'game/src/comms/phrase-catalogue.json').read_text())['fingerprint'],'sampleRate':RATE,'round':'retakes','title':'补录复听','items':items}
(ROOT/'tools/radio-review/data/retakes.json').write_text(json.dumps(queue,ensure_ascii=False,separators=(',',':'))+'\n')
manifest={**queue,'items':[{k:v for k,v in i.items()if k not in ['waveform','asrWords']}for i in items]}
(ROOT/'ops/assets/radio-reviewed/retakes.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+'\n')
print('Created separate 3-take review round:',version,flush=True)

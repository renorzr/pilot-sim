"""Original, fixed-cast CX780 reconstruction; Chinese uses approved Fish free actors."""
from qa_sources import batch_path
import argparse,asyncio,hashlib,json,pathlib,subprocess,urllib.request
import edge_tts
from radio_pronunciation import history_reading, reusable_take
from fish_credentials import load_fish_credential
ROOT=pathlib.Path(__file__).resolve().parents[1];STAGE=batch_path('cx780/speech')
SCRIPT=ROOT/'game/src/history/cx780/radio-script.json';MANIFEST=ROOT/'game/src/history/cx780/voice-assets.json'
CAST={'zh':{'pilot':'h','copilot':'g','fire':'j','tower':'e','cabin':'xiaoxiao'},'en':{'pilot':'guy','copilot':'andrew','fire':'christopher','tower':'aria','cabin':'jenny'}}
REF={'e':'41aafb356afe4d46925ab37fbb588c79','g':'0a86f2f473514783a93b37dad673613e','h':'09f2e5951ea543319af82e7d2219a92c','j':'048222d36be842f199ec8ac71993dce4'}
EDGE={'xiaoxiao':'zh-CN-XiaoxiaoNeural','guy':'en-US-GuyNeural','andrew':'en-US-AndrewNeural','christopher':'en-US-ChristopherNeural','aria':'en-US-AriaNeural','jenny':'en-US-JennyNeural'}
def digest(v):return hashlib.sha256(json.dumps(v,ensure_ascii=False,sort_keys=True).encode()).hexdigest()
def save(m):
 m['version']=digest(m['clips'])[:20];tmp=MANIFEST.with_suffix('.tmp');tmp.write_text(json.dumps(m,ensure_ascii=False,indent=2)+'\n');tmp.replace(MANIFEST)
STOP_CALLS={
 'controlled':('shutdown','rescue','evacuate'),
 'hot':('shutdown','hot-brakes','evacuate'),
 'fire':('shutdown','brake-fire','evacuate'),
}

def mix_stop_calls(clips,script):
 mixes={}
 for language,voices in clips.items():
  mixes[language]={}
  for outcome,keys in STOP_CALLS.items():
   args=[];filters=[];events=[];at=0
   for i,key in enumerate(keys):
    clip,line=voices[key],script[key]
    args+=['-i',str(ROOT/'public'/clip['path'])]
    radio='highpass=f=300,lowpass=f=3300,' if line['channel']=='vhf' else ''
    filters.append(f'[{i}:a]{radio}asetpts=PTS-STARTPTS,apad=whole_dur={clip["duration"]+.30}[v{i}]')
    events.append({'id':key,'at':round(at,3),'sourceSha256':clip['sha256'],'duration':clip['duration'],'voice':line['actor'],
                   'role':line['role'],'profile':line['channel'],'text':line[language]})
    at+=clip['duration']+.30
   filters.append(''.join(f'[v{i}]' for i in range(len(keys)))+f'concat=n={len(keys)}:v=0:a=1[a]')
   out=STAGE/f'{language}-{outcome}.mp3'
   subprocess.run(['ffmpeg','-nostdin','-v','error','-y',*args,'-filter_complex',';'.join(filters),
                   '-map','[a]','-ar','24000','-ac','1','-b:a','48k',str(out)],check=True)
   data=out.read_bytes();sha=hashlib.sha256(data).hexdigest()
   path=pathlib.Path('assets/history/cx780/speech')/language/f'stop-{outcome}-{sha[:16]}.mp3'
   (ROOT/'public'/path).write_bytes(data)
   duration=round(float(subprocess.check_output(['ffprobe','-v','error','-show_entries','format=duration',
                          '-of','default=noprint_wrappers=1:nokey=1',str(out)])),3)
   mixes[language][outcome]={'path':str(path),'sha256':sha,'bytes':len(data),'duration':duration,'events':events}
 (SCRIPT.parent/'stop-mixes.json').write_text(json.dumps(mixes,ensure_ascii=False,indent=2)+'\n')

async def main():
 parser=argparse.ArgumentParser();parser.add_argument('--language',choices=['zh','en','all'],default='all');parser.add_argument('--mayday-only',action='store_true');args=parser.parse_args();languages=['zh','en']if args.language=='all'else[args.language]
 credential=load_fish_credential(required='zh'in languages);script=json.loads(SCRIPT.read_text());m=json.loads(MANIFEST.read_text());sem=asyncio.Semaphore(2)
 async def job(lang,key,line):
  async with sem:
   actor=CAST[lang][line['actor']]
   standard,spoken=history_reading('cx780',key,lang,line[lang],line['channel'])
   profile={'voice':EDGE[actor],'rate':'+20%','pitch':'-8Hz'} if actor in EDGE else None
   payload={'text':'[serious] '+spoken,'reference_id':REF.get(actor),'format':'mp3','mp3_bitrate':128,'normalize':True,'latency':'normal','language':'zh-CN','temperature':.35,'top_p':.6,'prosody':{'speed':1.22,'volume':0,'normalize_loudness':True}}
   identity=digest({'standard':standard,'language':lang,'actor':actor,'text':spoken,'profile':profile,'payload':payload if not profile else None,'normalization':'loudnorm-18-v1'});raw=STAGE/(identity+'.raw.mp3');out=STAGE/(identity+'.mp3')
   if reusable_take(m['clips'][lang].get(key),identity,actor,line[lang],standard,spoken,profile['voice'] if profile else REF[actor]):return
   if not raw.exists():
    for attempt in range(4):
     try:
      if profile:await asyncio.wait_for(edge_tts.Communicate(spoken,**profile).save(str(raw)),60)
      else:
       if not credential:raise RuntimeError('Missing local Fish credential')
       def fish():
        req=urllib.request.Request('https://api.fish.audio/v1/tts',data=json.dumps(payload,ensure_ascii=False).encode(),headers={'Authorization':'Bearer '+credential,'Content-Type':'application/json','model':'s2.1-pro-free'})
        with urllib.request.urlopen(req,timeout=90) as response:raw.write_bytes(response.read())
       await asyncio.to_thread(fish)
      if raw.stat().st_size<1000:raise RuntimeError('Empty recording')
      break
     except Exception as error:
      raw.unlink(missing_ok=True)
      if attempt==3:raise RuntimeError(f'{lang}/{key}: synthesis failed ({type(error).__name__})') from None
      await asyncio.sleep(2**attempt)
   if not out.exists():subprocess.run(['ffmpeg','-nostdin','-v','error','-y','-threads','1','-filter_threads','1','-i',str(raw),'-af','loudnorm=I=-18:TP=-2:LRA=7','-ar','24000','-ac','1','-b:a','48k',str(out)],check=True)
   data=out.read_bytes();sha=hashlib.sha256(data).hexdigest();path=pathlib.Path('assets/history/cx780/speech')/lang/(key+'-'+sha[:16]+'.mp3');target=ROOT/'public'/path;target.parent.mkdir(parents=True,exist_ok=True);target.write_bytes(data)
   duration=round(float(subprocess.check_output(['ffprobe','-v','error','-show_entries','format=duration','-of','default=noprint_wrappers=1:nokey=1',str(out)])),3);assert .3<duration<24
   m['clips'][lang][key]={'path':str(path),'sha256':sha,'bytes':len(data),'duration':duration,'text':line[lang],'spokenText':standard,'synthesisText':spoken,'fingerprint':identity,'actor':actor,'role':line['role'],'channel':line['channel'],'provider':'edge-tts' if profile else 's2.1-pro-free','referenceId':profile['voice'] if profile else REF[actor]};save(m);print(lang,key,duration,flush=True)
 await asyncio.gather(*(job(lang,key,line) for lang in languages for key,line in script.items() if not args.mayday_only or key=='mayday'));save(m)
 if not args.mayday_only:mix_stop_calls(m['clips'],script)
 print('COMPLETE',flush=True)
if __name__=='__main__':asyncio.run(main())

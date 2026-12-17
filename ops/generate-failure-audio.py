"""Original failure-scene speech plus curated excerpts of approved recordings.
All crew voices remain unchanged. Emergency roles have their own explicit cast;
existing controller excerpts retain each flight's controller. No credentials or
live synthesis are needed at runtime.
"""
from qa_sources import batch_path
import argparse,asyncio,hashlib,json,pathlib,re,subprocess
from radio_pronunciation import reading, verified_recording
import edge_tts
ROOT=pathlib.Path(__file__).resolve().parents[1]
SCRIPT=ROOT/'game/src/failure/script.json';MANIFEST=ROOT/'game/src/failure/voice-assets.json'
STAGE=batch_path('failure-intro/speech')
PROFILES=json.loads((ROOT/'game/src/failure/cast.json').read_text())
CAST=['e','g','h','j','xiaoxiao']
def digest(x):return hashlib.sha256(json.dumps(x,ensure_ascii=False,sort_keys=True).encode()).hexdigest()
def info(p):return {'duration':round(float(subprocess.check_output(['ffprobe','-v','error','-show_entries','format=duration','-of','default=noprint_wrappers=1:nokey=1',str(p)])),3),'bytes':p.stat().st_size,'sha256':hashlib.sha256(p.read_bytes()).hexdigest()}
def write(m):
 m['version']=digest({'script':json.loads(SCRIPT.read_text()),'speech':m['speech'],'excerpts':m['excerpts']})[:20];tmp=MANIFEST.with_suffix('.tmp');tmp.write_text(json.dumps(m,ensure_ascii=False,indent=2)+'\n');tmp.replace(MANIFEST)
def publish(p,ident):
 item=info(p);folder=ROOT/'public/assets/radio/failure';folder.mkdir(parents=True,exist_ok=True);out=folder/(ident+'-'+item['sha256'][:16]+'.mp3');out.write_bytes(p.read_bytes());item['path']=str(out.relative_to(ROOT/'public'));return item

def silence(p,gap=.10):
 r=subprocess.run(['ffmpeg','-nostdin','-v','info','-i',str(p),'-af',f'silencedetect=noise=-33dB:d={gap}','-f','null','-'],capture_output=True,text=True,check=True)
 return [float(x) for x in re.findall(r'silence_start: ([0-9.]+)',r.stderr)]
def history_call_ranges(path,duration):
 # Measure the two sentence gaps again after a new callsign take. Absolute
 # offsets from the old recording can truncate digits or splice city words.
 r=subprocess.run(['ffmpeg','-nostdin','-v','info','-i',str(path),'-af','silencedetect=noise=-33dB:d=0.06','-f','null','-'],capture_output=True,text=True,check=True)
 pairs=[];start=None
 for kind,value in re.findall(r'silence_(start|end): ([0-9.]+)',r.stderr):
  if kind=='start':start=float(value)
  elif start is not None:pairs.append((start,float(value)));start=None
 calls=[(a,b) for a,b in pairs if 1.0<a<2.5]
 reports=[(a,b) for a,b in pairs if a>2.5 and b<duration-.35]
 if not calls or not reports:raise RuntimeError('Review historical callsign sentence boundaries: '+str(path))
 return [[0,calls[0][0]+.025],[reports[-1][1]-.02,duration]]

def excerpt(m,lang,voice,ident,source,source_item,text,ranges):
 prior=m['excerpts'].get(lang,{}).get(voice,{}).get(ident)
 if prior and prior['text']==text and prior['sourceSha256']==source_item['sha256'] and prior['ranges']==ranges and verified_recording(prior):return
 identity=digest({'source':source_item['sha256'],'ranges':ranges,'normalization':'loudnorm-18-v1'});out=STAGE/(identity+'.mp3')
 if not out.exists():
  filters=[];inputs=[]
  for i,(start,end) in enumerate(ranges):filters.append(f'[0:a]atrim=start={start}:end={end},asetpts=PTS-STARTPTS[a{i}]');inputs.append(f'[a{i}]')
  filters.append(''.join(inputs)+f'concat=n={len(inputs)}:v=0:a=1,loudnorm=I=-18:TP=-2:LRA=7[out]')
  subprocess.run(['ffmpeg','-nostdin','-v','error','-y','-threads','1','-filter_threads','1','-i',str(source),'-filter_complex',';'.join(filters),'-map','[out]','-ar','24000','-ac','1','-b:a','48k',str(out)],check=True)
 item=publish(out,lang+'-'+voice+'-'+ident);item.update({'text':text,'voice':voice,'provider':'approved-recording-excerpt','sourcePath':str(source.relative_to(ROOT/'public')),'sourceSha256':source_item['sha256'],'ranges':ranges});m['excerpts'].setdefault(lang,{}).setdefault(voice,{})[ident]=item;write(m)
def callsign(m,lang,voice):
 bank=json.loads((ROOT/'game/src/comms/phrase-catalogue.json').read_text())
 phrase=bank['phrases'][bank['clips'][f'{lang}:{voice}:takeoff-0']['parts'][0]]
 assert phrase['actor']==voice and phrase['role']=='tower'
 assert phrase['spokenText'].rstrip('，, ')==('云际三两洞' if lang=='zh' else 'Cloudline TREE TOO ZE-RO')
 excerpt(m,lang,voice,'call',ROOT/'public'/phrase['file'],phrase,'云际320，……' if lang=='zh' else 'Cloudline 320…',[[0,phrase['duration']]])

def build_excerpts(m,only_cloudline=False,history_only=False):
 if not history_only:
  for voice in CAST:callsign(m,'zh',voice)
  callsign(m,'en','aria')
 if only_cloudline:return
 historical=json.loads((ROOT/'game/src/history/voice-assets.json').read_text())['clips'];normal=json.loads((ROOT/'game/src/comms/pilot-voices.json').read_text())['voices'];clean=json.loads((ROOT/'game/src/comms/english-pilot-clean.json').read_text())['clips']
 for voice in CAST:
  h=historical['zh'][voice]['us1549-lga-0'];src=ROOT/'public'/h['path'];ranges=history_call_ranges(src,h['duration'])
  excerpt(m,'zh',voice,'history-call',src,h,'Cactus 1549，……报告意图。',ranges)
  if history_only:continue
  for ident,key,text in [('ack','crosswind-1','……收到……')]:
   item=normal[voice]['clips'][key];src=ROOT/'public/assets/radio/pilots'/voice/item['file'];pauses=silence(src);end=next((p for p in pauses if .23<p<.9),.55)
   excerpt(m,'zh',voice,ident,src,item,text,[[0,min(item['duration'],end+.025)]])
  item=historical['zh'][voice]['us1549-teb-1'];src=ROOT/'public'/item['path'];end=next((p for p in silence(src) if .25<p<1.0),.58);excerpt(m,'zh',voice,'understood',src,item,'……明白……',[[0,end+.025]])
 qf32=json.loads((ROOT/'game/src/history/qf32/voice-assets.json').read_text())
 for lang,voice in [('zh','e'),('en','aria')]:
  item=qf32['clips'][lang]['search-tower'];src=ROOT/'public'/item['path'];excerpt(m,lang,voice,'qf32-call',src,item,item['text'],[[0,item['duration']]])
 h=historical['en']['aria']['us1549-lga-0'];src=ROOT/'public'/h['path'];excerpt(m,'en','aria','history-call',src,h,'Cactus 1549… report intentions.',history_call_ranges(src,h['duration']))
 if history_only:return
 for ident,key,text,max_end in [('ack','crosswind-1','…Roger…',.65)]:
  src=ROOT/'public/assets/radio/en'/(key+'.mp3');item=info(src);end=next((p for p in silence(src) if .25<p<max_end),max_end);excerpt(m,'en','aria',ident,src,item,text,[[0,end+.025]])
 item=clean['atc-recovered-1'];src=ROOT/'public/assets/radio/en/pilots'/item['file'];end=next((p for p in silence(src) if .25<p<.85),.60);excerpt(m,'en','guy','ack',src,item,'…Roger…',[[0,end+.025]])
 item=historical['en']['andrew']['us1549-teb-1'];src=ROOT/'public'/item['path'];end=next((p for p in silence(src) if .25<p<1.0),.75);excerpt(m,'en','andrew','understood',src,item,'…Understood…',[[0,end+.025]])
async def main():
 ap=argparse.ArgumentParser();ap.add_argument('--language',action='append',choices=['zh','en']);ap.add_argument('--excerpts-only',action='store_true');mode=ap.add_mutually_exclusive_group();mode.add_argument('--cloudline',action='store_true');mode.add_argument('--cx780',action='store_true');mode.add_argument('--history',action='store_true');args=ap.parse_args();script=json.loads(SCRIPT.read_text());m=json.loads(MANIFEST.read_text()) if MANIFEST.exists() else {'schema':1,'speech':{},'excerpts':{}}
 if args.history:
  # Only refreshed excerpts write the manifest. A cache hit preserves the mix version.
  build_excerpts(m,history_only=True)
  print('COMPLETE',m['version'],flush=True)
  return
 m['newSpeechVoices']={lang:{role:p['id'] for role,p in roles.items()} for lang,roles in PROFILES.items()};write(m)
 if not args.excerpts_only:
  sem=asyncio.Semaphore(2)
  async def job(lang,ident,line):
   async with sem:
    text=line.get('spokenZh',line['zh']) if lang=='zh' else line.get('spokenEn',line['en'])
    spoken,text=reading(text,lang) if ident=='land-confirm-generic' else (text,text)
    cast=PROFILES[lang][line.get('speaker','instructor' if line['role']=='instructor' else 'field')];profile={k:v for k,v in cast.items() if k!='id'};identity=digest({'text':text,'profile':profile,'normalization':'loudnorm-18-v1'});raw=STAGE/(identity+'.raw.mp3');out=STAGE/(identity+'.mp3')
    if not raw.exists() or raw.stat().st_size<1000:
     for attempt in range(4):
      try:await asyncio.wait_for(edge_tts.Communicate(text,**profile).save(str(raw)),60);break
      except Exception:
       if attempt==3:raise RuntimeError(f'{lang}/{ident}: synthesis failed') from None
       await asyncio.sleep(2**attempt)
    if not out.exists():subprocess.run(['ffmpeg','-nostdin','-v','error','-y','-threads','1','-filter_threads','1','-i',str(raw),'-af','loudnorm=I=-18:TP=-2:LRA=7','-ar','24000','-ac','1','-b:a','48k',str(out)],check=True)
    item=publish(out,lang+'-'+ident);item.update({'text':line[lang],'spokenText':spoken,'role':line['role'],'voice':cast['id'],'provider':'edge-tts','referenceId':profile['voice']});m['speech'].setdefault(lang,{})[ident]=item;write(m);print(lang,ident,item['duration'],flush=True)
  await asyncio.gather(*(job(lang,ident,line) for lang in args.language or ['zh','en'] for ident,line in script.items() if (not args.cloudline or ident=='land-confirm-generic') and (not args.cx780 or ident.endswith('-cx780'))))
 if not args.cx780:build_excerpts(m,args.cloudline)
 if not args.cloudline:
  # First pause in the approved 07L clearance, before the runway number.
  clips=json.loads((ROOT/'game/src/history/cx780/voice-assets.json').read_text())['clips']
  for lang in args.language or ['zh','en']:
   item=clips[lang]['clearance']
   src=ROOT/'public'/item['path']
   assert verified_recording(item)
   end=next(t for t in silence(src,.06) if .65<t<1.6)
   excerpt(m,lang,item['actor'],'cx780-call',src,item,'国泰780，……' if lang=='zh' else 'Cathay 780…',[[0,end+.03]])
 write(m);print('COMPLETE',m['version'],flush=True)
if __name__=='__main__':asyncio.run(main())

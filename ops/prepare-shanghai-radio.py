"""Add only missing Shanghai airport/runway/stand phrases; reuse the approved routine recipes."""
from qa_sources import batch_path
import asyncio,hashlib,importlib.util,json,pathlib,re,subprocess,sys,urllib.request,wave
from radio_pronunciation import reading
import edge_tts,numpy as np
from fish_credentials import load_fish_credential
ROOT=pathlib.Path(__file__).resolve().parents[1];STAGE=batch_path('shanghai/radio-' + __import__('os').environ['SHANGHAI_AIRPORT'])
REFS={'e':'41aafb356afe4d46925ab37fbb588c79','g':'0a86f2f473514783a93b37dad673613e','h':'09f2e5951ea543319af82e7d2219a92c','j':'048222d36be842f199ec8ac71993dce4'}
def digest(b):return hashlib.sha256(b).hexdigest()
AIRPORT=__import__('os').environ['SHANGHAI_AIRPORT'];DEPARTURE=json.loads((ROOT/f'game/src/airports/data/{AIRPORT}-departure.json').read_text());ZH='虹桥'if AIRPORT=='hongqiao'else'浦东';EN='Hongqiao'if AIRPORT=='hongqiao'else'Pudong';NUM={'0':'零','1':'一','2':'二','3':'三','4':'四','5':'五','6':'六','7':'七','8':'八','9':'九'};DIGITS={'0':'zero','1':'one','2':'two','3':'three','4':'four','5':'five','6':'six','7':'seven','8':'eight','9':'nine'};RWY='一八右'if AIRPORT=='hongqiao'else'一七右';ERWY='one eight right'if AIRPORT=='hongqiao'else'one seven right';STAND=DEPARTURE['stand']['ref'];ZSTAND=''.join(NUM.get(c,c)for c in STAND);ESTAND=' '.join(DIGITS.get(c,c)for c in STAND)
def replace(t):return t.replace('拉瓜迪亚',ZH).replace('零四',RWY).replace('五机位',ZSTAND+'机位').replace('LaGuardia',EN).replace('zero four',ERWY).replace('stand five','stand '+ESTAND)
async def main():
 cat=json.loads((ROOT/'game/src/comms/phrase-catalogue.json').read_text());pack=json.loads((ROOT/'game/src/comms/lga-radio.json').read_text());pack={lang:{e:[[r,replace(t)]for r,t in lines]for e,lines in pack[lang].items()}for lang in ['zh','en']};pack.update(durations={'zh':{},'en':{}},version=AIRPORT+'-phrases-v1');plans=[];missing={}
 for lang in ['zh','en']:
  for event,lines in pack[lang].items():
   for ix,(role,text)in enumerate(lines):
    for actor in list(REFS)+['xiaoxiao']if lang=='zh'else['guy'if role=='pilot'else'aria']:
     prior=cat['clips'][f'{lang}:{actor}:lga-{event}-{ix}'];parts=[]
     # Some older low-confidence recipes contain complete phrases. Reuse their
     # unchanged segments; record changed fragments without splitting digits.
     sourceparts=prior['parts'] or [None]
     for key in sourceparts:
      p=cat['phrases'][key]if key else {'text':prior['text']};changed=replace(p['text'])
      if key and changed==p['text']:parts.append(key);continue
      spoken,request=reading(changed,lang)
      new=digest(json.dumps([lang,actor,role,changed,spoken,request,AIRPORT+'-v1']).encode())[:24];parts.append(new)
      if new not in cat['phrases']:missing[new]={'language':lang,'actor':actor,'role':role,'text':changed,'spokenText':spoken,'input':request,**({'approvedSource':prior['source']['file']}if not key and changed==p['text']else{})}
     plans.append({'clip':f'{AIRPORT}-{event}-{ix}','group':AIRPORT,'language':lang,'actor':actor,'role':role,'text':text,'parts':parts})
 credential=load_fish_credential();sem=asyncio.Semaphore(3)
 async def record(key,p):
  raw=STAGE/(key+'.mp3');out=STAGE/(key+'.wav')
  async with sem:
   if p.get('approvedSource')and not raw.exists():raw.write_bytes((ROOT/'public'/p['approvedSource']).read_bytes())
   if not raw.exists():
    for attempt in range(5):
     try:
      if p['actor']in REFS:
       if not credential:raise RuntimeError('Missing local Fish credential')
       payload={'text':'[严肃克制，快速清晰的航空通话] '+p['input'],'reference_id':REFS[p['actor']],'format':'mp3','mp3_bitrate':128,'temperature':.35,'top_p':.65,'prosody':{'speed':1.18,'volume':0,'normalize_loudness':True}}
       def request():
        req=urllib.request.Request('https://api.fish.audio/v1/tts',data=json.dumps(payload,ensure_ascii=False).encode(),headers={'Authorization':'Bearer '+credential,'Content-Type':'application/json','model':'s2.1-pro-free'})
        with urllib.request.urlopen(req,timeout=90)as r:data=r.read()
        if len(data)<1000:raise RuntimeError('Empty phrase')
        raw.write_bytes(data)
       await asyncio.to_thread(request)
      else:
       voice={'xiaoxiao':'zh-CN-XiaoxiaoNeural','guy':'en-US-GuyNeural','aria':'en-US-AriaNeural'}[p['actor']]
       await asyncio.wait_for(edge_tts.Communicate(p['input'],voice,rate='+24%'if p['language']=='zh'else'+12%',pitch='-12Hz'if p['actor']=='xiaoxiao'else'+0Hz').save(str(raw)),60)
      break
     except Exception as error:
      if attempt==4:raise RuntimeError('Phrase generation failed '+p['actor']+' '+type(error).__name__)from None
      await asyncio.sleep(2**attempt)
   subprocess.run(['ffmpeg','-v','error','-nostdin','-y','-threads','1','-i',str(raw),'-af','silenceremove=start_periods=1:start_duration=0.02:start_threshold=-45dB:start_silence=0.03,areverse,silenceremove=start_periods=1:start_duration=0.02:start_threshold=-45dB:start_silence=0.05,areverse,loudnorm=I=-18:TP=-2:LRA=7','-ar','24000','-ac','1',str(out)],check=True)
   with wave.open(str(out))as f:x=np.frombuffer(f.readframes(f.getnframes()),dtype='<i2').astype(float)/32768
   pcm=np.round(np.clip(x,-.98,.98)*32767).astype('<i2').tobytes()
   with wave.open(str(out),'wb')as f:f.setnchannels(1);f.setsampwidth(2);f.setframerate(24000);f.writeframes(pcm)
   x=np.frombuffer(pcm,dtype='<i2').astype(float)/32768
   sha=digest(out.read_bytes());name=f'assets/radio/phrases/v1/{key}-{sha[:12]}.wav';(ROOT/'public'/name).write_bytes(out.read_bytes())
   donor='assets/radio/phrases/donors/'+digest(raw.read_bytes())[:24]+'.mp3';(ROOT/'public'/donor).write_bytes(raw.read_bytes())
   cat['phrases'][key]={**p,'file':name,'sha256':sha,'duration':len(x)/24000,'frames':len(x),'bytes':out.stat().st_size,'peak':float(abs(x).max()),'rms':float(np.sqrt(np.mean(x*x))),'source':{'file':donor,'sha256':digest(raw.read_bytes()),'clip':AIRPORT+'-missing-phrase','start':0,'end':len(x)/24000,'approval':AIRPORT+' routine phrase authoring'}}
   print('READY',p['language'],p['actor'],p['text'],round(len(x)/24000,2),flush=True)
 print('Missing fragments',len(missing),'recipes',len(plans),flush=True);await asyncio.gather(*(record(k,p)for k,p in missing.items()))
 del cat['fingerprint'];cat['fingerprint']=digest(json.dumps(cat,separators=(',',':'),ensure_ascii=False).encode());(ROOT/'game/src/comms/phrase-catalogue.json').write_text(json.dumps(cat,ensure_ascii=False,indent=2)+'\n');(ROOT/f'game/src/comms/{AIRPORT}-radio.json').write_text(json.dumps(pack,ensure_ascii=False,indent=2)+'\n');(STAGE/'recipes.json').write_text(json.dumps(plans,ensure_ascii=False,indent=2));print('Prepared',AIRPORT,'phrases: compose recipes, then run node ops/finalize-shanghai-radio.mjs',AIRPORT,flush=True)
if __name__=='__main__':asyncio.run(main())

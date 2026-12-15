"""Read-only content audit of complete new runway utterances, never cut digits."""
from qa_sources import batch_path
import os,difflib,json,pathlib,re,subprocess,time,unicodedata
from opencc import OpenCC
converter=OpenCC('t2s')
import numpy as np
from faster_whisper import WhisperModel
ROOT=pathlib.Path(__file__).resolve().parents[1];WORK=batch_path(os.environ.get('PILOT_RUNWAY_RADIO_WORK') or 'runway-radio/voice');plan=json.loads((pathlib.Path(os.environ.get('PILOT_RUNWAY_RADIO_PLAN',str(ROOT/'ops/assets/runway-radio/requests.json')))).read_text());models={};report={}
old=batch_path(os.environ.get('PILOT_RUNWAY_RADIO_AUDIT') or 'runway-radio/voice-audit.json', file=True)
if old.exists():report=json.loads(old.read_text())
def norm(s):
 s=converter.convert(unicodedata.normalize('NFKC',s)).lower().replace('〇','零').replace('两','二').replace('幺','一').replace('进进','进近').replace('近近','进近')
 def number(m):
  v=m[0];digits='零一二三四五六七八九'
  if '十'in v:
   a,b=v.split('十',1);return str((digits.index(a)if a else 1)*10+(digits.index(b)if b else 0))if len(a)<=1 and len(b)<=1 else v
  return ''.join(str(digits.index(c))for c in v)
 s=re.sub('[零一二三四五六七八九十]+',number,s)
 return ''.join(c for c in s if c.isalnum())
for entry in report.values():entry['passed']=norm(entry['recognized'])==norm(entry.get('input',entry['text']))
pending={i['id']:i for i in plan['requests']}
for ident in list(pending):
 if ident in report and report[ident].get('passed')and(WORK/(ident+'.json')).exists()and json.loads((WORK/(ident+'.json')).read_text())['sha256']==report[ident]['sha256']:pending.pop(ident)
while pending:
 ready=[i for i in pending.values()if(WORK/(i['id']+'.json')).exists()]
 if not ready:
  time.sleep(3);continue
 for item in ready:
  ident=item['id'];p=json.loads((WORK/(ident+'.json')).read_text());prompt=item.get('input',item['text']);target=norm(prompt);best=None
  audio=np.frombuffer(subprocess.check_output(['ffmpeg','-v','error','-i',str(ROOT/'public'/p['file']),'-ar','16000','-ac','1','-f','f32le','-']),dtype='<f4')
  for model in ['tiny','base']:
   if model not in models:models[model]=WhisperModel(model,device='cpu',compute_type='int8',cpu_threads=2,local_files_only=True)
   segments,_=models[model].transcribe(audio,language=item['language'],initial_prompt=prompt,beam_size=3,condition_on_previous_text=False,vad_filter=False)
   text=''.join(s.text for s in segments);actual=norm(text);coverage=sum(n for a,b,n in difflib.SequenceMatcher(None,target,actual,autojunk=False).get_matching_blocks())/max(1,len(target));exact=actual==target
   # Numeric identifiers and L/R/C suffixes must match in full, never only by fuzzy text score.
   runway=item['text'].startswith(('跑道','Runway '));passed=exact
   current={'text':item['text'],'spokenText':item.get('spokenText',item['text']),'input':prompt,'recognized':text,'model':model,'coverage':coverage,'passed':passed,'sha256':p['sha256']}
   if best is None or coverage>best['coverage']:best=current
   if passed:break
  report[ident]=best;pending.pop(ident);old.write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
  if len(report)%20==0:print('Audited',len(report),'/',len(plan['requests']),'uncertain',sum(not r['passed']for r in report.values()),flush=True)
old.write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
print('Content audit complete:',sum(r['passed']for r in report.values()),'passed;',sum(not r['passed']for r in report.values()),'require review',flush=True)

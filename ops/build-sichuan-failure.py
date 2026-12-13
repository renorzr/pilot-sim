#!/usr/bin/env python3
"""Original non-crash radio call under black, for incapacitation or failed flight."""
from qa_sources import batch_path
from pathlib import Path
import json,subprocess,hashlib
ROOT=Path(__file__).resolve().parents[1];m=json.loads((ROOT/'game/src/history/sichuan/voice-assets.json').read_text());clips={}
for lang in ['zh','en']:
 c=m['clips'][lang]['failure-call'];folder=batch_path('8633');tmp=folder/f'failure-{lang}.mp3'
 subprocess.run(['ffmpeg','-nostdin','-v','error','-y','-i',str(ROOT/'public'/c['path']),'-f','lavfi','-i','anoisesrc=color=pink:sample_rate=24000:duration=11:seed=8633','-filter_complex','[0:a]highpass=f=500,lowpass=f=2400,acompressor=threshold=.12:ratio=6,adelay=1500:all=1[v];[1:a]lowpass=f=1700,volume=.09,afade=t=out:st=8:d=3[n];[v][n]amix=inputs=2:normalize=0,alimiter=limit=.8[a]','-map','[a]','-t','11','-ar','24000','-ac','1','-b:a','48k',str(tmp)],check=True)
 data=tmp.read_bytes();sha=hashlib.sha256(data).hexdigest();path=f'assets/radio/sichuan/{lang}/failure-scene-{sha[:16]}.mp3';(ROOT/'public'/path).write_bytes(data);duration=float(subprocess.check_output(['ffprobe','-v','error','-show_entries','format=duration','-of','default=nw=1:nk=1',str(tmp)]));clips[lang]={'path':path,'sha256':sha,'bytes':len(data),'duration':duration,'revealAt':9.8,'kind':'procedural','events':[{'id':'sichuan-call','at':1.5,'duration':c['duration'],'role':'tower','voice':c['actor'],'text':c['text'],'profile':'vhf'}]}
(ROOT/'game/src/history/sichuan/failure-assets.json').write_text(json.dumps(clips,ensure_ascii=False,indent=2)+'\n')

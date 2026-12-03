#!/usr/bin/env python3
"""Bake subjective loss-of-consciousness audio from the approved existing cast.
No new speech, callsign substitution or voice synthesis. Sirens/chatter are a
subjective montage, not a claim that rescuers are already beside the aircraft.
"""
from pathlib import Path
import hashlib,json,subprocess,tempfile,wave
import numpy as np
ROOT=Path(__file__).resolve().parents[1];RATE=24000;DURATION=9.5
clips=json.loads((ROOT/'game/src/history/sichuan/voice-assets.json').read_text())['clips']
field=json.loads((ROOT/'game/src/failure/voice-assets.json').read_text())['speech']
def read(path):
 return np.frombuffer(subprocess.check_output(['ffmpeg','-nostdin','-v','error','-i',str(ROOT/'public'/path),'-f','f32le','-ar',str(RATE),'-ac','1','-']),dtype='<f4').astype(float)
def band(data,lo,hi):
 f=np.fft.rfftfreq(len(data),1/RATE);return np.fft.irfft(np.fft.rfft(data)*((f>=lo)&(f<=hi)),n=len(data))
def add(out,data,at,gain=1,pan=0):
 i=int(at*RATE);n=min(len(data),len(out)-i);out[i:i+n,0]+=data[:n]*gain*np.sqrt((1-pan)/2);out[i:i+n,1]+=data[:n]*gain*np.sqrt((1+pan)/2)
manifest={'schema':1,'profile':'subjective-silence-chaos-cockpit-v1','clips':{}}
with tempfile.TemporaryDirectory(prefix='pilot-incap-audio-') as tmp:
 for lang in ['zh','en']:
  manifest['clips'][lang]={}
  for variant in ['wake','lost']:
   t=np.arange(int(RATE*DURATION))/RATE;rng=np.random.default_rng(8633);out=np.zeros((len(t),2));rise=np.clip((t-1.25)/3.3,0,1)**1.5;fade=np.clip((6.7-t)/2.1,0,1)
   noise=band(rng.normal(0,1,len(t)),280,3100);wind=band(rng.normal(0,1,len(t)),100,950)
   phase=np.cumsum(650+225*np.sin(t*2*np.pi*.33))*2*np.pi/RATE;siren=np.sin(phase)+.2*np.sin(phase*2)
   bed=(noise*.065+wind*.08+siren*.075)*rise*fade;out[:,0]+=bed;out[:,1]+=bed*.88+np.roll(bed,113)*.12
   sources=[]
   for key,at,pan in [('failure-call',1.55,-.5),('injury',2.8,.5)]:
    c=clips[lang][key];d=band(read(c['path']),500,1750);u=np.arange(len(d))/RATE;d=np.tanh(d*7)*.13*(.35+.65*np.sin(u*17)**2);add(out,d,at,pan=pan);sources.append({'path':c['path'],'at':at,'profile':'muffled-radio'})
   # Reuse dispatch speech only as deliberately unintelligible fragments.
   c=field[lang]['land-dispatch-a'];d=band(read(c['path']),700,1400);d=np.tanh(d*8)*.08;add(out,d[:int(RATE*2.1)],3.1,pan=.3);sources.append({'path':c['path'],'at':3.1,'profile':'unintelligible-fragment'})
   if variant=='wake':
    c=clips[lang]['handover'];d=read(c['path']);add(out,d,4.8,.62);sources.append({'path':c['path'],'at':4.8,'profile':'clear-current-crew'})
    # A coherent cockpit wind bed replaces the distant sirens before picture.
    coherent=wind*.065*np.clip((t-5.4)/2,0,1);out[:,0]+=coherent;out[:,1]+=coherent
   else:out*=np.clip((DURATION-t)/1.8,0,1)[:,None]
   # Preserve the initial literal silence and crescendo; no loudness normalizer.
   out=np.tanh(out*1.25)*.85;out[:int(RATE*1.15)]=0;out*=np.clip((DURATION-t)/.12,0,1)[:,None]
   wav=Path(tmp)/'mix.wav';mp3=Path(tmp)/'mix.mp3'
   with wave.open(str(wav),'wb') as w:w.setnchannels(2);w.setsampwidth(2);w.setframerate(RATE);w.writeframes((out*32767).astype('<i2').tobytes())
   subprocess.run(['ffmpeg','-nostdin','-v','error','-y','-i',str(wav),'-ar',str(RATE),'-ac','2','-b:a','64k',str(mp3)],check=True)
   data=mp3.read_bytes();sha=hashlib.sha256(data).hexdigest();path=f'assets/radio/sichuan/{lang}/incapacitation-{variant}-{sha[:16]}.mp3';(ROOT/'public'/path).write_bytes(data)
   duration=float(subprocess.check_output(['ffprobe','-v','error','-show_entries','format=duration','-of','default=nw=1:nk=1',str(mp3)]));manifest['clips'][lang][variant]={'path':path,'sha256':sha,'bytes':len(data),'duration':duration,'events':[],'sources':sources,'silenceUntil':1.15}
(ROOT/'game/src/history/sichuan/incapacitation-assets.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+'\n')
print('Built four local 9.5-second subjective audio mixes; existing fixed cast retained.')

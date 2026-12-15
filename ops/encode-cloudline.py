"""Encode changed recipes once. Files are staged by PCM recipe, not by caption."""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from mutagen.mp3 import MP3
import hashlib, json, sys, subprocess

stage = Path(sys.argv[1])
jobs = json.loads((stage/'jobs.json').read_text())
voice = stage/'runway-radio/voice'
public = Path('public')
output = stage/'encoded'
output.mkdir(exist_ok=True)

def load(name):
    return json.loads((Path('game/src/comms')/(name+'.json')).read_text())

def take(key):
    return json.loads((voice/(jobs['mapping'][key]+'.json')).read_text())

def digest(b):
    return hashlib.sha256(b).hexdigest()

def recipe(parts, gap):
    return digest(json.dumps([[p['sha256'] for p in parts],gap],separators=(',',':')).encode())

def encode(job):
    key,(parts,gap) = job
    path = output/(key+'.mp3')
    if not path.exists():
        samples = []
        for p in parts:
            data = (public/p['file']).read_bytes()
            assert digest(data)==p['sha256'] and len(data)==44+p['frames']*2
            samples.append(data[44:])
        pcm = (bytes(gap*48)).join(samples)
        tmp = path.with_suffix('.partial.mp3')
        subprocess.run(['ffmpeg','-v','error','-y','-f','s16le','-ar','24000','-ac','1','-i','pipe:0','-b:a','48k',str(tmp)],input=pcm,check=True)
        tmp.replace(path)
    data = path.read_bytes()
    return key,dict(sha256=digest(data),bytes=len(data),duration=round(MP3(path).info.length,3))

tasks = {}
for name in ('phrase-catalogue','runway-catalogue','hongkong-radio'):
    bank = load(name)
    for clip in bank['clips'].values():
        if not any(i in jobs['mapping'] for i in clip['parts']): continue
        parts = [take(i) if i in jobs['mapping'] else bank['phrases'][i] for i in clip['parts']]
        gap = clip['gapMs']
        tasks[recipe(parts,gap)] = (parts,gap)
for key in jobs['mapping']:
    if ':' in key: tasks[recipe([take(key)],0)] = ([take(key)],0)
print('Encoding',len(tasks),flush=True)
with ThreadPoolExecutor(3) as pool:
    records = dict(pool.map(encode,tasks.items()))
(stage/'encoded.json').write_text(json.dumps(records))

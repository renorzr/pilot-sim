"""Bake one self-hosted PA clip per route. Requires edge-tts and ffmpeg."""
import asyncio
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import wave

import edge_tts

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / 'qa/boarding'
OUT = ROOT / 'public/assets/boarding-announcements'
INDEX = ROOT / 'game/src/audio/boarding-clips.json'
RATE = 24000
PROFILE = 'terminal-v1'


def digest(data):
    return hashlib.sha256(data).hexdigest()


async def synthesize(line):
    raw = CACHE / (digest(json.dumps(line, sort_keys=True).encode()) + '.mp3')
    if raw.exists():
        return raw
    tmp = raw.with_suffix('.tmp')
    for attempt in range(4):
        try:
            speech = edge_tts.Communicate(line['text'], line['voice'])
            await asyncio.wait_for(speech.save(str(tmp)), 60)
            if tmp.stat().st_size < 40000:
                raise ValueError('Short TTS response')
            tmp.replace(raw)
            return raw
        except Exception as error:
            if attempt == 3:
                raise RuntimeError(type(error).__name__ + ': synthesis failed') from None
            await asyncio.sleep(2 ** attempt)


def render(key, lines, sources):
    # Measure each utterance after decoding. Apply a light room reflection to
    # the assembled announcement, without the cockpit radio processing.
    mix = CACHE / (key.split('/')[-1] + '.wav')
    parts = []
    with wave.open(str(mix), 'wb') as stream:
        stream.setparams((1, 2, RATE, 0, 'NONE', ''))
        for line, source in zip(lines, sources):
            data = subprocess.check_output(['ffmpeg', '-v', 'error', '-i', source,
                                            '-ar', str(RATE), '-ac', '1', '-f', 's16le', '-'])
            if parts:
                stream.writeframes(bytes(RATE // 2))  # 250 ms plus natural sentence tail
            parts.append([line['lang'], round(stream.tell()/RATE, 3), round(len(data)/(2*RATE), 3)])
            stream.writeframes(data)
    temp = mix.with_suffix('.mp3')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-filter_threads', '1', '-i', mix,
                    '-af', 'highpass=f=130,lowpass=f=8200,aecho=0.72:0.85:58|113:0.12|0.06,loudnorm=I=-18:TP=-2:LRA=7',
                    '-ar', str(RATE), '-ac', '1', '-b:a', '48k', temp], check=True)
    pcm = subprocess.check_output(['ffmpeg', '-v', 'error', '-i', temp, '-f', 's16le', '-'])
    sha = digest(temp.read_bytes())
    path = OUT / (sha[:20] + '.mp3')
    temp.replace(path)
    mix.unlink()
    return dict(sha256=sha, bytes=path.stat().st_size, seconds=round(len(pcm)/(2*RATE), 3), parts=parts)


async def main():
    plan = json.loads(subprocess.check_output(['node', 'ops/boarding-script.mjs'], cwd=ROOT))
    CACHE.mkdir(parents=True, exist_ok=True)
    OUT.mkdir(parents=True, exist_ok=True)
    clips = json.loads(INDEX.read_text()) if INDEX.exists() else {}
    slots = asyncio.Semaphore(2)

    async def bake(key, lines):
        identity = digest(json.dumps([PROFILE, lines], ensure_ascii=False, separators=(',', ':')).encode())
        old = clips.get(key)
        if old and old['script'] == identity:
            path = OUT / (old['sha256'][:20] + '.mp3')
            if path.exists() and path.stat().st_size == old['bytes'] and digest(path.read_bytes()) == old['sha256']:
                return
        async with slots:
            sources = [await synthesize(line) for line in lines]
            item = render(key, lines, sources)
            clips[key] = dict(script=identity, **item)
            tmp = INDEX.with_suffix('.tmp')
            tmp.write_text(json.dumps(dict(sorted(clips.items())), indent=2) + '\n')
            tmp.replace(INDEX)
            print(key, item['parts'], flush=True)

    await asyncio.gather(*(bake(**p) for p in plan if not sys.argv[1:] or p['key'].split('/')[-1] in sys.argv[1:]))


if __name__ == '__main__':
    asyncio.run(main())

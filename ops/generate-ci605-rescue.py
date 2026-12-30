"""Rebuild the two CAL 605 mixes from pinned recordings and seeded surf."""
import hashlib
import json
import os
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory

ROOT = Path(__file__).resolve().parents[1]
HISTORY = ROOT / 'game/src/history'
OBJECTS = ROOT / '.cache/local-deploy/objects'
MIX = (
    '[0:a]adelay=4500,volume=1.35[pa];[1:a]adelay=20200,volume=1.3[boat];'
    'anoisesrc=d=36:c=pink:r=24000:seed=1993,lowpass=f=1600,volume=0.07[sea];'
    'anoisesrc=d=4:c=white:r=24000:seed=605,lowpass=f=900,afade=in:d=0.16,'
    'afade=out:st=0.16:d=3.8,volume=0.64[wave];'
    '[sea][wave][pa][boat]amix=inputs=4:dropout_transition=1000,volume=4,afade=out:st=34:d=2'
)


def source(sha):
    path = OBJECTS / sha
    if hashlib.sha256(path.read_bytes()).hexdigest() != sha:
        raise ValueError(f'Unexpected source hash for {path.name}')
    return path


def build():
    result = {}
    events = json.loads((HISTORY / 'rescue-assets.json').read_text())['mixes']
    clips = json.loads((HISTORY / 'voice-assets.json').read_text())['clips']
    folder = ROOT / 'public/assets/history/ci605'
    for language, pilot, tower in [('zh', 'h', 'e'), ('en', 'guy', 'aria')]:
        pa = clips[language][pilot]['us1549-evacuate-0']
        response = next(e for e in events[language][tower + '.controlled']['events']
                        if e['id'] == 'response')
        with TemporaryDirectory(dir=folder) as tmp:
            output = Path(tmp) / 'mix.mp3'
            subprocess.run([os.environ.get('FFMPEG', 'ffmpeg'), '-loglevel', 'error',
                            '-i', source(pa['sha256']), '-i', source(response['sourceSha256']),
                            '-filter_complex', MIX, '-ac', '1', '-ar', '24000', '-b:a', '48k',
                            output], check=True)
            sha = hashlib.sha256(output.read_bytes()).hexdigest()
            path = folder / f'rescue-{language}-{sha[:16]}.mp3'
            output.replace(path)
        result[language] = dict(
            path=str(path.relative_to(ROOT / 'public')), sha256=sha, bytes=path.stat().st_size,
            duration=36, events=[
                dict(id='evacuate', role='pa', profile='intercom', voice=pilot, at=4.5,
                     text=pa['text'], duration=pa['duration'], sourcePath=pa['path'],
                     sourceSha256=pa['sha256']),
                dict(response, at=20.2)
            ])
    (HISTORY / 'ci605/rescue.json').write_text(json.dumps(result, indent=2, ensure_ascii=False) + '\n')


if __name__ == '__main__':
    build()

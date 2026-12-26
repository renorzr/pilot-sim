"""Create one spatial stem per scene. Only ducking depends on the actual cast."""
from functools import lru_cache
import hashlib
import json
from pathlib import Path
import subprocess
import sys

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
MANIFEST = ROOT / 'game/src/failure/sirens.json'
RATE = 24000
# Input filename, SHA-256 and start of the usable excerpt (seconds).
TAKES = {
    'police': ('WWS_Policecarsiren.ogg', '0c13636a627d4b16d65a5734d51b9ea50661567fa6a6575767f9f8bb892e210d', 1),
    'fire': ('WWS_Firetruckssirenfrominside.ogg', '012bc3d534d9f5bd8df3af0499bb23a3deda78634481edf1c8cdae74591ae244', 8),
    'ambulance': ('541595_9159316-hq.mp3', '056a714ec9eb06e65ca40d64710fb9e0434528011656d55103444a3d637c6799', .9),
}
# vehicle, entrance/apex/exit (scene seconds), direction, apex RMS,
# distant/near low-pass cutoff (Hz). No loops or time stretching.
SCENES = {
    'land': [
        ('police', .10, 2.2, 6.4, -.86, .77, .052, 1150, 4100),
        ('fire', 1.65, 5.8, 11.8, .82, -.62, .059, 900, 2900),
        ('ambulance', 4, 9.9, 16, -.72, .90, .058, 1100, 4800),
    ],
    'runway': [
        ('fire', .06, 2.7, 9.5, .90, -.80, .063, 1000, 3100),
        ('ambulance', 1.1, 7, 13.1, -.83, .67, .054, 1100, 4600),
        ('police', 6.5, 10.8, 15.8, .64, -.58, .047, 1050, 3600),
    ],
    'water': [
        ('fire', .30, 3.7, 10.4, -.63, -.29, .029, 600, 1350),
        ('police', 2.5, 6.9, 12.4, .53, .24, .023, 720, 1550),
        ('ambulance', 4, 9.9, 16, -.24, .12, .024, 650, 1400),
    ],
}
DUCK = dict(attack=.16, release=.42, floor=.36, fade=.85)


def ffmpeg(*args, data=None):
    return subprocess.check_output(['ffmpeg', '-v', 'error', '-nostdin', '-threads', '1',
                                    '-filter_threads', '1', *map(str, args)], input=data)


def read_pcm(path, channels, filters='anull'):
    raw = ffmpeg('-i', path, '-af', filters, '-ac', channels, '-ar', RATE, '-f', 'f32le', '-')
    return np.frombuffer(raw, '<f4').reshape(-1, channels)


def vehicle(take, cue):
    name, start, apex, end, left, right, level, far, near = cue
    offset = round(TAKES[name][2] * RATE)
    count = round((end-start)*RATE)
    x = take[offset:offset+count]
    assert len(x) == count
    t = np.arange(count)/RATE + start
    distance = np.interp(t, [start, apex, end], [-1, 0, 1])
    proximity = np.cos(distance * np.pi/2)**2
    pan = left + (right-left)*(.5 + .5*np.tanh(3*distance))
    # Crossfade two views of the same recording as the vehicle passes.
    def lowpass(hz):
        raw = ffmpeg('-f', 'f32le', '-ar', RATE, '-ac', 1, '-i', '-',
                     '-af', f'lowpass=f={hz}', '-f', 'f32le', '-', data=x.tobytes())
        return np.frombuffer(raw, '<f4')
    signal = lowpass(far)*(1-proximity) + lowpass(near)*proximity
    # Preserve the ambulance's own Doppler pass and natural level changes.
    gain = np.minimum(1, (1-abs(distance))*5) if name == 'ambulance' else proximity
    signal *= gain * level / np.std(x)
    return signal[:, None]*np.sqrt(np.column_stack((1-pan, 1+pan))/2)


def build(directory):
    from qa_sources import batch_path
    stage = batch_path('sirens')
    takes = {}
    for name, (file, sha, _) in TAKES.items():
        path = directory / file
        assert hashlib.sha256(path.read_bytes()).hexdigest() == sha, file
        takes[name] = read_pcm(path, 1, 'highpass=f=220,lowpass=f=6200')[:, 0]
    manifest = dict(profile='field-v1', duck=DUCK, stems={})
    for scene, cues in SCENES.items():
        mix = np.zeros((round(max(c[3] for c in cues)*RATE), 2))
        for cue in cues:
            start = round(cue[1]*RATE)
            channel = vehicle(takes[cue[0]], cue)
            mix[start:start+len(channel)] += channel
        assert np.max(abs(mix)) < .8
        out = stage / (scene+'.mp3')
        ffmpeg('-f', 'f32le', '-ar', RATE, '-ac', 2, '-i', '-', '-b:a', '112k',
               '-y', out, data=mix.astype('<f4').tobytes())
        data = out.read_bytes()
        sha = hashlib.sha256(data).hexdigest()
        path = f'assets/radio/failure/sirens-{scene}-{sha[:16]}.mp3'
        target = ROOT / 'public' / path
        target.parent.mkdir(parents=True, exist_ok=True)
        if not target.exists():
            target.write_bytes(data)
        manifest['stems'][scene] = dict(path=path, sha256=sha, bytes=len(data),
                                        frames=len(mix), timeline=cues)
    MANIFEST.write_text(json.dumps(manifest, indent=2)+'\n')


@lru_cache
def config():
    return json.loads(MANIFEST.read_text())


@lru_cache
def stem(kind):
    info = config()['stems'][kind]
    path = ROOT / 'public' / info['path']
    assert hashlib.sha256(path.read_bytes()).hexdigest() == info['sha256'], path
    audio = read_pcm(path, 2)
    assert len(audio) == info['frames']
    return audio


def sirens(kind, t, events, fade_at):
    """Match flight-mix.js. Overlapping calls share a single gain floor."""
    d = config()['duck']
    gain = np.clip((fade_at-t)/d['fade'], 0, 1)
    for event in events:
        start = event['at']
        end = start + event.get('item', event)['duration']
        gap = np.maximum((start-t)/d['attack'], (t-end)/d['release'])
        gain = np.minimum(gain, d['floor']+(1-d['floor'])*np.clip(gap, 0, 1))
    audio = stem(kind)
    result = np.zeros((len(t), 2))
    n = min(len(t), len(audio))
    result[:n] = audio[:n]*gain[:n, None]
    return result


if __name__ == '__main__':
    build(Path(sys.argv[1]))

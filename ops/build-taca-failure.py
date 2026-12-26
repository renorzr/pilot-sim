"""Bake TACA's fictional emergency traffic. Run via ops/qa/run.mjs with requirements-tts."""
import asyncio
import hashlib
import json
from pathlib import Path
import subprocess
import tempfile

from rescue_sirens import read_pcm, sirens
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
CAST = json.loads((ROOT / 'game/src/failure/cast.json').read_text())
RATE = 24000
SOURCES = ROOT / 'authoring/taca110'
TAKES = json.loads((SOURCES / 'takes.json').read_text())
# The emergency channel has a fixed controller and two separate rescue voices.
LINES = {
    'zh': {
        'call': ('field', 'TACA 110，新奥尔良进近，收到请回答！', '塔卡幺幺洞，新奥尔良进近，收到请回答！'),
        'land-dispatch': ('dispatch', '消防、急救，飞机在运河边的草堤出事了，立即出动！'),
        'land-reply': ('responder', '消防一号收到。正沿堤边公路赶往现场。'),
        'water-dispatch': ('dispatch', '水上救援，飞机落水，立即派艇搜索运河！'),
        'water-reply': ('responder', '救援艇收到。我们沿河岸搜索落水人员。'),
    },
    'en': {
        'call': ('responder', 'TACA 110, New Orleans Approach. Do you read?', 'Taca one one zero, New Orleans approach. Do you read?'),
        'land-dispatch': ('dispatch', 'Fire and EMS, aircraft down at the canal levee. Respond immediately.'),
        'land-reply': ('field', 'Engine One, copy. Approaching the levee by the service road.'),
        'water-dispatch': ('dispatch', 'Marine rescue, aircraft in the canal. Launch search boats now.'),
        'water-reply': ('field', 'Rescue boat copies. Searching along the bank for survivors.'),
    },
}


async def speech(stage, lang, key):
    speaker, text, *reading = LINES[lang][key]
    voice = CAST[lang][speaker].copy()
    actor = voice.pop('id')
    spoken = reading[0] if reading else text
    saved = TAKES.get(f'{lang}-{key}')
    if saved and (saved['voice'], saved['spokenText']) == (actor, spoken):
        path = SOURCES / f'{lang}-{key}.flac'
        assert hashlib.sha256(path.read_bytes()).hexdigest() == saved['sha256']
        return read_pcm(path, 1)[:, 0], dict(text=text, spokenText=spoken, voice=actor), saved['at']
    import edge_tts
    path = stage / f'{lang}-{key}.mp3'
    if not path.exists():
        await edge_tts.Communicate(spoken, **voice).save(str(path))
    # Measure each filtered take on the same PCM timeline used for the final mix.
    raw = subprocess.check_output([
        'ffmpeg', '-v', 'error', '-i', str(path), '-af',
        'highpass=f=340,lowpass=f=3100,acompressor=threshold=0.12:ratio=5,loudnorm=I=-18:TP=-3:LRA=7',
        '-ar', str(RATE), '-ac', '1', '-f', 'f32le', '-'])
    samples = np.frombuffer(raw, dtype='<f4')
    active = np.flatnonzero(abs(samples) > .009)
    clip = samples[max(0, active[0]-1200):active[-1]+2400]
    return clip, dict(text=text, spokenText=spoken, voice=actor), None


def bake(lang, kind, takes, stage):
    events, chunks = [], []
    cursor = int(1.396 * RATE)
    reuse_timing = True
    for name, role in [('call', 'tower'), ('dispatch', 'dispatch'),
                       ('reply', 'marine' if kind == 'water' else 'rescue')]:
        samples, info, at = takes['call' if name == 'call' else f'{kind}-{name}']
        reuse_timing = reuse_timing and at is not None
        if reuse_timing:
            cursor = round(at * RATE)
        events.append(dict(id=name, role=role, at=round(cursor/RATE, 3),
                           duration=round(len(samples)/RATE, 3), **info))
        chunks.append((cursor, samples))
        cursor += len(samples) + int(.55 * RATE)

    t = np.arange(cursor + int(.65 * RATE)) / RATE
    envelope = np.minimum(1, np.minimum(t/.45, (t[-1]-t)/1.2))
    channel = np.random.default_rng(110).normal(0, .004, len(t))
    mix = np.zeros_like(t)
    for start, samples in chunks:
        end = start + len(samples)
        mix[start:end] = samples
        # Keep the local carrier and short squelch tails.
        envelope *= np.clip(np.maximum(start/RATE-t, t-end/RATE)/.18, .32, 1)
        channel[end:end+1800] *= 6
    stereo = (mix + channel * envelope)[:, None] + sirens(kind, t, events, t[-1])
    stereo *= min(1, .78 / np.max(abs(stereo)))
    # A seekable output carries gapless timing. The authored offsets already
    # include the original lead-in, so no second encoder delay is added.
    with tempfile.TemporaryDirectory(dir=stage) as temp:
        baked = Path(temp) / 'mix.mp3'
        subprocess.run([
            'ffmpeg', '-v', 'error', '-f', 'f32le', '-ar', str(RATE), '-ac', '2', '-i', '-',
            '-map_metadata', '-1', '-b:a', '80k', str(baked)],
            input=stereo.astype('<f4').tobytes(), check=True)
        data = baked.read_bytes()
    sha = hashlib.sha256(data).hexdigest()
    path = f'assets/history/taca110/{kind}-{lang}-{sha[:16]}.mp3'
    output = ROOT / 'public' / path
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_bytes(data)
    duration = len(read_pcm(output, 2)) / RATE
    return dict(path=path, sha256=sha, bytes=len(data), kind=kind, events=events,
                duration=round(duration, 3), revealAt=round(duration, 3))


async def build(stage):
    mixes = {}
    for lang, lines in LINES.items():
        takes = {key: await speech(stage, lang, key) for key in lines}
        mixes[lang] = {kind: bake(lang, kind, takes, stage) for kind in ('land', 'water')}
    manifest = ROOT / 'game/src/history/taca110/failure-assets.json'
    manifest.write_text(json.dumps(mixes, ensure_ascii=False, indent=2) + '\n')


if __name__ == '__main__':
    from qa_sources import batch_path
    with tempfile.TemporaryDirectory(dir=batch_path('taca110')) as stage:
        asyncio.run(build(Path(stage)))

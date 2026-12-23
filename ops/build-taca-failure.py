"""Bake TACA's fictional emergency traffic. Run via ops/qa/run.mjs with requirements-tts."""
import asyncio
import hashlib
import json
from pathlib import Path
import subprocess
import tempfile

import edge_tts
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
CAST = json.loads((ROOT / 'game/src/failure/cast.json').read_text())
RATE = 24000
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
    return clip, dict(text=text, spokenText=spoken, voice=actor)


def bake(lang, kind, takes):
    events, chunks = [], []
    cursor = int(1.35 * RATE)
    for name, role in [('call', 'tower'), ('dispatch', 'dispatch'),
                       ('reply', 'marine' if kind == 'water' else 'rescue')]:
        samples, info = takes['call' if name == 'call' else f'{kind}-{name}']
        events.append(dict(id=name, role=role, at=round(cursor/RATE, 3),
                           duration=round(len(samples)/RATE, 3), **info))
        chunks.append((cursor, samples))
        cursor += len(samples) + int(.55 * RATE)

    t = np.arange(cursor + int(.65 * RATE)) / RATE
    sweep = 730 + 265 * np.sin(2*np.pi*.34*t)
    phase = np.cumsum(sweep) * (2*np.pi/RATE)
    siren = np.sin(phase) + .22*np.sin(phase*2)
    envelope = np.minimum(1, np.minimum(t/.45, (t[-1]-t)/1.2))
    channel = np.random.default_rng(110).normal(0, .004, len(t))
    mix = np.zeros_like(t)
    for start, samples in chunks:
        end = start + len(samples)
        mix[start:end] = samples
        # Duck the siren around transmissions and add short squelch tails.
        envelope *= np.clip(np.maximum(start/RATE-t, t-end/RATE)/.18, .32, 1)
        channel[end:end+1800] *= 6
    mix += (siren*.065 + channel) * envelope
    data = subprocess.check_output([
        'ffmpeg', '-v', 'error', '-f', 'f32le', '-ar', str(RATE), '-i', '-',
        '-map_metadata', '-1', '-b:a', '64k', '-f', 'mp3', '-'], input=mix.astype('<f4').tobytes())
    sha = hashlib.sha256(data).hexdigest()
    path = f'assets/history/taca110/{kind}-{lang}-{sha[:16]}.mp3'
    output = ROOT / 'public' / path
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_bytes(data)
    # A pipe-encoded MP3 has no gapless header. Measure encoder delay against
    # the filtered call on the decoded stream before publishing subtitle times.
    decoded = np.frombuffer(subprocess.check_output([
        'ffmpeg', '-v', 'error', '-i', str(output), '-f', 'f32le', '-']), dtype='<f4')
    start, call = chunks[0]
    ref = call[:RATE//2]
    delay = int(np.argmax(np.correlate(decoded[start:start+len(ref)+RATE//10], ref, 'valid')))
    for event, (at, _) in zip(events, chunks):
        event['at'] = round((at + delay)/RATE, 3)
    duration = float(subprocess.check_output([
        'ffprobe', '-v', 'error', '-show_entries', 'format=duration',
        '-of', 'default=nw=1:nk=1', str(output)]))
    return dict(path=path, sha256=sha, bytes=len(data), kind=kind, events=events,
                duration=round(duration, 3), revealAt=round(duration, 3))


async def build(stage):
    mixes = {}
    for lang, lines in LINES.items():
        takes = {key: await speech(stage, lang, key) for key in lines}
        mixes[lang] = {kind: bake(lang, kind, takes) for kind in ('land', 'water')}
    manifest = ROOT / 'game/src/history/taca110/failure-assets.json'
    manifest.write_text(json.dumps(mixes, ensure_ascii=False, indent=2) + '\n')


if __name__ == '__main__':
    from qa_sources import batch_path
    with tempfile.TemporaryDirectory(dir=batch_path('taca110')) as stage:
        asyncio.run(build(Path(stage)))

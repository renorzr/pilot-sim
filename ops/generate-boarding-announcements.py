"""Offline boarding mix. Requires numpy, scipy, FFmpeg with Rubber Band and (for new lines) edge-tts."""
import argparse
import asyncio
import hashlib
import json
from pathlib import Path
import subprocess

import numpy as np
from scipy import signal

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / 'qa/boarding'
OUT = ROOT / 'public/assets/boarding-announcements'
INDEX = ROOT / 'game/src/audio/boarding-clips.json'
RATE = 24000
SHARED = INDEX.with_name('boarding-sounds.json')
PROFILE = 'terminal-v2'
# Matched across the Chinese phrases of the approved YJ1101 mix.
TEMPO = .81


def digest(data):
    return hashlib.sha256(data).hexdigest()


async def synthesize(line):
    raw = CACHE / (digest(json.dumps(line, sort_keys=True).encode()) + '.mp3')
    if raw.exists():
        return raw
    import edge_tts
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


def decode(path, channels=1, filters='anull'):
    data = subprocess.check_output(['ffmpeg', '-v', 'error', '-filter_threads', '1', '-i', path,
                                    '-af', filters, '-ar', str(RATE), '-ac', str(channels), '-f', 'f32le', '-'])
    return np.frombuffer(data, '<f4').reshape(-1, channels).squeeze()


def encode(name, audio, extension):
    tmp = CACHE / (name + extension)
    channels = 1 if audio.ndim == 1 else audio.shape[1]
    options = ['-b:a', '64k'] if extension == '.mp3' else ['-sample_fmt', 's16']
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(RATE), '-ac', str(channels),
                    '-i', '-', *options, tmp], input=audio.astype('<f4').tobytes(), check=True)
    pcm = decode(tmp, channels)
    peak = np.max(abs(pcm))
    # LAME can pad the final MP3 frame. Index the actual decoded tail.
    padding = 576 if extension == '.mp3' else 0
    if not 0 <= len(pcm)-len(audio) <= padding or peak > (.21 if name == 'terminal' else .77):
        raise ValueError(f'{name}: encoded length {len(pcm)}/{len(audio)}, peak {peak:.3f}')
    sha = digest(tmp.read_bytes())
    path = OUT / (sha[:20] + extension)
    tmp.replace(path)
    return dict(sha256=sha, bytes=path.stat().st_size, seconds=round(len(pcm)/RATE, 3))


def rms(data):
    return np.sqrt(np.mean(data**2))


def shared(terminal, chime):
    # Discard recorder startup. Blend the last second into the first with
    # equal power. The wrap itself is now two adjacent samples of the take.
    bed = decode(terminal, 2)[int(.28*RATE):int(17.98*RATE)].astype(float)
    phase = np.linspace(0, np.pi/2, RATE)[:, None]
    bed[:RATE] = bed[-RATE:] * np.cos(phase) + bed[:RATE] * np.sin(phase)
    bed = bed[:-RATE]
    bed = .20*np.tanh(bed*(.035/.20)/rms(bed))
    tone = decode(chime, 2)[int(.46*RATE):int(3.21*RATE)].astype(float)
    tone[-1200:] *= np.linspace(1, 0, 1200)[:, None]
    tone *= .59/np.max(abs(tone))
    sounds = dict(terminal=encode('terminal', bed, '.flac'), chime=encode('chime', tone, '.flac'))
    SHARED.write_text(json.dumps(sounds, indent=2) + '\n')


def hall():
    # Early reflections followed by a diffuse, progressively quieter tail.
    t = np.arange(RATE)/RATE
    tail = np.random.default_rng(1101).standard_normal(RATE) * np.exp(-5*t)
    tail[t < .045] = 0
    tail = signal.sosfilt(signal.butter(2, 4100, fs=RATE, output='sos'), tail)
    tail *= .37/np.linalg.norm(tail)
    tail[0] = 1
    for delay, gain in [(.031, .16), (.074, -.13), (.121, .10)]:
        tail[round(delay*RATE)] += gain
    return tail


def render(number, sources):
    parts, segments = [], []
    frames = 0
    for lang, path, start, duration in sources:
        # Use the original language boundaries, never stretch a v2 mix again.
        trim = f'atrim=start={start}:duration={duration},asetpts=PTS-STARTPTS,' if duration else ''
        speech = decode(path, filters=trim + f'rubberband=tempo={TEMPO}:pitch=1')
        if parts:
            silence = np.zeros(round(.25*RATE/TEMPO))
            segments.append(silence)
            frames += len(silence)
        parts.append([lang, round(frames/RATE, 3), round(len(speech)/RATE, 3)])
        voice = signal.sosfilt(signal.butter(2, [185, 6200], 'bandpass', fs=RATE, output='sos'), speech)
        segments.append(voice/rms(voice))
        frames += len(voice)
    # Gentle PA saturation, no flight-radio distortion or dynamic ducking.
    mix = signal.fftconvolve(np.tanh(.22*np.concatenate(segments)), hall())
    mix = .71*np.tanh(mix * (.15/.71)/rms(mix[:frames]))
    return dict(**encode(number, mix, '.mp3'), parts=parts)


def identity(profile, lines):
    return digest(json.dumps([profile, lines], ensure_ascii=False, separators=(',', ':')).encode())


async def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--sounds', nargs=2, metavar=('TERMINAL', 'CHIME'))
    parser.add_argument('flights', nargs='*')
    args = parser.parse_args()
    CACHE.mkdir(parents=True, exist_ok=True)
    OUT.mkdir(parents=True, exist_ok=True)
    if args.sounds:
        shared(*args.sounds)
    plan = json.loads(subprocess.check_output(['node', 'ops/boarding-script.mjs'], cwd=ROOT))
    clips = json.loads(INDEX.read_text()) if INDEX.exists() else {}
    for item in plan:
        key, lines = item['key'], item['lines']
        number = key.split('/')[-1]
        if args.flights and number not in args.flights:
            continue
        old = clips.get(key)
        sources = []
        if old:
            path = OUT / (old['sha256'][:20] + '.mp3')
            if path.exists() and path.stat().st_size == old['bytes'] and digest(path.read_bytes()) == old['sha256']:
                if old['script'] == identity(PROFILE, lines):
                    continue
                if old['script'] == identity('terminal-v1', lines):
                    sources = [(lang, path, start, length) for lang, start, length in old['parts']]
        if not sources:
            sources = [(line['lang'], await synthesize(line), 0, None) for line in lines]
        clip = render(number, sources)
        clips[key] = dict(script=identity(PROFILE, lines), **clip)
        tmp = INDEX.with_suffix('.tmp')
        tmp.write_text(json.dumps(dict(sorted(clips.items())), indent=2) + '\n')
        tmp.replace(INDEX)
        print(key, clip['parts'], flush=True)


if __name__ == '__main__':
    asyncio.run(main())

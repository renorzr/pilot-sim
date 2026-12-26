"""Offline mastering check. Decode one published mix at a time, including TACA."""
import json
import subprocess

import numpy as np

from rescue_sirens import ROOT, RATE, ffmpeg, stem


def check(item, kind):
    path = ROOT / 'public' / item['path']
    meta = json.loads(subprocess.check_output([
        'ffprobe', '-v', 'error', '-show_entries', 'stream=channels,sample_rate',
        '-of', 'json', str(path)]))['streams']
    assert len(meta) == 1 and meta[0]['channels'] == 2 and int(meta[0]['sample_rate']) == RATE, path
    # Oversample to check reconstructed peaks, then compare the stereo side
    # channel with the matching stem. A mono render or an old mix must fail.
    raw = ffmpeg('-i', path, '-ar', RATE*2, '-f', 'f32le', '-')
    audio = np.frombuffer(raw, '<f4').reshape(-1, 2)
    duration = len(audio)/(2*RATE)
    assert abs(duration-item['duration']) < .08, (path, duration)
    assert all(0 <= e['at'] and e['at']+e['duration'] <= duration+.001 for e in item['events']), path
    peak = np.max(abs(audio))
    assert 0 < peak < .99, (path, peak)
    ref = stem(kind)
    n = min(len(ref), len(audio)//2)
    side = audio[:n*2:2, 0] - audio[:n*2:2, 1]
    target = ref[:n, 0] - ref[:n, 1]
    similarity = np.dot(side, target)/(np.linalg.norm(side)*np.linalg.norm(target))
    assert similarity > .025, (path, similarity)
    return peak, similarity


def mixes():
    for manifest in ('failure/voice-assets', 'history/rescue-assets', 'history/taca110/failure-assets'):
        bank = json.loads((ROOT / 'game/src' / (manifest+'.json')).read_text())
        for language in bank.get('mixes', bank).values():
            for item in language.values():
                kind = item.get('kind', 'water')
                if kind != 'procedural':
                    yield item, kind


if __name__ == '__main__':
    results = [check(item, kind) for item, kind in mixes()]
    print(f'{len(results)} stereo mixes, max peak {max(results)[0]:.4f}, '
          f'minimum side correlation {min(r[1] for r in results):.4f}')

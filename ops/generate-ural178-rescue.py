"""Render independent VHF calls so skipping cannot start the next speaker."""
import asyncio
import hashlib
import json
import pathlib
import subprocess

import edge_tts

ROOT = pathlib.Path(__file__).resolve().parents[1]
STAGE = ROOT / 'qa/ural-rescue'
DEST = ROOT / 'public/assets/history/ural178'
CAST = json.loads((ROOT / 'game/src/failure/cast.json').read_text())
LINES = [
    ('dispatch', '各救援单位，乌拉尔幺七八在机场外迫降。立即前往现场。',
     'All units, Ural one seven eight is down outside the airport. Respond immediately.'),
    ('responder', '现场报告，乘客正在撤离。请派救护车到田边接应。',
     'On scene. Passengers are evacuating. Send ambulances to the edge of the field.'),
    ('responder', '乌拉尔幺七八，客舱已清空。两百三十三人全部撤离，伤员正在接受救治。',
     'Ural one seven eight, cabin clear. All two hundred thirty-three evacuated. Medics are treating the injured.'),
]


RIVER = {
    'zh': '救援艇已抵达莫斯科河迫降地点。乘客正在撤离，请派救护车到岸边接应。',
    'en': 'Rescue boats are alongside on the Moskva River. Passengers are evacuating. Send ambulances to the riverbank.',
}


async def render(language, index, role, text):
    profile = CAST[language][role].copy()
    voice = profile.pop('id')
    digest = hashlib.sha256(json.dumps([profile, text]).encode()).hexdigest()
    raw = STAGE / (digest + '.mp3')
    if not raw.exists():
        tmp = raw.with_suffix('.tmp')
        await edge_tts.Communicate(text, **profile).save(str(tmp))
        tmp.replace(raw)
    # Measure decoded samples (including the carrier lead and tail) at 24 kHz.
    def ffmpeg(*args, data=None):
        return subprocess.check_output(['ffmpeg', '-v', 'error', '-threads', '1', *args], input=data)
    speech = ffmpeg('-i', str(raw), '-af', 'highpass=f=320,lowpass=f=2700,acompressor=threshold=0.06:ratio=5:attack=2:release=90,loudnorm=I=-18:TP=-2:LRA=7',
                    '-ar', '24000', '-ac', '1', '-f', 's16le', '-')
    lead = 1 if index == 0 else .55
    pcm = bytes(round(48000 * lead)) + speech + bytes(9600)
    out = STAGE / 'call.mp3'
    ffmpeg('-y', '-ar', '24000', '-ac', '1', '-f', 's16le', '-i', '-',
           '-f', 'lavfi', '-i', 'anoisesrc=amplitude=0.014:sample_rate=24000:seed=178',
           '-filter_complex', '[1:a]highpass=f=650,lowpass=f=2600[n];[0:a][n]amix=inputs=2:duration=first:normalize=0',
           '-b:a', '64k', str(out), data=pcm)
    assert len(ffmpeg('-i', str(out), '-f', 's16le', '-')) == len(pcm)
    audio = out.read_bytes()
    sha = hashlib.sha256(audio).hexdigest()
    path = DEST / f'rescue-{language}-{index}-{sha[:16]}.mp3'
    path.write_bytes(audio)
    return dict(path=str(path.relative_to(ROOT / 'public')), sha256=sha, duration=len(pcm)/48000,
                events=[dict(id=f'ural178-{index}', role=role, profile=role, voice=voice,
                             text=text, at=lead, duration=len(speech)/48000)])


async def main():
    STAGE.mkdir(exist_ok=True, parents=True)
    calls, river = {}, {}
    for language, column in [('zh', 1), ('en', 2)]:
        calls[language] = [await render(language, i, line[0], line[column]) for i, line in enumerate(LINES)]
        river[language] = await render(language, 1, 'responder', RIVER[language])
        river[language]['events'][0]['id'] = 'ural178-river-1'
    (ROOT / 'game/src/history/ural178/river.json').write_text(json.dumps(river, ensure_ascii=False, indent=2)+'\n')
    (ROOT / 'game/src/history/ural178/rescue.json').write_text(json.dumps(calls, ensure_ascii=False, indent=2)+'\n')


if __name__ == '__main__':
    asyncio.run(main())

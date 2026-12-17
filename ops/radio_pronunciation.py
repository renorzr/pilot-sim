"""Share the JS pronunciation table with offline Python recording tools."""
import functools
import hashlib
import json
from pathlib import Path
import subprocess

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = """
import {spokenText,synthesisText} from './ops/lib/radio-pronunciation.mjs';
const spoken=spokenText(process.argv[1],process.argv[2]);
console.log(JSON.stringify([spoken,synthesisText(spoken)]));
"""

@functools.lru_cache(maxsize=None)
def reading(text, language):
    return json.loads(subprocess.check_output(
        ['node', '--input-type=module', '-e', SCRIPT, '--', text, language], cwd=ROOT))

# Only the marked spans are read as radio fields. Preserve ordinary numbers
# (engine numbers, crew dialogue), punctuation and the historical callsign.
FLIGHTS = {
    'us1549': ('1549', '1549', 'fifteen forty-nine'),
    'qf32': ('32', '32', 'three two'),
    'sichuan': ('8633', '八六三三', 'eight six three three'),
    'cx780': ('780', '七八零', 'seven eight zero'),
}
EVENTS = {
    'us1549': 'opening-0 opening-1 mayday-0 lga-0 alternatives-0 hudson-0 hudson-unable-0',
    'qf32': 'opening-tower opening-pilot mayday holding long-final goaround stopped search-tower',
    'sichuan': 'opening-tower opening-pilot mayday blind-call contact clearance goaround stop medical failure-call',
    'cx780': 'mayday clearance rescue hot-brakes brake-fire',
}
RUNWAYS = {
    ('qf32','long-final'): ('20C','20C','two zero centre'),
    ('sichuan','clearance'): ('02R','零二右','zero two right'),
    ('cx780','clearance'): ('07L','零七左','zero seven left'),
}
FIELDS_SCRIPT = """
import {readRadio,synthesisText} from './ops/lib/radio-pronunciation.mjs';
const [text,lang,fields]=JSON.parse(process.argv[1]);
let spoken=text, input=text;
for(const [kind,value,span] of fields){
  if(!spoken.includes(span))throw Error('Missing '+kind+' span '+span);
  const word=readRadio(kind,value,lang);
  spoken=spoken.replaceAll(span,word);
  input=input.replaceAll(span,synthesisText(word).toLowerCase());
}
console.log(JSON.stringify([spoken,input]));
"""

@functools.lru_cache(maxsize=None)
def history_reading(scene, event, language, text, channel='vhf'):
    if channel != 'vhf':
        return text, text
    fields = []
    def mark(kind, spec):
        value, zh, en = spec
        fields.append((kind, value, zh if language == 'zh' else en))
    if event in EVENTS.get(scene, '').split():
        mark('flight', FLIGHTS[scene])
    if (scene, event) in RUNWAYS:
        mark('runway', RUNWAYS[scene, event])
    if not fields:
        return text, text
    return json.loads(subprocess.check_output(
        ['node', '--input-type=module', '-e', FIELDS_SCRIPT, '--',
         json.dumps([text, language, fields])], cwd=ROOT))


def verified_recording(item):
    path = ROOT / 'public' / item['path']
    if not path.is_file() or path.stat().st_size != item['bytes']:
        return False
    digest = hashlib.sha256()
    with path.open('rb') as stream:
        for chunk in iter(lambda: stream.read(65536), b''):
            digest.update(chunk)
    return digest.hexdigest() == item['sha256']


def reusable_take(prior, identity, actor, caption, standard, spoken, reference):
    """Migrate an approved take only when its original TTS input still matches."""
    if not prior or prior['actor'] != actor or prior['text'] != caption:
        return False
    if prior['referenceId'] != reference or not verified_recording(prior):
        return False
    if 'fingerprint' in prior:
        return (prior['fingerprint'] == identity and prior['spokenText'] == standard
                and prior['synthesisText'] == spoken)
    if prior['spokenText'] != spoken:
        return False
    if standard != spoken:
        prior.update(spokenText=standard, synthesisText=spoken, fingerprint=identity)
    return True

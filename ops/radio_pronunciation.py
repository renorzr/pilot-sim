"""Share the JS pronunciation table with offline Python recording tools."""
import functools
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

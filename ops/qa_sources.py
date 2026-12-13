"""Pinned authoring inputs and workspace-local staging for migrated QA tools."""
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import stat
import tarfile
import tempfile

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / 'authoring/qa-sources'
LOCK = ROOT / 'ops/assets/qa-source-lock.json'


def batch_path(name, *, file=False):
    value = os.environ.get('PILOT_QA_RUN_DIR')
    if not value:
        raise SystemExit('Run this tool through node ops/qa/run.mjs run -- <command>')
    batch = Path(value)
    expected = [os.environ[key] for key in ('WORKBENCH_SOURCE_DIR', 'GITHUB_WORKSPACE')
                if os.environ.get(key)]
    if (batch.parent != ROOT / 'qa/runs' or batch.resolve() != batch
            or any(Path(checkout).resolve() != ROOT for checkout in expected)
            or not Path.cwd().resolve().is_relative_to(ROOT)):
        raise ValueError('QA output is outside this checkout')
    with os.fdopen(os.open(batch / 'run.json', os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)) as handle:
        info = os.fstat(handle.fileno())
        if not stat.S_ISREG(info.st_mode) or info.st_nlink != 1 or info.st_size > 32 * 1024 * 1024:
            raise ValueError('Invalid QA batch manifest')
        record = json.load(handle)
    if (record['version'] != 1 or record['workspace'] != str(ROOT)
            or record['id'] != batch.name or record['status'] != 'running'):
        raise ValueError('QA batch has no active manifest')
    destination = batch / name
    if (destination.resolve() != destination or not destination.is_relative_to(batch)
            or destination.is_relative_to(batch / 'run.json')):
        raise ValueError('Invalid batch output path')
    if file:
        if destination == batch:
            raise ValueError('QA output file must be inside the batch')
        info = destination.lstat() if destination.exists() else None
        if info and (not stat.S_ISREG(info.st_mode) or info.st_nlink != 1):
            raise ValueError('Unsafe QA output file')
        destination.parent.mkdir(parents=True, exist_ok=True)
    else:
        destination.mkdir(parents=True, exist_ok=True)
    return destination


def pinned_map(name, staging):
    record = next(record for record in json.loads(LOCK.read_text())['sources']
                  if record['path'] == 'authoring/qa-sources/maps/' + name)
    source = ROOT / record['path']
    target = staging / name if 'parts' in record else source
    if not target.exists() and 'parts' in record:
        with tempfile.NamedTemporaryFile(dir=target.parent, delete=False) as output:
            temporary = Path(output.name)
            try:
                digest = hashlib.sha256()
                for part in record['parts']:
                    with (ROOT / part).open('rb') as stream:
                        for block in iter(lambda: stream.read(1024 * 1024), b''):
                            digest.update(block)
                            output.write(block)
                if digest.hexdigest() != record['sha256']:
                    raise ValueError(f'Authoring source changed: {name}')
                output.close()
                temporary.replace(target)
            finally:
                temporary.unlink(missing_ok=True)
    with target.open('rb') as stream:
        if hashlib.file_digest(stream, 'sha256').hexdigest() != record['sha256']:
            raise ValueError(f'Authoring source changed: {name}')
    return target


def read_review_input(name):
    if not re.fullmatch(r'review\.json|[a-f0-9]{64}-(?:base|tiny)-alignment\.json', name):
        raise ValueError('Invalid radio review input name')
    with tarfile.open(ASSETS / 'radio/phrase-review.tar.gz', 'r:gz') as archive:
        try:
            member = archive.getmember(name)
        except KeyError:
            return None
        if not member.isfile():
            raise ValueError(f'Invalid radio review member: {name}')
        with archive.extractfile(member) as stream:
            return json.load(stream)


def stage_pilot_sources(output):
    output.mkdir()
    (output / 'raw').mkdir()
    with tarfile.open(ASSETS / 'radio/pilot-takes.tar.gz', 'r:gz') as archive:
        for member in archive:
            if not member.isfile() or not re.fullmatch(
                    r'pilot-voices\.json|raw/(?:take-\d{4}|[a-f0-9]{64})\.(?:mp3|json)', member.name):
                raise ValueError(f'Invalid pilot source member: {member.name}')
            with archive.extractfile(member) as stream, (output / member.name).open('xb') as dest:
                shutil.copyfileobj(stream, dest)

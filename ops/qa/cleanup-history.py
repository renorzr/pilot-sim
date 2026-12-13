"""One-time cleanup of explicitly reviewed legacy QA files on Linux."""
import argparse
from contextlib import ExitStack, contextmanager
import fcntl
import json
import os
from pathlib import Path
import re
import stat
import subprocess
import sys
import uuid

FLAGS = os.O_DIRECTORY | os.O_NOFOLLOW | os.O_CLOEXEC
EVIDENCE = {'.log', '.memory', '.exit', '.png', '.jpg', '.webp', '.jsonl', '.webm', '.wav', '.mp3'}
PROTECTED = {'runs', 'source', 'raw', 'original', 'originals', 'inputs', 'backups', '.secrets'}


@contextmanager
def directory(name, parent=None):
    fd = os.open(name, FLAGS, dir_fd=parent)
    try:
        yield fd
    finally:
        os.close(fd)


def mount_id(fd):
    return next(line.split()[1] for line in Path(f'/proc/self/fdinfo/{fd}').read_text().splitlines()
                if line.startswith('mnt_id:'))


def identity(info):
    return [str(value) for value in (info.st_dev, info.st_ino, info.st_mtime_ns, info.st_ctime_ns)]


def legacy_path(value):
    parts = value.split('/')
    if not value or any(part in {'', '.', '..'} or part.startswith('.') for part in parts):
        raise ValueError('Invalid relative QA path')
    return parts


def process_reference(root):
    # The operator also holds the maintenance window for non-cooperating
    # writers and checks references which do not have a local process.
    boundary = os.fsencode(root)
    ancestors = {os.getpid()}
    pid = os.getppid()
    while pid > 1 and pid not in ancestors:
        ancestors.add(pid)
        try:
            status = Path(f'/proc/{pid}/status').read_text()
            pid = int(next(line.split()[1] for line in status.splitlines() if line.startswith('PPid:')))
        except FileNotFoundError:
            break
    for proc in Path('/proc').iterdir():
        if not proc.name.isdecimal() or int(proc.name) in ancestors:
            continue
        values = []
        try:
            if proc.stat().st_uid != os.getuid():
                continue
            values = (proc / 'cmdline').read_bytes().split(b'\0')
            if not any(values):
                continue
            for name in [proc / 'cwd', *(proc / 'fd').iterdir()]:
                try:
                    values.append(os.fsencode(os.readlink(name)))
                except FileNotFoundError:
                    continue
            if any(value == boundary or value.startswith(boundary+b'/') or b'='+boundary+b'/' in value
                   for value in values):
                return f'Process {proc.name} still references checkout'
        except (FileNotFoundError, ProcessLookupError):
            continue
        except PermissionError:
            # A non-dumpable process still has a readable command line on Linux.
            if any(boundary in value for value in values):
                return f'Cannot verify process {proc.name}'
    return None


def process_entry(entry, qa, mount, protected, applying, qa_path, approved):
    name = entry['path']
    parts = legacy_path(name)
    if any(part.lower() in PROTECTED for part in parts) or any(
            name == path or name.startswith(path + '/') for path in protected):
        return {'path': name, 'reason': 'Protected original, run or retained reference'}
    if Path(name).suffix.lower() not in EVIDENCE and not (
            {'dist', 'build', 'artifact', 'release'}.intersection(parts[:-1])
            and Path(name).suffix.lower() in {'.js', '.css', '.wasm', '.html', '.map', '.json', '.tgz'}):
        return {'path': name, 'reason': 'File type requires source or tool review'}
    with ExitStack() as stack:
        parent = qa
        for component in parts[:-1]:
            parent = stack.enter_context(directory(component, parent))
            if mount_id(parent) != mount:
                return {'path': name, 'reason': 'Mounted subtree'}
        filename = parts[-1]
        info = os.stat(filename, dir_fd=parent, follow_symlinks=False)
        if not stat.S_ISREG(info.st_mode) or info.st_nlink != 1 or identity(info) != entry['identity']:
            return {'path': name, 'reason': 'File identity changed or file is linked'}
        # A bind-mounted regular file has the same st_dev and inode as its source.
        with os.fdopen(os.open(filename, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=parent), 'rb') as handle:
            if mount_id(handle.fileno()) != mount or identity(os.fstat(handle.fileno())) != entry['identity']:
                return {'path': name, 'reason': 'Mounted or replaced file'}
        if not applying:
            return {'path': name, 'candidateBytes': info.st_blocks * 512}
        approved()
        if Path(os.readlink(f'/proc/self/fd/{parent}')) != qa_path.joinpath(*parts[:-1]):
            return {'path': name, 'reason': 'Parent directory moved'}
        # Atomically take ownership of the reviewed directory entry. Unlink
        # only after checking that the claimed entry is still the reviewed file.
        claim = '.qa-cleanup-' + uuid.uuid4().hex
        os.rename(filename, claim, src_dir_fd=parent, dst_dir_fd=parent)
        current = os.stat(claim, dir_fd=parent, follow_symlinks=False)
        if (not stat.S_ISREG(current.st_mode) or current.st_nlink != 1 or
                identity(current)[:3] != entry['identity'][:3] or current.st_size != info.st_size):
            return {'path': name, 'reason': 'Entry changed during claim', 'preservedAs': '/'.join([*parts[:-1], claim])}
        os.unlink(claim, dir_fd=parent)
        return {'path': name, 'releasedBytes': current.st_blocks * 512}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('script_checkout', type=Path)
    parser.add_argument('--project', type=Path)
    parser.add_argument('--approval', required=True, type=Path)
    parser.add_argument('--apply', action='store_true')
    parser.add_argument('--quiescent', action='store_true',
                        help='confirm an exclusive maintenance window and current external reference review')
    args = parser.parse_args()
    root = (args.project or args.script_checkout).resolve()
    if subprocess.check_output(['git', '-C', root, 'rev-parse', '--show-toplevel'], text=True).strip() != str(root):
        parser.error('Use the root of a Git checkout')
    qa_path = root / 'qa'
    approval = args.approval.resolve()
    if approval.is_relative_to(qa_path):
        parser.error('Keep the approval file outside qa')
    if args.apply and (not args.quiescent or root != args.script_checkout or Path.cwd() != root):
        parser.error('Apply from the owning checkout in an exclusive maintenance window')
    contents = approval.read_bytes()
    review = json.loads(contents)
    if review['version'] != 1 or review['checkout'] != str(root):
        parser.error('Approval belongs to another checkout')
    protected = review['protected']
    for path in protected:
        legacy_path(path)
    entries = review['approved']
    if len({entry['path'] for entry in entries}) != len(entries):
        parser.error('Repeated approval paths')
    tracked = {
        os.fsdecode(path.removeprefix(b'qa/'))
        for path in subprocess.check_output(
            ['git', '-C', root, 'ls-files', '-z', '--', 'qa/']).split(b'\0')
        if path
    }
    protected = [*protected, *tracked]
    if args.apply and (reference := process_reference(root)):
        parser.error(reference)

    def current_approval():
        if approval.read_bytes() != contents:
            raise RuntimeError('Approval or protected references changed')

    allocated_before = 0
    results = []
    with directory(root) as checkout, directory('qa', checkout) as qa:
        if mount_id(qa) != mount_id(checkout):
            parser.error('Mounted QA directory')
        # The directory lock creates no marker in the historical tree.
        fcntl.flock(qa, (fcntl.LOCK_EX if args.apply else fcntl.LOCK_SH) | fcntl.LOCK_NB)
        mount = mount_id(qa)
        for entry in entries:
            try:
                row = process_entry(entry, qa, mount, protected, args.apply, qa_path, current_approval)
            except FileNotFoundError:
                row = {'path': entry['path'], 'reason': 'Already absent'}
            except (OSError, ValueError) as error:
                row = {'path': entry['path'], 'reason': str(error)}
            results.append(row)
            allocated_before += row.get('candidateBytes', row.get('releasedBytes', 0))
    print(json.dumps({'mode': 'apply' if args.apply else 'dry-run', 'reviewedBytes': allocated_before,
                      'releasedBytes': sum(row.get('releasedBytes', 0) for row in results), 'results': results},
                     indent=2))


if __name__ == '__main__':
    try:
        main()
    except (OSError, RuntimeError, KeyError, ValueError) as error:
        sys.exit(str(error))

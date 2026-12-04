"""Execute the actual workflow credential setup in an isolated home fixture."""
import configparser
import os
import pathlib
import re
import stat
import tempfile
import textwrap
import unittest
from unittest.mock import patch

ROOT = pathlib.Path(__file__).resolve().parents[2]
WORKFLOW = ROOT / '.github/workflows/pages.yml'
match = re.search(r"          python3 - <<'PY'\n(.*?)          PY\n", WORKFLOW.read_text(), re.S)
assert match, 'Missing CI credential configuration block'
SETUP = compile(textwrap.dedent(match[1]), str(WORKFLOW), 'exec')


class CredentialSetupTests(unittest.TestCase):
    def test_config_is_valid_and_private_before_credentials_are_written(self):
        with tempfile.TemporaryDirectory(prefix='pilot-ci-credentials-') as tmp:
            directory = pathlib.Path(tmp)
            with patch.object(pathlib.Path, 'home', return_value=directory), patch.dict(os.environ, {
                'OSS_ACCESS_KEY_ID': 'test-upload-id',
                'OSS_ACCESS_KEY_SECRET': 'test-upload-secret',
            }):
                exec(SETUP, {})
            path = directory / '.ossutilconfig'
            self.assertEqual(stat.S_IMODE(path.stat().st_mode), 0o600)
            config = configparser.ConfigParser()
            config.read(path)
            self.assertEqual(config['default']['accesskeyid'], 'test-upload-id')
            self.assertEqual(config['default']['accesskeysecret'], 'test-upload-secret')
            self.assertEqual(config['default']['region'], 'cn-hangzhou')

    def test_an_existing_configuration_is_never_overwritten(self):
        with tempfile.TemporaryDirectory(prefix='pilot-ci-credentials-') as tmp:
            directory = pathlib.Path(tmp)
            path = directory / '.ossutilconfig'
            path.write_text('existing configuration')
            with patch.object(pathlib.Path, 'home', return_value=directory), patch.dict(os.environ, {
                'OSS_ACCESS_KEY_ID': 'test-upload-id',
                'OSS_ACCESS_KEY_SECRET': 'test-upload-secret',
            }):
                with self.assertRaises(FileExistsError):
                    exec(SETUP, {})
            self.assertEqual(path.read_text(), 'existing configuration')


if __name__ == '__main__':
    unittest.main()

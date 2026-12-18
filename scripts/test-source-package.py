"""Run with Python 3.9+ and Node on a clean checkout. Uses only a private temporary tree."""
import hashlib
import json
import os
from pathlib import Path
import runpy
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest
import zipfile

ROOT = Path(__file__).resolve().parents[1]
POLICY = runpy.run_path(str(ROOT / 'scripts/audit-public-source.py'))
PUBLIC = POLICY['REQUIRED']
MANIFEST = 'SOURCE-MANIFEST.json'


class PublicSource(unittest.TestCase):
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.work = Path(temp.name) / '原搭 source'
        for name in PUBLIC - {MANIFEST}:
            copy = self.work / name
            copy.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(ROOT / name, copy)
        self.stage = self.work / 'public stage'

    def package(self, *args, success=True):
        result = subprocess.run(
            [sys.executable, '-B', 'scripts/package-source.py', *args],
            cwd=self.work, env=dict(os.environ, PYTHONIOENCODING='ascii'),
            capture_output=True, encoding='utf-8', errors='replace')
        self.assertEqual(result.returncode == 0, success, result.stdout + result.stderr)
        return result

    def test_stage_and_archive(self):
        # A new file must be reviewed and named explicitly before publication.
        # An unpacked source tree can run this test without a Git installation.
        if (ROOT / '.git').exists() and shutil.which('git'):
            paths = subprocess.check_output(['git', 'ls-files', '-z', '--', 'app', 'scripts', 'tests'], cwd=ROOT)
            self.assertFalse(set(paths.decode('utf-8').rstrip('\0').split('\0')) - PUBLIC)
        for name in ['app/local-note.md', 'tests/private.mjs', 'scripts/scratch.mjs', 'docs/images/local.png']:
            extra = self.work / name
            extra.parent.mkdir(parents=True, exist_ok=True)
            extra.write_bytes(b'local only')
        self.package('--stage', self.stage)
        self.assertFalse((self.work / 'releases').exists())
        self.package('--stage', self.stage, success=False)
        files = {p.relative_to(self.stage).as_posix(): p.read_bytes()
                 for p in self.stage.rglob('*') if p.is_file()}
        self.assertEqual(set(files), PUBLIC)
        listed = json.loads(files[MANIFEST])['files']
        self.assertEqual([f['path'] for f in listed], sorted(PUBLIC - {MANIFEST}))
        for item in listed:
            data = files[item['path']]
            self.assertEqual(data, (self.work / item['path']).read_bytes())
            self.assertEqual(hashlib.sha256(data).hexdigest(), item['sha256'])
            self.assertEqual(len(data), item['bytes'])
        result = POLICY['audit'](self.stage)
        self.assertTrue(result['ok'], result['findings'])
        self.package()
        archive, = (self.work / 'releases').glob('*.zip')
        self.package(success=False)
        with zipfile.ZipFile(archive) as reader:
            self.assertIsNone(reader.testzip())
            self.assertEqual(reader.namelist(), sorted(PUBLIC))
            for name in files:
                self.assertEqual(reader.read(name), files[name])
        subprocess.run(['node', 'scripts/test-source-exports.mjs', self.stage], cwd=self.work, check=True)

        # A stale exported demo must fail even if the project itself is still valid.
        (self.stage / 'exports/周末放映室.html').write_bytes(b'stale')
        result = subprocess.run(['node', 'scripts/test-source-exports.mjs', self.stage],
                                cwd=self.work, capture_output=True)
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(json.loads(result.stdout)['failed'], ['exports/周末放映室.html'])

    def test_missing_and_tampered_inputs(self):
        dep = self.work / 'scripts/offscreen-select.mjs'
        original = dep.read_bytes()
        dep.unlink()
        self.package('--stage', self.stage, success=False)
        self.assertFalse(self.stage.exists())
        dep.write_bytes(original)
        marker = 'sk-' + 'a' * 30
        readme = self.work / 'README.md'
        text = readme.read_bytes()
        readme.write_bytes(marker.encode())
        problem = self.package('--stage', self.stage, success=False)
        self.assertFalse(self.stage.exists())
        self.assertIn('credential-prefix', problem.stderr)
        self.assertNotIn(marker, problem.stderr + problem.stdout)
        readme.write_bytes(text)
        self.package('--stage', self.stage)
        manifest = self.stage / MANIFEST
        contents = json.loads(manifest.read_bytes())
        extra = 'app/unreviewed.md'
        (self.stage / extra).write_bytes(b'local')
        contents['files'].append({'path': extra, 'bytes': 5, 'sha256': hashlib.sha256(b'local').hexdigest()})
        contents['files'] = [f for f in contents['files'] if f['path'] != '.gitignore']
        manifest.write_text(json.dumps(contents), encoding='utf-8')
        (self.stage / 'README.md').write_bytes(b'[case](docs/architecture.MD)')
        rules = {f['rule'] for f in POLICY['audit'](self.stage)['findings']}
        self.assertIn('markdown-relative-link-missing', rules)
        self.assertTrue({'unapproved-source-path', 'file-not-in-manifest', 'manifest-sha256-mismatch'} <= rules)

    def test_paths_and_links(self):
        for name in ['docs/../local.md', 'app/AUX.md', 'docs/bad.', 'docs/bad ', 'app/a:b', 'app/a?']:
            self.assertFalse(POLICY['safe_relative'](name), name)
        outside = self.work.parent / 'outside'
        self.package('--stage', outside, success=False)
        self.assertFalse(outside.exists())
        link = self.work / 'link'
        try:
            link.symlink_to(self.work / 'app', target_is_directory=True)
        except OSError:
            self.skipTest('Creating symlinks is unavailable on this host')
        self.package('--stage', link / 'sub', success=False)
        self.assertFalse((self.work / 'app/sub').exists())
        dep = self.work / 'scripts/offscreen-select.mjs'
        dep.unlink()
        dep.symlink_to(self.work / 'README.md')
        self.package('--stage', self.stage, success=False)
        self.assertFalse(self.stage.exists())


if __name__ == '__main__':
    unittest.main(verbosity=2)

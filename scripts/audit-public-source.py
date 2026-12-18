"""Audit a fresh package-source.py --stage directory before Git initialization.

Only paths, line numbers and fixed rule names are reported, never matched content.
This is a publication guard, not a complete secret detector or license opinion.
Usage: python scripts/audit-public-source.py <stage-directory>
The timestamped report is written under this checkout's .local/public-release/.
"""
from __future__ import annotations

import argparse
from datetime import datetime, timezone
import hashlib
import json
import os
import posixpath
from pathlib import Path, PurePosixPath
import re
import stat
import sys
from urllib.parse import unquote

SOURCE_ROOT = Path(__file__).resolve().parents[1]
# One literal list for staging, ZIP creation and independent audit. Never
# discover public files from directory contents or from the input manifest.
# Review additions explicitly, including new dependencies and binary fixtures.
PUBLIC_FILES = {
    '': '''
        .gitattributes .gitignore LICENSE README.md SOURCE-MANIFEST.json package-lock.json package.json
    ''',
    '.github/ISSUE_TEMPLATE': '''
        bug_report.md feature_request.md
    ''',
    '.github': '''
        pull_request_template.md
    ''',
    '.github/workflows': '''
        verify.yml
    ''',
    'app': '''
        agent-files.mjs agent-mcp.mjs agent-schema.mjs agent-server.mjs atomic-write.mjs
        image-decoder.mjs image-input.mjs library-store.mjs main.mjs platform-paths.mjs preload.cjs project-recovery.mjs recognize-form.js screenshot.mjs selection-assistant.mjs
    ''',
    'app/core': '''
        component-view-model.mjs decimal-model.mjs design-model.mjs document.mjs editor-arrangement.mjs
        starter.mjs guide-model.mjs screenshot-form.mjs selection-assistant.mjs html-import.mjs hierarchy-model.mjs html-export.mjs html-runtime.mjs image-format.mjs
        image-model.mjs image-renderer.mjs interaction-model.mjs library-model.mjs page-tree-model.mjs
        repeater-import.mjs rp-export.mjs rp-html-config.mjs style-model.mjs style-renderer.mjs
        vector-model.mjs view-commands.mjs view-model.mjs widget-geometry.mjs
    ''',
    'app/renderer': '''
        advanced-tools.css advanced-tools.js docking-enhancements.css docking.js drag-preview.css
        drag-preview.js editor-shell.css editor-shell.js image-tools.css image-tools.js index.html
        library-tools.css library-tools.js movement-model.js navigation-model.mjs navigation-tools.css
        navigation-tools.js outline-tools.css outline-tools.js preview-node-renderer.mjs renderer.js start.css start.js
        style-tools.css style-tools.js styles.css vector-tools.css vector-tools.js view-tools.js
        workspace-tools.css workspace-tools.js fidelity.css html-import.css html-import.js screenshot.css screenshot.js selection-assistant.css selection-assistant.js
    ''',
    'docs': '''
        ARCHITECTURE.md Agent接入.md CONTINUE_DEVELOPMENT.md CONTRIBUTING.md Codex原型对话.md
        FEATURE_MATRIX.md MAC_DEVELOPMENT.md PROJECT_OVERVIEW.md RELEASE_NOTES.md ROADMAP.md
        SECURITY.md verification-preview.10.json verification-preview.11.json
        verification-preview.9.json 业务遗漏确认.md 开发接口约定.md 文件说明.md 试玩指南.md
    ''',
    'docs/images': '''
        editor.png preview.png start.png
    ''',
    'exports': '''
        共享样式与格式刷体验.html 原搭体验-0.2.html 周末放映室.html 图片编辑体验.html 层级与分页体验.html 样式与排版体验.html 自适应与母版体验.html
        面板交互体验.html 页面目录体验.html
    ''',
    'samples/forms': '''
        预约工作坊.png 阅览室预约.html
    ''',
    'samples/libraries': '''
        交互卡片.yuandalib
    ''',
    'samples/rp-agent-demo-20261015-v2': '''
        原搭-图片与跳转演示.rp 原搭-图片与跳转演示.yuanda
    ''',
    'samples/rp-batch-20261015': '''
        四色测试图.png
    ''',
    'samples/yuanda': '''
        任务导入示例.csv 元件库体验.yuanda 共享样式与格式刷体验.yuanda 原搭体验-0.2.yuanda 周末放映室.yuanda 图片编辑体验.yuanda
        层级与分页体验.yuanda 样式与排版体验.yuanda 自适应与母版体验.yuanda 面板交互体验.yuanda 页面目录体验.yuanda
    ''',
    'scripts': '''
        advanced-ui-regression.mjs audit-public-source.py build-desktop.mjs capture-showcase.mjs
        clipboard-marker-mock.mjs drag-preview-regression.mjs export-regression.mjs
        generate-cinema-demo.mjs generate-demo.mjs generate-image-demo.mjs generate-library-demo.mjs
        generate-page-folders-demo.mjs generate-panel-demo.mjs generate-rp-agent-demo.mjs
        generate-structure-demo.mjs generate-style-demo.mjs generate-style-inheritance-demo.mjs
        generate-view-demo.mjs inspect-generated-rp.mjs offscreen-select.mjs package-source.py
        package-transfer.py platform-runtime.mjs run-advanced-ui-regression.mjs setup.mjs
        smoke-desktop.mjs start-desktop.mjs test-adaptive-runtime.mjs test-agent-mcp-desktop.mjs
        test-all.mjs test-close-regression.mjs test-recovery-ui.mjs test-assisted-editing.mjs test-fidelity-ui.mjs test-html-import.mjs test-missing-rules.mjs test-complex-project-integration.mjs test-desktop.mjs
        test-docking-ui.mjs test-drag-preview.mjs test-edit-safety-ui.mjs test-editor-shell.mjs
        test-export-regression.mjs test-form-ui.mjs test-global-guides-ui.mjs test-grid-guides-ui.mjs
        test-hierarchy-ui.mjs test-image-demo.mjs test-image-editor.mjs test-image-input-desktop.mjs
        test-image-runtime.mjs test-interaction-authoring.mjs test-interaction-events.mjs
        test-library-desktop.mjs test-library-ui.mjs test-navigation-ui.mjs test-page-folders-ui.mjs
        test-panel-boundaries.mjs test-panel-demo.mjs test-panel-ui.mjs test-repeater-retention.mjs
        test-repeater-ui.mjs test-row-aggregate-runtime.mjs test-source-exports.mjs
        test-source-package.py test-structure-demo.mjs test-style-demo.mjs test-style-editor.mjs
        test-style-inheritance-demo.mjs test-style-inheritance-editor.mjs
        test-style-inheritance-runtime.mjs test-style-runtime.mjs test-ui-regression.mjs
        test-vector-ui.mjs test-view-demo.mjs test-view-editor.mjs ui-regression.mjs verify-release.mjs
        yuanda-agent.mjs yuanda-mcp.mjs
    ''',
    'tests': '''
        agent-files.test.mjs agent-mcp.test.mjs agent-server.test.mjs atomic-write.test.mjs
        cinema-demo.test.mjs clipboard-snapshot.test.mjs component-assertions.mjs component-editing.test.mjs
        component-views.test.mjs core.test.mjs decimal-entry.test.mjs design-model.test.mjs
        dynamic-panel.test.mjs editor-arrangement.test.mjs editor-shell-locking.test.mjs forms.test.mjs project-recovery.test.mjs fidelity.test.mjs screenshot-form.test.mjs selection-assistant.test.mjs
        global-guides.test.mjs hierarchy-regression.test.mjs hierarchy.test.mjs image-input.test.mjs
        image-layout.test.mjs image-model.test.mjs image-regression.test.mjs
        interaction-events.test.mjs interaction-model.test.mjs library-isolation.test.mjs
        library-store.test.mjs library.test.mjs locked-visibility.test.mjs movement.test.mjs
        navigation.test.mjs page-folders.test.mjs panel-copy-regression.test.mjs
        percent-threshold.test.mjs platform-paths.test.mjs repeater-pagination.test.mjs
        repeater-paste.test.mjs repeater-retention.test.mjs row-aggregates.test.mjs rp.test.mjs
        style-inheritance-boundaries.test.mjs style-inheritance-library.test.mjs style-layout.test.mjs
        style-model.test.mjs vector.test.mjs view-editing.test.mjs view-model.test.mjs
        view-transaction-boundaries.test.mjs widget-geometry.test.mjs
    ''',
}
REQUIRED = {(PurePosixPath(directory) / name).as_posix()
            for directory, names in PUBLIC_FILES.items() for name in names.split()}
ROOT_FILES = {'README.md', 'LICENSE', 'package.json', 'package-lock.json',
              '.gitignore', '.gitattributes', 'SOURCE-MANIFEST.json'}
ROOT_DIRS = {'app', 'scripts', 'tests', 'docs', 'samples', 'exports', '.github'}
FORBIDDEN_PARTS = {
    '.git', '.local', '.agents', '.codex', '.aws', '.ssh', '.azure', '.kube',
    'node_modules', 'research', 'tools', 'data', 'dist', 'releases',
    '__pycache__', 'logs', 'cache', 'credentials',
}
TEXT_SUFFIXES = {'.md', '.json', '.js', '.mjs', '.cjs', '.css', '.html',
                 '.yml', '.yaml', '.csv', '.py', '.yuanda', '.yuandalib'}
# Binary fixtures are allowed only by their exact project-owned sample path.
BINARY_FIXTURES = {
    'docs/images/start.png', 'samples/forms/预约工作坊.png',
    'docs/images/editor.png', 'docs/images/preview.png',
    'samples/rp-batch-20261015/四色测试图.png',
    'samples/rp-agent-demo-20261015-v2/原搭-图片与跳转演示.rp',
}
SENSITIVE_NAMES = re.compile(
    r'(?i)^(?:\.env(?:\..*)?|\.npmrc|\.pypirc|\.netrc|\.ds_store|'
    r'connection(?:[-_].*)?\.json|recovery.*\.json|credentials(?:\..*)?|'
    r'id_(?:rsa|dsa|ecdsa|ed25519)(?:\.pub)?|.*\.(?:pem|key|pfx|p12|keystore|'
    r'db|sqlite|sqlite3|log|bak|exe|dll|pdb|dylib|so|zip|7z|tar|gz))$'
)
RULES = {
    'absolute-windows-path': re.compile(r'(?i)(?<![\w])[a-z]:[\\/]'),
    'personal-home-path': re.compile(r'(?:/(?:Users|home)/[^\s/]+|[A-Za-z]:[\\]+Users[\\]+[^\s\\]+)'),
    'work-chat-cache-path': re.compile(r'(?i)(?:WXWork|企业微信自动保存)[\\/]'),
    'credential-prefix': re.compile(r'(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,}|sk-(?:proj-|svcacct-)?[A-Za-z0-9_-]{24,}|AKIA[A-Z0-9]{16})'),
    'private-key-header': re.compile(r'-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----'),
    'credential-literal': re.compile(r'''(?ix)(?:["']?(?:api[_-]?key|access[_-]?token|auth[_-]?token|password|secret|token)["']?)\s*[:=]\s*["'][A-Za-z0-9_+/.=-]{24,}["']'''),
    'credential-url': re.compile(r'https?://[^\s/@:]+:[^\s/@]+@'),
}
# These are deliberate invalid-path/platform fixtures, NOT directory-wide skips.
# Each exception requires this file, one-based line and the complete line hash.
# Credential rules are never exempted by this table. Editing a fixture requires
# review and an explicit exception update; moving it causes a fail-closed finding.
PATH_FIXTURE_EXCEPTIONS = {
    ('tests/agent-files.test.mjs', 9): 'f8f2c1d9be6bf45ec1bdf7dc6f141ea75e1535d3ed39a59c36a94f46e08e788a',
    ('tests/agent-mcp.test.mjs', 162): '3626b6cd3cc166522ad27df96d51e8b649c3e2a48e5e7b9b2da154adf3eee81e',
    ('tests/platform-paths.test.mjs', 11): 'b3fa46e743b5d4addaacabd8c5df7b92c0d786c9f5087f522215b4af60a59865',
    ('tests/platform-paths.test.mjs', 16): '2b83d972d7ee36ee2f06270cfaf81b589a604b6238434f14fa9924176d5fc3d4',
}


def digest(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def safe_relative(name: object) -> bool:
    if not isinstance(name, str) or not name or '\\' in name or ':' in name:
        return False
    if name.startswith('/') or any(ord(c) < 32 for c in name):
        return False
    parts = name.split('/')
    # Also reject names that Windows cannot faithfully extract or treats as devices.
    for part in parts:
        if not part or part.endswith((' ', '.')) or any(c in part for c in '<>"|?*'):
            return False
        if re.fullmatch(r'(?i)(?:con|prn|aux|nul|com[1-9]|lpt[1-9])', part.split('.')[0].rstrip()):
            return False
    return str(PurePosixPath(name)) == name


def linked(p: Path) -> bool:
    info = p.lstat()
    return stat.S_ISLNK(info.st_mode) or bool(getattr(info, 'st_file_attributes', 0) & 0x400)


def audit(stage_input: Path) -> dict:
    findings, exceptions = [], []

    def flag(file: str, rule: str, line: int | None = None):
        item = {'file': file, 'rule': rule}
        if line is not None:
            item['line'] = line
        if item not in findings:
            findings.append(item)

    if not stage_input.exists() or not stage_input.is_dir():
        return {'ok': False, 'findings': [{'file': '.', 'rule': 'stage-directory-required'}]}
    if linked(stage_input):
        return {'ok': False, 'findings': [{'file': '.', 'rule': 'linked-stage-root'}]}
    stage = stage_input.resolve()
    files = {}
    pending = [stage]
    # Do not follow symlinks, junctions, reparse points or special files.
    while pending:
        directory = pending.pop()
        try:
            entries = sorted(directory.iterdir(), key=lambda p: p.name)
        except OSError:
            flag(directory.relative_to(stage).as_posix(), 'directory-unreadable')
            continue
        for entry in entries:
            relative = entry.relative_to(stage).as_posix()
            try:
                if linked(entry):
                    flag(relative, 'link-or-reparse-point-forbidden')
                    continue
                if not entry.resolve().is_relative_to(stage):
                    flag(relative, 'path-escape')
                    continue
                parts = entry.relative_to(stage).parts
                if any(part.casefold() in FORBIDDEN_PARTS for part in parts):
                    flag(relative, 'forbidden-path')
                    continue
                if not safe_relative(relative):
                    flag(relative, 'unsafe-path')
                    continue
                if entry.is_dir():
                    if len(parts) == 1 and parts[0] not in ROOT_DIRS:
                        flag(relative, 'unexpected-root-directory')
                        continue
                    pending.append(entry)
                elif entry.is_file():
                    if len(parts) == 1 and relative not in ROOT_FILES:
                        flag(relative, 'unexpected-root-file')
                    if SENSITIVE_NAMES.fullmatch(entry.name):
                        flag(relative, 'sensitive-file-name-or-type')
                    if relative not in ROOT_FILES and relative not in BINARY_FIXTURES and entry.suffix.lower() not in TEXT_SUFFIXES:
                        flag(relative, 'unapproved-file-type')
                    if entry.stat().st_size > 128 * 1024 * 1024:
                        flag(relative, 'source-file-too-large')
                        continue
                    files[relative] = entry.read_bytes()
                else:
                    flag(relative, 'special-file-forbidden')
            except OSError:
                flag(relative, 'file-unreadable')

    for required in sorted(REQUIRED - files.keys()):
        flag(required, 'required-file-missing')
    for unexpected in sorted(files.keys() - REQUIRED):
        flag(unexpected, 'unapproved-source-path')
    folded = {}
    for name in files:
        previous = folded.setdefault(name.casefold(), name)
        if previous != name:
            flag(name, 'case-insensitive-path-collision')
    manifest = None
    try:
        manifest = json.loads(files.get('SOURCE-MANIFEST.json', b''))
    except (ValueError, UnicodeError):
        flag('SOURCE-MANIFEST.json', 'invalid-manifest-json')
    listed = set()
    if not isinstance(manifest, dict) or not isinstance(manifest.get('files'), list):
        flag('SOURCE-MANIFEST.json', 'invalid-manifest-shape')
    else:
        for entry in manifest['files']:
            if not isinstance(entry, dict) or set(entry) != {'path', 'bytes', 'sha256'} or not safe_relative(entry.get('path')):
                flag('SOURCE-MANIFEST.json', 'invalid-manifest-entry')
                continue
            name = entry['path']
            if name in listed:
                flag(name, 'duplicate-manifest-entry')
            listed.add(name)
            if name == 'SOURCE-MANIFEST.json':
                flag(name, 'manifest-self-reference')
            if type(entry['bytes']) is not int or entry['bytes'] < 0 or not isinstance(entry['sha256'], str) or not re.fullmatch(r'[a-f0-9]{64}', entry['sha256']):
                flag(name, 'invalid-manifest-metadata')
            if name not in files:
                flag(name, 'manifest-file-missing')
                continue
            content = files[name]
            if entry['bytes'] != len(content):
                flag(name, 'manifest-size-mismatch')
            if entry['sha256'] != digest(content):
                flag(name, 'manifest-sha256-mismatch')
        expected = listed | {'SOURCE-MANIFEST.json'}
        for name in sorted(files.keys() - expected):
            flag(name, 'file-not-in-manifest')
    version = None
    try:
        package = json.loads(files.get('package.json', b''))
        lock = json.loads(files.get('package-lock.json', b''))
        version = package['version']
        if not isinstance(version, str) or not re.fullmatch(r'[0-9A-Za-z.+-]{1,80}', version):
            flag('package.json', 'invalid-version')
            version = None
        if lock.get('version') != version or lock.get('packages', {}).get('', {}).get('version') != version:
            flag('package-lock.json', 'package-version-mismatch')
        if not isinstance(manifest, dict) or manifest.get('version') != version:
            flag('SOURCE-MANIFEST.json', 'package-version-mismatch')
        if package.get('license') != 'MIT':
            flag('package.json', 'unexpected-project-license')
    except (ValueError, UnicodeError, KeyError, TypeError, AttributeError):
        flag('package.json', 'invalid-package-or-lock')
    if not files.get('LICENSE', b'').startswith(b'MIT License'):
        flag('LICENSE', 'mit-license-text-missing')

    source_path_markers = {str(SOURCE_ROOT), SOURCE_ROOT.as_posix()}
    # Match archive names exactly, even on case-insensitive macOS and Windows volumes.
    link_targets = set(files) | {p.as_posix() for name in files for p in PurePosixPath(name).parents}
    text_files, markdown_links = 0, 0
    for name, content in files.items():
        if name in BINARY_FIXTURES:
            continue
        try:
            text = content.decode('utf-8')
        except UnicodeDecodeError:
            flag(name, 'non-utf8-source')
            continue
        text_files += 1
        for no, line in enumerate(text.splitlines(), 1):
            for rule, pattern in RULES.items():
                if not pattern.search(line):
                    continue
                if rule in {'absolute-windows-path', 'personal-home-path'} and PATH_FIXTURE_EXCEPTIONS.get((name, no)) == digest(line.encode('utf-8')):
                    exceptions.append({'file': name, 'line': no, 'rule': rule, 'reason': 'exact-reviewed-invalid-path-or-platform-fixture'})
                else:
                    flag(name, rule, no)
            if any(marker in line for marker in source_path_markers):
                flag(name, 'current-checkout-path', no)
        if not name.endswith('.md'):
            continue
        fence = None
        for no, line in enumerate(text.splitlines(), 1):
            marker = re.match(r'^\s*(`{3,}|~{3,})', line)
            if marker:
                char = marker[1][0]
                fence = None if fence == char else (char if fence is None else fence)
                continue
            if fence:
                continue
            targets = re.findall(r'\[[^\]\n]*\]\(\s*(<[^>\n]+>|[^)\n]+?)\s*\)', line)
            reference = re.match(r'^\s{0,3}\[[^\]]+\]:\s*(<[^>]+>|\S+)', line)
            if reference:
                targets.append(reference[1])
            for target in targets:
                if target.startswith('<') and '>' in target:
                    target = target[1:target.index('>')]
                else:
                    target = re.sub(r'''\s+["'][^"']*["']\s*$''', '', target)
                target = unquote(target.strip())
                if target.startswith(('#', '//')) or re.match(r'^[A-Za-z][A-Za-z0-9+.-]*:', target):
                    continue
                target = re.split(r'[?#]', target, maxsplit=1)[0]
                target = re.sub(r':\d+(?::\d+|[-–]\d+)?$', '', target)
                if not target:
                    continue
                markdown_links += 1
                path = posixpath.normpath(posixpath.join(posixpath.dirname(name), target))
                if '\\' in target or '\x00' in target:
                    flag(name, 'markdown-link-invalid', no)
                elif path == '..' or path.startswith(('../', '/')):
                    flag(name, 'markdown-link-outside-stage', no)
                elif path not in link_targets:
                    flag(name, 'markdown-relative-link-missing', no)
    return {
        'ok': not findings, 'version': version, 'checkedAt': datetime.now(timezone.utc).isoformat(),
        'auditorSha256': digest(Path(__file__).read_bytes()),
        'scope': 'fresh-public-stage-before-git-init', 'files': len(files),
        'manifestEntries': len(listed), 'textFiles': text_files, 'markdownLinks': markdown_links,
        'manifestSha256': digest(files['SOURCE-MANIFEST.json']) if 'SOURCE-MANIFEST.json' in files else None,
        'findings': findings, 'reviewedExceptions': exceptions,
        'limitations': ['Heuristic text scanning is not exhaustive secret detection.',
                       'Binary fixtures are checked by path and manifest hash, not for hidden data.',
                       'This checks publication contents, not functional or macOS acceptance.'],
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('stage', type=Path, help='Fresh generated source stage; must not contain Git metadata.')
    args = parser.parse_args()
    try:
        result = audit(args.stage)
    except (OSError, ValueError) as error:
        # Do not print exception text; filesystem messages can contain secrets.
        result = {'ok': False, 'findings': [{'file': '.', 'rule': 'audit-read-failed', 'errorType': type(error).__name__}]}
    output_dir = SOURCE_ROOT / '.local' / 'public-release'
    output_dir.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S%fZ')
    output = output_dir / f'stage-audit-{stamp}.json'
    with output.open('x', encoding='utf-8') as handle:
        json.dump(result, handle, ensure_ascii=False, indent=2)
        handle.write('\n')
    print(json.dumps({'ok': result['ok'], 'files': result.get('files', 0),
                      'report': output.relative_to(SOURCE_ROOT).as_posix(),
                      'findings': result['findings'],
                      'reviewedExceptions': result.get('reviewedExceptions', [])}, ensure_ascii=True, indent=2))
    return 0 if result['ok'] else 1


if __name__ == '__main__':
    sys.exit(main())

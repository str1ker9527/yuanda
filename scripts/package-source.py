"""Create an audited public ZIP or a fresh project-local --stage directory."""
import argparse
import hashlib
import io
import json
import os
from pathlib import Path
import re
import runpy
import shutil
import sys
from tempfile import TemporaryDirectory
import zipfile

ROOT = Path(__file__).resolve().parents[1]
POLICY = runpy.run_path(str(ROOT / 'scripts/audit-public-source.py'))
MANIFEST = 'SOURCE-MANIFEST.json'


def output_path(requested: Path) -> Path:
    """Keep both outputs in this checkout and refuse links or existing targets."""
    path = Path(os.path.abspath(requested))
    if not path.resolve().is_relative_to(ROOT):
        raise SystemExit('输出目标必须在当前项目内')
    for ancestor in (path, *path.parents):
        if os.path.lexists(ancestor) and POLICY['linked'](ancestor):
            raise SystemExit('输出目标不能经过链接')
        if ancestor.resolve() == ROOT:
            break
    if path.exists():
        raise SystemExit(f'为保留已有产物，停止覆盖：{path}')
    return path


def source_contents() -> tuple[str, dict]:
    contents = {}
    entries = []
    # Git metadata is neither required nor a source of permission to publish.
    for name in sorted(POLICY['REQUIRED'] - {MANIFEST}):
        if not POLICY['safe_relative'](name):
            raise SystemExit(f'源码清单含无效路径：{name}')
        source = ROOT
        for part in Path(name).parts:
            source /= part
            if not os.path.lexists(source) or POLICY['linked'](source):
                raise SystemExit(f'源码清单缺少文件或含链接：{name}')
        if not source.is_file() or not source.resolve().is_relative_to(ROOT):
            raise SystemExit(f'源码清单必须使用项目内的常规文件：{name}')
        content = source.read_bytes()
        contents[name] = content
        entries.append({'path': name, 'bytes': len(content), 'sha256': hashlib.sha256(content).hexdigest()})
    version = json.loads(contents['package.json'])['version']
    if not isinstance(version, str) or not re.fullmatch(r'[0-9A-Za-z.+-]{1,80}', version):
        raise SystemExit('版本号无效')
    # Preserve the reviewed bytes, including Markdown and .gitignore. Only the
    # generated manifest itself is excluded from its own digest list.
    manifest = json.dumps({'version': version, 'files': entries}, ensure_ascii=False, indent=2)
    contents[MANIFEST] = manifest.encode('utf-8')
    return version, contents


def write_archive(target: Path, contents: dict):
    # A constant timestamp keeps repeat builds reproducible on the same toolchain.
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, 'w') as archive:
        for name in sorted(contents):
            info = zipfile.ZipInfo(name)
            info.create_system = 3
            info.external_attr = 0o100644 << 16
            archive.writestr(info, contents[name], compress_type=zipfile.ZIP_DEFLATED)
    data = buffer.getvalue()
    with zipfile.ZipFile(buffer) as archive:
        if archive.namelist() != sorted(contents) or any(archive.read(k) != v for k, v in contents.items()):
            raise SystemExit('ZIP 文件集合或内容不一致')
    target.parent.mkdir(parents=True, exist_ok=True)
    with target.open('xb') as handle:
        handle.write(data)
    if target.read_bytes() != data:
        raise SystemExit('ZIP 写入校验失败')
    print(f'已生成并验证：{target}（{len(contents)} 个文件，SHA-256 {hashlib.sha256(data).hexdigest()}）')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--stage', type=Path, help='New project-local directory instead of a ZIP (refuses overwrite).')
    args = parser.parse_args()
    version, contents = source_contents()
    target = output_path(args.stage or ROOT / 'releases' / f'原搭-{version}-source.zip')
    with TemporaryDirectory() as temp:
        stage = Path(temp)
        for name, data in contents.items():
            file = stage / name
            file.parent.mkdir(parents=True, exist_ok=True)
            with file.open('xb') as handle:
                handle.write(data)
        # Never leave a failed preflight in a distribution directory.
        result = POLICY['audit'](stage)
        if not result['ok']:
            raise SystemExit(json.dumps(result['findings'], ensure_ascii=True, indent=2))
        if args.stage:
            shutil.copytree(stage, target)
            print(f'已准备公开源码目录：{target}（{len(contents)} 个文件）')
        else:
            write_archive(target, contents)


if __name__ == '__main__':
    # Redirected output may use a non-Unicode Windows code page.
    sys.stdout.reconfigure(errors='backslashreplace')
    main()

"""Safely install a pinned multi-directory extension ZIP into an isolated folder."""
from __future__ import annotations

import argparse
import json
import os
from pathlib import Path, PurePosixPath
import shutil
import stat
import tempfile
import zipfile


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("model_root", type=Path)
    parser.add_argument("install_directory")
    parser.add_argument("--max-bytes", type=int, required=True)
    parser.add_argument("--expected-top-level", nargs="+", required=True)
    parser.add_argument("--bundle", required=True)
    parser.add_argument("--sha256", required=True)
    parser.add_argument("--release", required=True)
    args = parser.parse_args()

    root = args.model_root.resolve()
    root.mkdir(parents=True, exist_ok=True)
    relative_target = PurePosixPath(args.install_directory)
    if (relative_target.is_absolute() or not relative_target.parts
            or any(part in ("", ".", "..") for part in relative_target.parts)):
        raise SystemExit("The install directory must be a safe relative path.")
    target = root.joinpath(*relative_target.parts)
    if target.exists():
        raise SystemExit(f"Refusing to overwrite extension files: {target}")

    stage = Path(tempfile.mkdtemp(prefix=".extension-stage-", dir=root))
    try:
        with zipfile.ZipFile(args.archive) as package:
            entries = package.infolist()
            total = sum(item.file_size for item in entries if not item.is_dir())
            if total <= 0 or total > args.max_bytes:
                raise SystemExit(f"Unexpected extracted size: {total} bytes")
            top_level: set[str] = set()
            for item in entries:
                name = PurePosixPath(item.filename)
                if name.is_absolute() or ".." in name.parts or not name.parts:
                    raise SystemExit(f"Unsafe archive entry: {item.filename}")
                top_level.add(name.parts[0])
                output = stage.joinpath(*name.parts)
                if not output.resolve().is_relative_to(stage.resolve()):
                    raise SystemExit(f"Archive entry escaped staging directory: {item.filename}")
                if stat.S_ISLNK(item.external_attr >> 16):
                    raise SystemExit(f"Symbolic links are not allowed: {item.filename}")
                if item.is_dir():
                    output.mkdir(parents=True, exist_ok=True)
                    continue
                output.parent.mkdir(parents=True, exist_ok=True)
                with package.open(item) as source, output.open("xb") as destination:
                    shutil.copyfileobj(source, destination, length=8 * 1024 * 1024)

        expected = set(args.expected_top_level)
        if top_level != expected:
            raise SystemExit(f"Unexpected archive layout: expected {sorted(expected)}, got {sorted(top_level)}")
        (stage / ".asset-install.json").write_text(json.dumps({
            "bundle": args.bundle, "sha256": args.sha256, "release": args.release,
        }, sort_keys=True) + "\n", encoding="utf-8")
        target.parent.mkdir(parents=True, exist_ok=True)
        os.replace(stage, target)
        print(f"Installed {len(entries)} entries ({total} bytes) into {target}.")
    finally:
        shutil.rmtree(stage, ignore_errors=True)


if __name__ == "__main__":
    main()

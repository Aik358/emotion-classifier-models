"""Safely stream a verified model ZIP into the chosen model directory."""
from __future__ import annotations

import argparse
import os
from pathlib import Path, PurePosixPath
import shutil
import stat
import tempfile
import zipfile


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("model_root", type=Path)
    parser.add_argument("install_directory")
    parser.add_argument("--max-bytes", type=int, required=True)
    args = parser.parse_args()
    root = args.model_root.resolve()
    root.mkdir(parents=True, exist_ok=True)
    relative_install = PurePosixPath(args.install_directory)
    if relative_install.is_absolute() or len(relative_install.parts) != 1 or relative_install.parts[0] in (".", ".."):
        raise SystemExit("The install directory must be a single safe folder name.")
    target = root / relative_install.name
    if target.exists():
        raise SystemExit(f"Refusing to overwrite an installed model directory: {target}")
    stage = Path(tempfile.mkdtemp(prefix=".emotion-classifier-stage-", dir=root))
    try:
        with zipfile.ZipFile(args.archive) as package:
            entries = package.infolist()
            total = sum(item.file_size for item in entries if not item.is_dir())
            if total <= 0 or total > args.max_bytes:
                raise SystemExit(f"Unexpected extracted size: {total} bytes")
            top_level = set()
            for item in entries:
                name = PurePosixPath(item.filename)
                if name.is_absolute() or ".." in name.parts or not name.parts:
                    raise SystemExit(f"Unsafe archive entry: {item.filename}")
                top_level.add(name.parts[0])
                destination_path = stage.joinpath(*name.parts)
                if not destination_path.resolve().is_relative_to(stage.resolve()):
                    raise SystemExit(f"Archive entry escaped staging directory: {item.filename}")
                if stat.S_ISLNK(item.external_attr >> 16):
                    raise SystemExit(f"Symbolic links are not allowed in model archives: {item.filename}")
                if item.is_dir():
                    destination_path.mkdir(parents=True, exist_ok=True)
                    continue
                destination_path.parent.mkdir(parents=True, exist_ok=True)
                with package.open(item) as source, destination_path.open("xb") as output:
                    shutil.copyfileobj(source, output, length=8 * 1024 * 1024)
        if top_level != {relative_install.name}:
            raise SystemExit(f"Unexpected top-level archive directories: {sorted(top_level)}")
        os.replace(stage / relative_install.name, target)
        print(f"Extracted {len(entries)} entries ({total} bytes) into {target}.")
    finally:
        shutil.rmtree(stage, ignore_errors=True)


if __name__ == "__main__":
    main()

"""Verify a per-model ZIP against the lightweight download manifest."""
from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path
import zipfile


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(8 * 1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path, help="One ZIP from the model-download folder.")
    parser.add_argument("--manifest", type=Path, help="download-manifest.json copied from the same folder.")
    parser.add_argument("--models", type=Path, help="Optional extracted model directory to verify all bundled files.")
    args = parser.parse_args()

    archive = args.archive.resolve()
    manifest_path = (args.manifest or archive.parent / "download-manifest.json").resolve()
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    receipt = next((entry for entry in manifest["archives"] if entry["bundle"] == archive.name), None)
    if receipt is None:
        raise SystemExit(f"No archive receipt for {archive.name}")
    if archive.stat().st_size != receipt["bytes"] or sha256(archive) != receipt["sha256"]:
        raise SystemExit(f"Archive size or SHA-256 does not match: {archive.name}")
    with zipfile.ZipFile(archive) as package:
        broken = package.testzip()
        if broken:
            raise SystemExit(f"Corrupt archive entry: {broken}")
    print(f"Archive verified: {archive.name}; SHA-256 {receipt['sha256']}")

    if args.models:
        extracted = args.models.resolve()
        file_manifest = extracted / "manifest.json"
        bundle_manifest = json.loads(file_manifest.read_text(encoding="utf-8"))
        mismatches = []
        for entry in bundle_manifest["files"]:
            path = extracted / entry["file"]
            if not path.is_file() or path.stat().st_size != entry["bytes"] or sha256(path) != entry["sha256"]:
                mismatches.append(entry["file"])
        if mismatches:
            raise SystemExit(f"Extracted model files failed SHA-256 validation: {mismatches}")
        print(f"Extracted files verified: {len(bundle_manifest['files'])}")


if __name__ == "__main__":
    main()

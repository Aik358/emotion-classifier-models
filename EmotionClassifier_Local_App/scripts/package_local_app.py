"""Build a lightweight app ZIP without virtual environments or model weights."""
from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path
import zipfile


EXCLUDED_PARTS = {
    ".git", ".venv", "__pycache__", "logs", "models", "node_modules",
    ".playwright-cli", ".openai", "dist", "worker", "reports", "docs",
}


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(4 * 1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("--app-root", type=Path, default=Path(__file__).resolve().parents[1])
    args = parser.parse_args()
    root, archive_path = args.app_root.resolve(), args.archive.resolve()
    if archive_path.exists():
        raise FileExistsError(f"Refusing to overwrite an app archive: {archive_path}")
    manifest_path = root / "LOCAL_APP_MANIFEST.json"
    files = [path for path in root.rglob("*") if path.is_file()
             and not EXCLUDED_PARTS.intersection(path.relative_to(root).parts)
             and path != manifest_path
             and path.resolve() != archive_path.resolve()]
    manifest = {"root": root.name, "bundle": archive_path.name,
                "large_model_weights_included": False, "bundled_classic_model_pack": True,
                "web_apps": {"default": "classic", "routes": {"classic": "/classic/", "extension": "/extension/"}},
                "files": [{"file": path.relative_to(root).as_posix(),
                           "bytes": path.stat().st_size, "sha256": sha256(path)} for path in sorted(files)]}
    manifest_path.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    files = sorted([*files, manifest_path])
    archive_path.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(archive_path, "x", compression=zipfile.ZIP_DEFLATED, compresslevel=6, allowZip64=True) as package:
        for path in files:
            package.write(path, (Path(root.name) / path.relative_to(root)).as_posix())
    with zipfile.ZipFile(archive_path) as package:
        broken = package.testzip()
        if broken:
            raise RuntimeError(f"App archive has a corrupt entry: {broken}")
    archive_hash = sha256(archive_path)
    sidecar = archive_path.with_suffix(archive_path.suffix + ".sha256")
    sidecar.write_text(f"{archive_hash}  {archive_path.name}\n", encoding="ascii")
    print(json.dumps({"archive": archive_path.name, "bytes": archive_path.stat().st_size,
                      "files": len(files), "sha256": archive_hash,
                      "large_model_weights_included": False,
                      "bundled_classic_model_pack": True}, indent=2), flush=True)


if __name__ == "__main__":
    main()

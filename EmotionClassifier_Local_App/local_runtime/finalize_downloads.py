"""Create the shareable archive manifest from finished model bundles."""
from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path
import zipfile


BUNDLES = (
    ("classic_models.zip", "classic"),
    ("roberta_base_c3_c5.zip", "roberta_base"),
    ("roberta_large_c6.zip", "roberta_large"),
    ("multilingual_e5_e1.zip", "multilingual_e5_e1"),
    ("multilingual_e5_teacher.zip", "multilingual_e5_teacher"),
    ("bert_base.zip", "bert"),
)


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(8 * 1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("models", type=Path, help="Extracted model directory.")
    parser.add_argument("archives", type=Path, help="Directory containing the per-model ZIP files.")
    args = parser.parse_args()
    root, archives = args.models.resolve(), args.archives.resolve()
    model_manifest_path = root / "manifest.json"
    model_manifest = json.loads(model_manifest_path.read_text(encoding="utf-8"))
    extracted = {entry["file"]: entry for entry in model_manifest["files"]}
    receipts = []

    for name, package_root in BUNDLES:
        archive_path = archives / name
        if not archive_path.is_file():
            raise FileNotFoundError(archive_path)
        with zipfile.ZipFile(archive_path) as package:
            members = [entry for entry in package.infolist() if not entry.is_dir()]
            expected = {key: value for key, value in extracted.items() if key.startswith(package_root + "/")}
            actual = {entry.filename: entry.file_size for entry in members}
            if actual != {key: value["bytes"] for key, value in expected.items()}:
                raise ValueError(f"Archive members do not match the extracted-model manifest: {name}")
        receipt = {"bundle": name, "bytes": archive_path.stat().st_size,
                   "sha256": sha256(archive_path), "install_directory": package_root,
                   "files": len(actual), "model_weight_bytes": sum(actual.values())}
        receipts.append(receipt)
        print(f"{name}: SHA-256 {receipt['sha256']}", flush=True)

    download_manifest = {"format": 1, "c5_alias": model_manifest["c5_alias"], "archives": receipts}
    manifest_path = archives / "download-manifest.json"
    manifest_path.write_text(json.dumps(download_manifest, indent=2) + "\n", encoding="utf-8")
    model_manifest["archives"] = receipts
    model_manifest_path.write_text(json.dumps(model_manifest, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"model_bundles": len(receipts),
                      "total_download_bytes": sum(item["bytes"] for item in receipts),
                      "download_manifest": manifest_path.name}, indent=2), flush=True)


if __name__ == "__main__":
    main()

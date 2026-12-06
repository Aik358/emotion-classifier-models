"""Assemble shareable, per-model archives; keep large weights off the app drive."""
from __future__ import annotations

import argparse
import hashlib
import json
import shutil
import zipfile
from pathlib import Path

import torch
from transformers import AutoModel, AutoTokenizer


CLASSIC = {
    "b1_tfidf_lr.joblib": "models/b2_tfidf_lr.joblib",
    "b2_tfidf_nb.joblib": "models/b2_tfidf_nb.joblib",
    "m3_tfidf_lr.joblib": "models/m3_tfidf_unigram_bigram_lr.joblib",
    "m4_c1.joblib": "models/m4_tfidf_weighted_lr_C1.joblib",
    "m4_c4.joblib": "models/tfidf_lr_balanced_C4p0.joblib",
}
EXPECTED_BERT = {"accuracy": 0.936, "macro_f1": 0.9154774496797736}


def digest(path: Path) -> str:
    hasher = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(8 * 1024 * 1024), b""):
            hasher.update(chunk)
    return hasher.hexdigest()


def tree_manifest(root: Path) -> list[dict]:
    return [{"file": path.relative_to(root).as_posix(), "bytes": path.stat().st_size, "sha256": digest(path)}
            for path in sorted(root.rglob("*")) if path.is_file()]


def copy_bundle(source: Path, target: Path) -> None:
    if target.exists():
        raise FileExistsError(target)
    target.parent.mkdir(parents=True, exist_ok=True)
    shutil.copytree(source, target)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--workspace", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True, help="Model folder, on the dedicated model-drive.")
    parser.add_argument("--archives", type=Path, required=True, help="Individual ZIP files, outside the model folder.")
    parser.add_argument("--e1-bundle", type=Path, required=True)
    parser.add_argument("--bert-bundle", type=Path, required=True)
    parser.add_argument("--bert-metrics", type=Path, required=True)
    parser.add_argument("--teacher-base", type=Path, required=True)
    args = parser.parse_args()
    workspace, output, archives = (p.resolve() for p in (args.workspace, args.output, args.archives))
    for path in (output, archives):
        if path.exists():
            raise FileExistsError(f"Packaging never overwrites an existing bundle: {path}")
    output.mkdir(parents=True)
    archives.mkdir(parents=True)
    bundles: dict[str, list[tuple[Path, str]]] = {}

    for destination, relative in CLASSIC.items():
        source = workspace / relative
        if not source.is_file():
            raise FileNotFoundError(source)
        target = output / "classic" / destination
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(source, target)
    bundles["classic_models.zip"] = [(output / "classic", "classic")]

    base_source = workspace / "models/research98/C3_s2026"
    c3_target = output / "roberta_base/C3_s2026"
    copy_bundle(base_source, c3_target)
    c3_hash = digest(c3_target / "model.safetensors")
    alias = {"model": "C5_s2026", "alias_of": "C3_s2026", "reason": "C5's prespecified E5 override gate was disabled; its predictions equal C3 exactly.", "c3_weights_sha256": c3_hash}
    (output / "roberta_base/C5_s2026.json").write_text(json.dumps(alias, indent=2) + "\n", encoding="utf-8")
    bundles["roberta_base_c3_c5.zip"] = [(output / "roberta_base", "roberta_base")]

    copy_bundle(workspace / "models/research98/C6_s2026", output / "roberta_large/C6_s2026")
    bundles["roberta_large_c6.zip"] = [(output / "roberta_large", "roberta_large")]

    copy_bundle(args.e1_bundle.resolve(), output / "multilingual_e5_e1")
    bundles["multilingual_e5_e1.zip"] = [(output / "multilingual_e5_e1", "multilingual_e5_e1")]

    snapshot = args.teacher_base.resolve()
    teacher_root = output / "multilingual_e5_teacher"
    encoder_root = teacher_root / "encoder"
    encoder_root.mkdir(parents=True)
    encoder = AutoModel.from_pretrained(snapshot, local_files_only=True)
    tokenizer = AutoTokenizer.from_pretrained(snapshot, local_files_only=True, fix_mistral_regex=False)
    encoder.save_pretrained(encoder_root, safe_serialization=True)
    tokenizer.save_pretrained(encoder_root)
    del encoder, tokenizer
    source_teacher = json.loads((workspace / "results/research98/teacher_model.json").read_text(encoding="utf-8"))
    teacher = {"model": "intfloat/multilingual-e5-small", "base_revision": "614241f622f53c4eeff9890bdc4f31cfecc418b3", "labels": ["sadness", "joy", "love", "anger", "fear", "surprise"], "input_prefix": "query: ", "pooling": "attention-mask-aware mean pooling, then L2 normalization", "weights": source_teacher["weights"]}
    (teacher_root / "classifier.json").write_text(json.dumps(teacher, indent=2) + "\n", encoding="utf-8")
    bundles["multilingual_e5_teacher.zip"] = [(teacher_root, "multilingual_e5_teacher")]

    bert_metrics = json.loads(args.bert_metrics.resolve().read_text(encoding="utf-8"))
    observed = bert_metrics["metrics"]
    if any(abs(observed[key] - expected) > 1e-9 for key, expected in EXPECTED_BERT.items()):
        raise ValueError(f"BERT did not reproduce its earlier validation result: {observed}")
    copy_bundle(args.bert_bundle.resolve(), output / "bert")
    bundles["bert_base.zip"] = [(output / "bert", "bert")]

    for path in output.rglob("*"):
        if path.is_file():
            path.resolve().relative_to(output)
    installed = [{"bundle": key, "files": sum(1 for base, _ in roots for file in base.rglob("*") if file.is_file()),
                  "bytes": sum(file.stat().st_size for base, _ in roots for file in base.rglob("*") if file.is_file())}
                 for key, roots in bundles.items()]
    pack_index = {"version": 1, "c5_alias": alias, "bundles": installed,
                  "files": tree_manifest(output)}
    (output / "manifest.json").write_text(json.dumps(pack_index, indent=2) + "\n", encoding="utf-8")
    archive_receipts = []
    for archive_name, roots in bundles.items():
        target = archives / archive_name
        with zipfile.ZipFile(target, "x", compression=zipfile.ZIP_STORED, allowZip64=True) as archive:
            for source, archive_root in roots:
                for path in sorted(source.rglob("*")):
                    if path.is_file():
                        archive.write(path, (Path(archive_root) / path.relative_to(source)).as_posix())
        receipt = {"bundle": archive_name, "bytes": target.stat().st_size, "sha256": digest(target),
                   "install_directory": roots[0][1]}
        archive_receipts.append(receipt)
        print(f"{archive_name}: {target.stat().st_size / 2**30:.2f} GiB, sha256={receipt['sha256']}", flush=True)

    pack_index["archives"] = archive_receipts
    (output / "manifest.json").write_text(json.dumps(pack_index, indent=2) + "\n", encoding="utf-8")
    (archives / "download-manifest.json").write_text(json.dumps({"bundles": installed, "archives": archive_receipts}, indent=2) + "\n", encoding="utf-8")

    print(json.dumps({"model_directory_files": len(pack_index["files"]), "archive_directory": archives.name,
                      "packages": installed}, indent=2), flush=True)


if __name__ == "__main__":
    main()

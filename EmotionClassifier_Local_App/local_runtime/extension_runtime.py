"""Inference helpers for the frozen 94.60% multi-branch extension."""
from __future__ import annotations

import gc
import hashlib
import json
import time
from pathlib import Path

import numpy as np
import torch
from safetensors.torch import load_file
from torch import nn
from transformers import AutoModel, AutoModelForSequenceClassification, AutoTokenizer


LABELS = ("sadness", "joy", "love", "anger", "fear", "surprise")
SEEDS = (13, 42, 2026)
PAIR_IDS = ((4, 5), (1, 5), (1, 2))
MAX_LENGTH = 128


def _sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for block in iter(lambda: stream.read(4 * 1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def _receipt(path: Path) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))


class CandidateEncoder(nn.Module):
    def __init__(self, bundle: Path):
        super().__init__()
        self.encoder = AutoModel.from_pretrained(bundle, local_files_only=True)
        width = self.encoder.config.hidden_size
        self.head = nn.Sequential(nn.Linear(width, 128), nn.GELU(), nn.Linear(128, 1))

    def forward(self, tokens: dict[str, torch.Tensor], spans: torch.Tensor) -> torch.Tensor:
        hidden = self.encoder(**tokens).last_hidden_state.float()
        positions = torch.arange(hidden.shape[1], device=hidden.device)
        mask = ((positions >= spans[:, :, 0, None]) & (positions < spans[:, :, 1, None]))
        vectors = torch.bmm(mask.to(hidden.dtype), hidden) / mask.sum(2, keepdim=True).clamp_min(1)
        return self.head(vectors).squeeze(-1)


def _load_partial(model: nn.Module, delta_path: Path, allowed_prefixes: tuple[str, ...]) -> None:
    delta = load_file(str(delta_path), device="cpu")
    allowed = {name for name in model.state_dict()
               if any(name.startswith(prefix) for prefix in allowed_prefixes)}
    if set(delta) != allowed:
        raise ValueError(f"Extension delta keys do not match the expected model scope: {delta_path.name}")
    result = model.load_state_dict(delta, strict=False)
    if result.unexpected_keys or set(result.missing_keys) != set(model.state_dict()) - allowed:
        raise ValueError(f"Extension delta did not load cleanly: {delta_path.name}")


def load_extension(model_root: Path, extension_root: Path, device: torch.device,
                   c6_root: Path | None = None, e1_root: Path | None = None) -> dict:
    scale_root = extension_root / "scale" / "roberta_scale"
    delta_root = extension_root / "deltas"
    c6_root = c6_root or (model_root / "roberta_large" / "C6_s2026")
    e1_root = e1_root or (model_root / "multilingual_e5_e1")
    release_manifest = json.loads((Path(__file__).resolve().parent.parent /
                                   "EXTENSION_DOWNLOAD_MANIFEST.json").read_text(encoding="utf-8"))

    c6_weight = c6_root / "model.safetensors"
    e1_weight = e1_root / "model.safetensors"
    expected_base = {
        "C6": (c6_weight, "315afcb04495bedacb8c8680b75d8fde0aa2f0eba893021b543c530a03cf814a"),
        "E1": (e1_weight, "6a74afa45809ad9a3f16d3d4a9ea5d9c30995cef41a96ece759beb21969c7df6"),
    }
    for name, (path, expected) in expected_base.items():
        if not path.is_file() or _sha256(path) != expected:
            raise ValueError(f"The installed {name} base checkpoint does not match the pinned extension prerequisite.")

    tokenizer = AutoTokenizer.from_pretrained(scale_root / f"seed_{SEEDS[0]}", local_files_only=True)
    members = []
    for seed in SEEDS:
        bundle = scale_root / f"seed_{seed}"
        receipt = _receipt(scale_root / f"seed_{seed}_receipt.json")
        weight_path = bundle / "model.safetensors"
        if _sha256(weight_path) != receipt["weight_sha256"]:
            raise ValueError(f"RoBERTa-base seed {seed} weight hash does not match its release receipt.")
        model = AutoModelForSequenceClassification.from_pretrained(bundle, local_files_only=True)
        members.append(model.to(device).eval())

    c6 = AutoModelForSequenceClassification.from_pretrained(c6_root, local_files_only=True)
    c6_delta = delta_root / "c6" / "c6_120k_upper8_delta.safetensors"
    c6_receipt = _receipt(delta_root / "c6" / "training_receipt.json")
    if _sha256(c6_delta) != c6_receipt["delta_sha256"]:
        raise ValueError("C6 transfer delta does not match its training receipt.")
    _load_partial(c6, c6_delta, ("classifier.", "roberta.encoder.layer.16.",
                                  "roberta.encoder.layer.17.", "roberta.encoder.layer.18.",
                                  "roberta.encoder.layer.19.", "roberta.encoder.layer.20.",
                                  "roberta.encoder.layer.21.", "roberta.encoder.layer.22.",
                                  "roberta.encoder.layer.23."))
    c6 = c6.to(device).eval()

    e5 = CandidateEncoder(e1_root)
    e5_delta = delta_root / "e5_reranker" / "e5_pair_reranker_top2_delta.safetensors"
    e5_receipt = _receipt(delta_root / "e5_reranker" / "training_receipt.json")
    if _sha256(e5_delta) != e5_receipt["delta_sha256"]:
        raise ValueError("E5 pair-reranker delta does not match its training receipt.")
    _load_partial(e5, e5_delta, ("encoder.encoder.layer.10.", "encoder.encoder.layer.11.", "head."))
    e5 = e5.to(device).eval()

    return {"device": device, "tokenizer": tokenizer, "members": members,
            "c6": c6, "e5": e5, "e5_tokenizer": AutoTokenizer.from_pretrained(e1_root, local_files_only=True,
                                                                                 fix_mistral_regex=False),
            "weights": np.asarray(release_manifest["roberta_geometric_weights"], dtype=np.float64),
            "c6_weight": float(release_manifest["c6_transfer_weight"]),
            "gate": release_manifest["e5_gate"]}


def _model_probs(model: nn.Module, tokenizer, text: str, device: torch.device) -> np.ndarray:
    tokens = tokenizer([text], truncation=True, max_length=MAX_LENGTH, return_tensors="pt")
    tokens = {key: value.to(device) for key, value in tokens.items()}
    use_bf16 = device.type == "cuda" and torch.cuda.is_bf16_supported()
    with torch.autocast(device.type, dtype=torch.bfloat16, enabled=use_bf16):
        logits = model(**tokens).logits.float()[0]
    return logits.softmax(-1).cpu().numpy().astype(np.float64)


def _candidate_pair(tokenizer, text: str, first: str, second: str):
    raw = tokenizer("query: " + text, truncation=True, max_length=MAX_LENGTH,
                    add_special_tokens=False, return_attention_mask=False)["input_ids"]
    first_ids = tokenizer("emotion " + first, add_special_tokens=False)["input_ids"]
    second_ids = tokenizer("emotion " + second, add_special_tokens=False)["input_ids"]
    source = [tokenizer.cls_token_id] + raw[:MAX_LENGTH - 4 - len(first_ids) - len(second_ids)] + [tokenizer.sep_token_id]
    start = len(source)
    input_ids = source + first_ids + [tokenizer.sep_token_id] + second_ids + [tokenizer.sep_token_id]
    end_first = start + len(first_ids)
    spans = [[start, end_first], [end_first + 1, end_first + 1 + len(second_ids)]]
    return input_ids, spans


@torch.inference_mode()
def _reranker_evidence(engine: dict, text: str, first: str, second: str) -> float:
    tokenizer, model, device = engine["e5_tokenizer"], engine["e5"], engine["device"]
    directions = []
    for left, right, reverse in ((first, second, False), (second, first, True)):
        ids, spans = _candidate_pair(tokenizer, text, left, right)
        tokens = tokenizer.pad({"input_ids": [ids]}, return_tensors="pt")
        tokens = {key: value.to(device) for key, value in tokens.items()}
        span_tensor = torch.as_tensor([spans], dtype=torch.long, device=device)
        use_bf16 = device.type == "cuda" and torch.cuda.is_bf16_supported()
        with torch.autocast(device.type, dtype=torch.bfloat16, enabled=use_bf16):
            logits = model(tokens, span_tensor).float()[0]
        directions.append(float((logits[0] - logits[1] if reverse else logits[1] - logits[0]).cpu()))
    return (directions[0] + directions[1]) / 2.0


def _probability_map(vector) -> dict:
    return {label: float(vector[index]) for index, label in enumerate(LABELS)}


@torch.inference_mode()
def predict_extension(engine: dict, text: str, trace: dict | None = None) -> np.ndarray:
    device = engine["device"]
    member_vectors = []
    member_ms = []
    for model in engine["members"]:
        started = time.perf_counter()
        member_vectors.append(_model_probs(model, engine["tokenizer"], text, device))
        member_ms.append((time.perf_counter() - started) * 1000)
    member_probs = np.stack(member_vectors)
    log_scores = np.einsum("s,sc->c", engine["weights"],
                           np.log(np.clip(member_probs, 1e-12, 1.0)))
    log_scores -= np.logaddexp.reduce(log_scores)

    started = time.perf_counter()
    c6_probs = _model_probs(engine["c6"], engine["tokenizer"], text, device)
    c6_ms = (time.perf_counter() - started) * 1000
    c6_log = np.log(np.clip(c6_probs, 1e-12, 1.0))
    combined = log_scores * (1.0 - engine["c6_weight"]) + c6_log * engine["c6_weight"]
    combined -= np.logaddexp.reduce(combined)
    pre_rerank = np.exp(combined).astype(np.float64)

    top = np.argsort(-combined, kind="stable")[:2]
    a, b = int(top[0]), int(top[1])
    eligible = tuple(sorted((a, b))) in PAIR_IDS
    evidence = None
    evidence_ms = None
    gate = engine["gate"]
    gap = float(combined[a] - combined[b])
    decision = "not-eligible"
    if eligible:
        started = time.perf_counter()
        evidence = _reranker_evidence(engine, text, LABELS[a], LABELS[b])
        evidence_ms = (time.perf_counter() - started) * 1000
        shift = evidence - float(gate["threshold"]) + (1.0 - float(gate["base_margin_multiplier"])) * gap
        combined[a] -= shift / 2.0
        combined[b] += shift / 2.0
        combined -= np.logaddexp.reduce(combined)
        decision = "switched" if int(np.argmax(combined)) != a else "kept"

    result = np.exp(combined).astype(np.float64)
    if trace is not None:
        pool = np.exp(log_scores)
        trace.update({
            "kind": "extension",
            "members": [{
                "id": f"seed_{seed}", "seed": seed, "weight": float(engine["weights"][index]),
                "label": LABELS[int(np.argmax(vector))], "probabilities": _probability_map(vector),
                "inferenceMs": member_ms[index],
            } for index, (seed, vector) in enumerate(zip(SEEDS, member_vectors))],
            "pool": {"label": LABELS[int(np.argmax(pool))], "probabilities": _probability_map(pool)},
            "c6Transfer": {
                "id": "c6_transfer", "weight": float(engine["c6_weight"]),
                "label": LABELS[int(np.argmax(c6_probs))], "probabilities": _probability_map(c6_probs),
                "inferenceMs": c6_ms,
            },
            "fused": {"label": LABELS[a], "probabilities": _probability_map(pre_rerank)},
            "topTwo": [LABELS[a], LABELS[b]],
            "pairEligible": bool(eligible),
            "baseLogGap": gap,
            "evidence": evidence,
            "evidenceMs": evidence_ms,
            "threshold": float(gate["threshold"]),
            "decision": decision,
            "final": {"label": LABELS[int(np.argmax(result))], "probabilities": _probability_map(result)},
        })
    return result


def unload_extension(engine: dict) -> None:
    for key in ("members", "c6", "e5"):
        engine.pop(key, None)
    gc.collect()
    if torch.cuda.is_available():
        torch.cuda.empty_cache()

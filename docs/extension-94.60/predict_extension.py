"""Run the frozen 94.60% six-class extension on user-supplied text."""
from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path

import numpy as np
import torch
from safetensors.torch import load_file
from scipy.special import log_softmax, softmax
from torch import nn
from transformers import AutoModel, AutoModelForSequenceClassification, AutoTokenizer

LABELS = ("sadness", "joy", "love", "anger", "fear", "surprise")
SEEDS = (13, 42, 2026)
GEOMETRIC_WEIGHTS = np.asarray((0.4029698490329492, 0.32379145299830225, 0.27323869796874856))
C6_WEIGHT = 0.15610342477303527
PAIR_EDGES = ((4, 5), (1, 5), (1, 2))
MAX_LENGTH = 128

C6_BASE_SHA256 = "315afcb04495bedacb8c8680b75d8fde0aa2f0eba893021b543c530a03cf814a"
E1_BASE_SHA256 = "6a74afa45809ad9a3f16d3d4a9ea5d9c30995cef41a96ece759beb21969c7df6"


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(4 * 1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def pack(ids, pad_id, device):
    width = max(map(len, ids))
    input_ids = torch.full((len(ids), width), pad_id, dtype=torch.long, device=device)
    attention = torch.zeros((len(ids), width), dtype=torch.long, device=device)
    for row, tokens in enumerate(ids):
        n = len(tokens)
        input_ids[row, :n] = torch.as_tensor(tokens, dtype=torch.long, device=device)
        attention[row, :n] = 1
    return {"input_ids": input_ids, "attention_mask": attention}


def autocast_context(device):
    if device.type == "cuda" and torch.cuda.is_bf16_supported():
        return torch.autocast("cuda", dtype=torch.bfloat16)
    return torch.autocast(device.type, enabled=False)


@torch.inference_mode()
def predict_classifier(model, tokenizer, texts, device, batch_size=64):
    tokens = tokenizer(list(texts), truncation=True, max_length=MAX_LENGTH,
                       return_attention_mask=False)["input_ids"]
    order = np.argsort([len(row) for row in tokens], kind="stable")
    probs = np.empty((len(tokens), len(LABELS)), dtype=np.float32)
    model.eval()
    for start in range(0, len(order), batch_size):
        indices = order[start:start + batch_size]
        batch = pack([tokens[i] for i in indices], tokenizer.pad_token_id, device)
        with autocast_context(device):
            logits = model(**batch).logits.float()
        probs[indices] = logits.softmax(1).cpu().numpy()
    return probs


class CandidateEncoder(nn.Module):
    """Sentence and candidate labels are jointly encoded by the E5 cross-encoder."""
    def __init__(self, e1_base: Path):
        super().__init__()
        self.encoder = AutoModel.from_pretrained(e1_base, local_files_only=True)
        for layer in self.encoder.encoder.layer[:-2]:
            layer.requires_grad_(False)
        self.head = nn.Sequential(
            nn.Linear(self.encoder.config.hidden_size, 128),
            nn.GELU(),
            nn.Linear(128, 1),
        )

    def forward(self, tokens, spans):
        hidden = self.encoder(**tokens).last_hidden_state.float()
        positions = torch.arange(hidden.shape[1], device=hidden.device)
        mask = ((positions >= spans[:, :, 0, None]) & (positions < spans[:, :, 1, None]))
        vectors = torch.bmm(mask.to(hidden.dtype), hidden) / mask.sum(2, keepdim=True).clamp_min(1)
        return self.head(vectors).squeeze(-1)


def pair_rows(tokenizer, texts, top):
    label_token_ids = {
        label: tokenizer(f"emotion {label}", add_special_tokens=False)["input_ids"]
        for label in {LABELS[i] for edge in PAIR_EDGES for i in edge}
    }
    raw = tokenizer(["query: " + text for text in texts], truncation=True,
                    max_length=MAX_LENGTH, add_special_tokens=False,
                    return_attention_mask=False)["input_ids"]
    eligible = []
    for i, (a, b) in enumerate(top):
        ordered = tuple(sorted((int(a), int(b))))
        if ordered in PAIR_EDGES:
            eligible.append(i)
    forward, reverse, spans = [], [], []
    for i in eligible:
        a, b = map(int, top[i])
        ids = raw[i]
        option_a, option_b = label_token_ids[LABELS[a]], label_token_ids[LABELS[b]]
        source = [tokenizer.cls_token_id] + ids[:MAX_LENGTH - 4 - len(option_a) - len(option_b)] + [tokenizer.sep_token_id]
        start = len(source)

        def join(first, second):
            row = source + first + [tokenizer.sep_token_id] + second + [tokenizer.sep_token_id]
            end_first = start + len(first)
            bounds = [[start, end_first], [end_first + 1, end_first + 1 + len(second)]]
            return row, bounds

        ab, ab_spans = join(option_a, option_b)
        ba, ba_spans = join(option_b, option_a)
        forward.append(ab)
        reverse.append(ba)
        spans.append((ab_spans, ba_spans))
    return eligible, forward, reverse, np.asarray(spans, dtype=np.int64)


@torch.inference_mode()
def score_pairs(model, tokenizer, texts, top, device, batch_size=48):
    eligible, forward, reverse, spans = pair_rows(tokenizer, texts, top)
    evidence = np.full(len(texts), -np.inf, dtype=np.float64)
    if not eligible:
        return evidence
    order = np.argsort([len(row) for row in forward], kind="stable")
    model.eval()
    for start in range(0, len(order), batch_size):
        local = order[start:start + batch_size]
        margin_orders = []
        for swap, token_rows in enumerate((forward, reverse)):
            batch = pack([token_rows[i] for i in local], tokenizer.pad_token_id, device)
            bounds = torch.as_tensor(spans[local, swap], dtype=torch.long, device=device)
            with autocast_context(device):
                scores = model(batch, bounds).float()
            margin_orders.append((scores[:, 1 - swap] - scores[:, swap]).cpu().numpy())
        evidence[np.asarray(eligible)[local]] = (margin_orders[0] + margin_orders[1]) / 2
    return evidence


def load_system(extension_root: Path, c6_base: Path, e1_base: Path, device):
    if sha256(c6_base / "model.safetensors") != C6_BASE_SHA256:
        raise ValueError("C6 base checkpoint SHA-256 does not match the extension manifest.")
    if sha256(e1_base / "model.safetensors") != E1_BASE_SHA256:
        raise ValueError("E1 base checkpoint SHA-256 does not match the extension manifest.")

    seed_models, seed_tokenizers = [], []
    for seed in SEEDS:
        bundle = extension_root / "roberta_scale" / f"seed_{seed}"
        receipt = json.loads((extension_root / "roberta_scale" / f"seed_{seed}_receipt.json").read_text(encoding="utf-8"))
        if sha256(bundle / "model.safetensors") != receipt["weight_sha256"]:
            raise ValueError(f"RoBERTa-base seed {seed} weight hash does not match its receipt.")
        seed_models.append(AutoModelForSequenceClassification.from_pretrained(bundle, local_files_only=True).to(device).eval())
        seed_tokenizers.append(AutoTokenizer.from_pretrained(bundle, local_files_only=True))

    c6 = AutoModelForSequenceClassification.from_pretrained(c6_base, local_files_only=True).to(device)
    c6_delta_path = extension_root / "c6" / "c6_120k_upper8_delta.safetensors"
    c6_receipt = json.loads((extension_root / "c6" / "training_receipt.json").read_text(encoding="utf-8"))
    if sha256(c6_delta_path) != c6_receipt["delta_sha256"]:
        raise ValueError("C6 transfer delta hash does not match its receipt.")
    c6_delta = load_file(str(c6_delta_path), device="cpu")
    c6_result = c6.load_state_dict(c6_delta, strict=False)
    if c6_result.unexpected_keys:
        raise ValueError("C6 delta has unexpected parameter names.")
    c6.eval()

    reranker = CandidateEncoder(e1_base).to(device)
    e5_delta_path = extension_root / "e5_reranker" / "e5_pair_reranker_top2_delta.safetensors"
    e5_receipt = json.loads((extension_root / "e5_reranker" / "training_receipt.json").read_text(encoding="utf-8"))
    if sha256(e5_delta_path) != e5_receipt["delta_sha256"]:
        raise ValueError("E5 reranker delta hash does not match its receipt.")
    e5_delta = load_file(str(e5_delta_path), device="cpu")
    e5_result = reranker.load_state_dict(e5_delta, strict=False)
    if e5_result.unexpected_keys:
        raise ValueError("E5 delta has unexpected parameter names.")
    reranker.eval()
    e5_tokenizer = AutoTokenizer.from_pretrained(e1_base, local_files_only=True, fix_mistral_regex=False)
    return seed_models, seed_tokenizers, c6, AutoTokenizer.from_pretrained(c6_base, local_files_only=True), reranker, e5_tokenizer


@torch.inference_mode()
def predict(texts, extension_root: Path, c6_base: Path, e1_base: Path, device):
    models = load_system(extension_root, c6_base, e1_base, device)
    seed_models, seed_tokenizers, c6, c6_tokenizer, reranker, e5_tokenizer = models
    member_logs = []
    for model, tokenizer in zip(seed_models, seed_tokenizers, strict=True):
        member_logs.append(np.log(predict_classifier(model, tokenizer, texts, device).clip(min=1e-12)))
        del model
        if device.type == "cuda":
            torch.cuda.empty_cache()
    base = log_softmax(np.einsum("s,snc->nc", GEOMETRIC_WEIGHTS, np.stack(member_logs)), axis=1)
    c6_probs = predict_classifier(c6, c6_tokenizer, texts, device)
    mixed = log_softmax((1 - C6_WEIGHT) * base + C6_WEIGHT * np.log(c6_probs.clip(min=1e-12)), axis=1)
    top = np.argsort(-mixed, axis=1, kind="stable")[:, :2]
    evidence = score_pairs(reranker, e5_tokenizer, texts, top, device)
    ids = np.arange(len(texts))
    base_gap = mixed[ids, top[:, 0]] - mixed[ids, top[:, 1]]
    switch = evidence >= 1.5 + base_gap
    prediction = np.where(switch, top[:, 1], top[:, 0])
    return [{
        "label": LABELS[int(label)],
        "base_probability_for_selected_label": float(np.exp(mixed[i, int(label)])),
        "reranked": bool(switch[i]),
        "base_top_two": [LABELS[int(x)] for x in top[i]],
    } for i, label in enumerate(prediction)]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--extension-root", type=Path, required=True,
                        help="Directory containing roberta_scale/, c6/, and e5_reranker/ after extracting both release assets.")
    parser.add_argument("--c6-base", type=Path, required=True,
                        help="Exact C6 seed-2026 checkpoint directory from the v2026.11.23 base release.")
    parser.add_argument("--e1-base", type=Path, required=True,
                        help="Exact E1-balanced Multilingual E5-small checkpoint directory from the v2026.11.23 base release.")
    parser.add_argument("--text", nargs="+", required=True, help="One or more English sentences to classify.")
    parser.add_argument("--device", default="cuda" if torch.cuda.is_available() else "cpu")
    args = parser.parse_args()
    results = predict(args.text, args.extension_root, args.c6_base, args.e1_base, torch.device(args.device))
    print(json.dumps([{"text": text, **result} for text, result in zip(args.text, results, strict=True)], indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()

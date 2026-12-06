"""Local HTTP server for offline classifiers and an optional, user-initiated provider proxy."""
from __future__ import annotations

from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import gc
import hashlib
import json
import os
import ctypes
from pathlib import Path
import threading
import time
import traceback
import urllib.error
import urllib.parse
import urllib.request

APP_ROOT = Path(__file__).resolve().parent.parent
RUNTIME_ROOT = Path(__file__).resolve().parent
LABELS = ("sadness", "joy", "love", "anger", "fear", "surprise")
MAX_BODY = 20_000
MAX_PROVIDER_BODY = 32_000
PROVIDERS = {
    "deepseek": {
        "name": "DeepSeek",
        "url": "https://api.deepseek.com/chat/completions",
        "models": ("deepseek-v4-flash", "deepseek-v4-pro"),
    },
    "openai": {
        "name": "OpenAI",
        "url": "https://api.openai.com/v1/chat/completions",
        "models": ("gpt-4o-mini", "gpt-4o"),
    },
}

MODELS = (
    {"id": "b1", "family": "TF-IDF / Logistic Regression", "name": "B1: Unigram TF-IDF + Logistic Regression", "group": "Baseline", "pack": "classic", "packName": "Classical models", "packDescription": "Five fitted scikit-learn pipelines (B1, B2, M3, M4 C=1, M4 C=4).", "file": "b1_tfidf_lr.joblib", "metric": "B1", "split": "test"},
    {"id": "b2", "family": "TF-IDF / Multinomial Naive Bayes", "name": "B2: Unigram TF-IDF + MultinomialNB", "group": "Baseline", "pack": "classic", "packName": "Classical models", "packDescription": "Five fitted scikit-learn pipelines (B1, B2, M3, M4 C=1, M4 C=4).", "file": "b2_tfidf_nb.joblib", "metric": "B2", "split": "test"},
    {"id": "m3", "family": "TF-IDF / Logistic Regression", "name": "M3: Unigram + Bigram Logistic Regression", "group": "N-gram upgrade", "pack": "classic", "packName": "Classical models", "packDescription": "Five fitted scikit-learn pipelines (B1, B2, M3, M4 C=1, M4 C=4).", "file": "m3_tfidf_lr.joblib", "metric": "M3", "split": "test"},
    {"id": "m4_c1", "family": "Balanced TF-IDF / Logistic Regression · C=1", "name": "M4 controlled: Balanced Logistic Regression · C=1", "group": "Class-weighting upgrade", "pack": "classic", "packName": "Classical models", "packDescription": "Five fitted scikit-learn pipelines (B1, B2, M3, M4 C=1, M4 C=4).", "file": "m4_c1.joblib", "metric": "M4-C1", "split": "test"},
    {"id": "m4", "family": "Balanced TF-IDF / Logistic Regression · C=4", "name": "M4 selected: Balanced Logistic Regression · C=4", "group": "Class-weighting upgrade", "pack": "classic", "packName": "Classical models", "packDescription": "Five fitted scikit-learn pipelines (B1, B2, M3, M4 C=1, M4 C=4).", "file": "m4_c4.joblib", "metric": "M4-C4", "split": "test"},
    {"id": "e1", "family": "multilingual-E5-small · full fine-tuning", "name": "E1: Multilingual-E5-small · Full fine-tuning", "group": "Multilingual model", "pack": "multilingual_e5_e1", "packName": "E1 fine-tuned multilingual-E5", "packDescription": "E5-small, fully fine-tuned, with its trained six-class head.", "path": Path("multilingual_e5_e1"), "metric": "E1-balanced", "split": "test"},
    {"id": "c5", "family": "RoBERTa-base · C5 equals C3", "name": "C5: RoBERTa-base + E5 teacher-gate study", "group": "Teacher-gate experiment", "pack": "roberta_base", "packName": "RoBERTa-base + C5 alias", "packDescription": "One C3 checkpoint provides both C3 and C5; the trained C5 gate was inactive.", "path": Path("roberta_base/C3_s2026"), "metric": "C5", "split": "test"},
    {"id": "c6", "family": "RoBERTa-large · pairwise auxiliary heads", "name": "C6: RoBERTa-large + Pairwise Auxiliary Heads", "group": "Large + pairwise objectives", "pack": "roberta_large", "packName": "C6 RoBERTa-large", "packDescription": "One 355.37M-parameter RoBERTa-large inference checkpoint.", "path": Path("roberta_large/C6_s2026"), "metric": "C6", "split": "test"},
    {"id": "extension_9460", "family": "Three-seed RoBERTa-base + C6 transfer + E5 pair reranker", "name": "94.60% Extension: Multi-branch + selective reranking", "group": "Research extension", "pack": "extension_9460", "packName": "94.60% multi-branch extension", "packDescription": "Three independently fine-tuned RoBERTa-base branches, an upper-layer C6 transfer, and a selective E5 pair reranker.", "path": Path("extension_9460"), "metric": "extension_9460", "split": "test"},
    {"id": "teacher_e5", "family": "multilingual-E5-small · frozen teacher", "name": "E5 teacher: Frozen embeddings + Logistic Regression", "group": "E5 teacher diagnostic", "pack": "multilingual_e5_teacher", "packName": "Frozen E5 teacher", "packDescription": "Frozen base E5 encoder plus the separately fitted train-only logistic head.", "path": Path("multilingual_e5_teacher"), "metric": "E5 teacher", "split": "test"},
    {"id": "bert", "family": "BERT-base-uncased · full fine-tuning", "name": "BERT-base: Full fine-tuning · Balanced", "group": "BERT upgrade · validation only", "pack": "bert", "packName": "BERT-base", "packDescription": "Task-fine-tuned BERT-base classifier; only validation results are reported.", "path": Path("bert"), "metric": "BERT", "split": "validation"},
)

_lock = threading.RLock()
_engine = None
_loaded_model_id = None
SERVICE_NAME = "Local emotion-classification service"
SERVICE_VERSION = "1.2.0"


CLASSIC_ROOT = RUNTIME_ROOT / "classic_webapp"
WEBAPP_FILES = {
    "classic": (CLASSIC_ROOT / "index.html", CLASSIC_ROOT / "app.js"),
    "extension": tuple(RUNTIME_ROOT / name for name in
                       ("index.html", "app.js", "styles.css", "viz.js", "research.json")),
}


def _available_system_memory() -> int | None:
    class MemoryStatus(ctypes.Structure):
        _fields_ = [("dwLength", ctypes.c_ulong), ("dwMemoryLoad", ctypes.c_ulong),
                    ("ullTotalPhys", ctypes.c_ulonglong), ("ullAvailPhys", ctypes.c_ulonglong),
                    ("ullTotalPageFile", ctypes.c_ulonglong), ("ullAvailPageFile", ctypes.c_ulonglong),
                    ("ullTotalVirtual", ctypes.c_ulonglong), ("ullAvailVirtual", ctypes.c_ulonglong),
                    ("ullAvailExtendedVirtual", ctypes.c_ulonglong)]

    try:
        status = MemoryStatus()
        status.dwLength = ctypes.sizeof(status)
        if ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(status)):
            return int(status.ullAvailPhys)
    except (AttributeError, OSError):
        pass
    return None


def user_config_dirs() -> list[Path]:
    local_app_data = os.environ.get("LOCALAPPDATA")
    base = Path(local_app_data) if local_app_data else Path.home() / ".local/share"
    current = base / "EmotionClassifier"
    paths = [current]
    if base.is_dir():
        paths.extend(path for path in sorted(base.iterdir())
                     if path.is_dir() and path != current
                     and ((path / "model-root.json").is_file() or (path / "model-paths.json").is_file()))
    return paths


def user_config_dir() -> Path:
    return next((path for path in user_config_dirs() if path.exists()), user_config_dirs()[0])


def model_override_paths() -> dict[str, Path]:
    configured = os.environ.get("EMOTION_CLASSIFIER_MODEL_PATHS_FILE", "").strip()
    paths = ([Path(configured).expanduser()] if configured else []) + [
        config_dir / "model-paths.json" for config_dir in user_config_dirs()
    ]
    for path in paths:
        if not path.is_file():
            continue
        try:
            values = json.loads(path.read_text(encoding="utf-8-sig"))
        except (OSError, json.JSONDecodeError):
            continue
        if isinstance(values, dict):
            return {key: Path(value).expanduser().resolve() for key, value in values.items()
                    if key in {model["id"] for model in MODELS} and isinstance(value, str) and value.strip()}
    return {}


def model_root() -> Path:
    configured = os.environ.get("EMOTION_CLASSIFIER_MODEL_DIR", "").strip()
    if configured:
        return Path(configured).expanduser().resolve()
    for config_dir in user_config_dirs():
        persisted = config_dir / "model-root.json"
        if not persisted.is_file():
            continue
        try:
            value = json.loads(persisted.read_text(encoding="utf-8-sig")).get("path", "")
            if isinstance(value, str) and value.strip():
                return Path(value).expanduser().resolve()
        except (OSError, json.JSONDecodeError, AttributeError):
            continue
    return (APP_ROOT / "models").resolve()


def service_instance_key() -> str:
    classical_only = int(os.environ.get("EMOTION_CLASSIFIER_CLASSICAL_ONLY") == "1")
    identity = f"{APP_ROOT}\n{model_root()}\n{classical_only}".lower().encode("utf-8")
    return hashlib.sha256(identity).hexdigest()[:20]


def benchmark():
    return json.loads((RUNTIME_ROOT / "benchmark.json").read_text(encoding="utf-8"))


def research():
    path = RUNTIME_ROOT / "research.json"
    if not path.is_file():
        raise FileNotFoundError("The research summary file is missing from this package.")
    return json.loads(path.read_text(encoding="utf-8"))


def file_for(model: dict) -> Path:
    overridden = model_override_paths().get(model["id"])
    if overridden is not None:
        return overridden
    root = model_root()
    if "file" in model:
        return root / "classic" / model["file"]
    return root / model["path"]


def is_ready(model: dict) -> bool:
    classical_only = os.environ.get("EMOTION_CLASSIFIER_CLASSICAL_ONLY", "")
    if classical_only == "1" and "file" not in model:
        return False
    path = file_for(model)
    if model["id"] == "extension_9460":
        extension_files = (
            path / "scale" / "roberta_scale" / "seed_13" / "model.safetensors",
            path / "scale" / "roberta_scale" / "seed_42" / "model.safetensors",
            path / "scale" / "roberta_scale" / "seed_2026" / "model.safetensors",
            path / "deltas" / "c6" / "c6_120k_upper8_delta.safetensors",
            path / "deltas" / "e5_reranker" / "e5_pair_reranker_top2_delta.safetensors",
        )
        c6 = next(row for row in MODELS if row["id"] == "c6")
        e1 = next(row for row in MODELS if row["id"] == "e1")
        return all(item.is_file() for item in extension_files) and is_ready(c6) and is_ready(e1)
    if model["id"] == "e1":
        return (path.is_dir() and (path / "config.json").is_file() and (path / "training.json").is_file()
                and (path / "tokenizer.json").is_file() and (path / "model.safetensors").is_file()
                and (path / "head.safetensors").is_file())
    if model["id"] == "teacher_e5":
        return ((path / "encoder" / "model.safetensors").is_file()
                and (path / "encoder" / "config.json").is_file()
                and any((path / "encoder" / name).is_file() for name in ("tokenizer.json", "sentencepiece.bpe.model"))
                and (path / "classifier.json").is_file())
    if "file" in model:
        return path.is_file() and path.suffix.lower() == ".joblib"
    tokenizer_ready = any((path / name).is_file() for name in ("tokenizer.json", "vocab.json", "vocab.txt"))
    weights_ready = (path / "model.safetensors").is_file() or (path / "pytorch_model.bin").is_file()
    return path.is_dir() and (path / "config.json").is_file() and tokenizer_ready and weights_ready


def public_models():
    table = {row["id"]: row for row in benchmark()["models"]}
    result = []
    for model in MODELS:
        metrics = table[model["metric"] if model["metric"] in table else model["id"]]
        result.append({key: value for key, value in {
            "id": model["id"], "family": model["family"], "name": model["name"], "group": model["group"],
            "pack": model["pack"], "packName": model["packName"], "packDescription": model["packDescription"],
            "split": model["split"], "accuracy": metrics["accuracy"], "macroF1": metrics["macroF1"],
            "ready": is_ready(model),
        }.items()})
    return result


def _ensure_engine(model_id: str):
    global _engine, _loaded_model_id
    if _loaded_model_id == model_id and _engine is not None:
        return _engine
    model = next((entry for entry in MODELS if entry["id"] == model_id), None)
    if model is None or not is_ready(model):
        raise FileNotFoundError("This model pack is not installed in the local model directory.")
    path = file_for(model)

    if "file" in model:
        import joblib
        if _loaded_model_id is not None:
            _engine = None
            gc.collect()
            import sys
            torch_module = sys.modules.get("torch")
            if torch_module is not None and torch_module.cuda.is_available():
                torch_module.cuda.empty_cache()
        _engine = {"kind": "sklearn", "model": joblib.load(path), "device": "cpu"}
        _loaded_model_id = model_id
        return _engine

    import torch
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    if _loaded_model_id is not None:
        _engine = None
        gc.collect()
        if torch.cuda.is_available():
            torch.cuda.empty_cache()
    if model_id in ("c5", "c6", "bert"):
        from transformers import AutoModelForSequenceClassification, AutoTokenizer
        _engine = {
            "kind": "sequence", "model": AutoModelForSequenceClassification.from_pretrained(path, local_files_only=True).to(device).eval(),
            "tokenizer": AutoTokenizer.from_pretrained(path, local_files_only=True), "device": device,
            "prefix": "", "max_length": 128,
        }
    elif model_id == "extension_9460":
        from extension_runtime import load_extension
        c6_row = next(row for row in MODELS if row["id"] == "c6")
        e1_row = next(row for row in MODELS if row["id"] == "e1")
        if device.type == "cuda":
            try:
                free_vram = torch.cuda.mem_get_info(device)[0]
                if free_vram < 8 * 1024**3:
                    device = torch.device("cpu")
            except Exception:
                device = torch.device("cpu")
        if device.type == "cpu":
            available = _available_system_memory()
            if available is not None and available < 5 * 1024**3:
                raise RuntimeError("The 94.60% extension needs about 5 GiB of free system memory for CPU inference. Close other large applications and retry.")
        try:
            _engine = load_extension(model_root(), path, device, file_for(c6_row), file_for(e1_row))
        except torch.cuda.OutOfMemoryError:
            gc.collect()
            torch.cuda.empty_cache()
            available = _available_system_memory()
            if available is not None and available < 5 * 1024**3:
                raise RuntimeError("CUDA ran out of memory and less than 5 GiB of system memory is available for CPU fallback. Close other large applications and retry.")
            _engine = load_extension(model_root(), path, torch.device("cpu"), file_for(c6_row), file_for(e1_row))
        _engine["kind"] = "extension"
    elif model_id == "e1":
        from safetensors.torch import load_file
        from transformers import AutoModel, AutoTokenizer
        config = json.loads((path / "training.json").read_text(encoding="utf-8"))
        encoder = AutoModel.from_pretrained(path, local_files_only=True).to(device).eval()
        head = torch.nn.Linear(encoder.config.hidden_size, len(LABELS))
        head.load_state_dict(load_file(str(path / "head.safetensors"), device="cpu"))
        _engine = {"kind": "e5", "model": encoder, "head": head.to(device).eval(),
                   "tokenizer": AutoTokenizer.from_pretrained(path, local_files_only=True, fix_mistral_regex=False),
                   "device": device, "max_length": int(config["max_length"])}
    else:
        from transformers import AutoModel, AutoTokenizer
        teacher = json.loads((path / "classifier.json").read_text(encoding="utf-8"))
        _engine = {
            "kind": "teacher", "model": AutoModel.from_pretrained(path / "encoder", local_files_only=True).to(device).eval(),
            "tokenizer": AutoTokenizer.from_pretrained(path / "encoder", local_files_only=True, fix_mistral_regex=False),
            "device": device, "weights": teacher["weights"], "max_length": 128,
        }
    _loaded_model_id = model_id
    return _engine


def predict(model_id: str, text: str):
    global _engine
    row = next((item for item in MODELS if item["id"] == model_id), None)
    if row is None:
        raise ValueError("Unknown model selection.")
    if not is_ready(row):
        raise FileNotFoundError("This model pack is not installed. Install its separate model archive and restart the server.")

    import numpy as np
    if "file" in row:
        with _lock:
            engine = _ensure_engine(model_id)
            started = time.perf_counter()
            vector = np.asarray(engine["model"].predict_proba([text])[0], dtype=np.float64)
            values = {LABELS[int(class_id)]: float(vector[index])
                      for index, class_id in enumerate(engine["model"].classes_)}
            best = max(values, key=values.get)
            return {
                "label": best, "confidence": values[best], "probabilities": values,
                "model": model_id, "modelName": row["name"], "runtime": "cpu",
                "inferenceMs": (time.perf_counter() - started) * 1000,
                "trace": {"kind": "single", "stages": [{
                    "id": model_id, "name": row["name"], "label": best, "probabilities": values,
                }]},
            }

    import torch
    trace = None
    with _lock, torch.inference_mode():
        engine = _ensure_engine(model_id)
        started = time.perf_counter()
        device = engine["device"]
        if engine["kind"] == "sklearn":
            vector = engine["model"].predict_proba([text])[0]
        elif engine["kind"] == "extension":
            from extension_runtime import predict_extension
            trace = {"kind": "extension"}
            vector = predict_extension(engine, text, trace)
        else:
            token_text = ("query: " if model_id in ("e1", "teacher_e5") else "") + text
            tokenized = engine["tokenizer"]([token_text], truncation=True, max_length=engine["max_length"], return_tensors="pt")
            batch = {key: value.to(device) for key, value in tokenized.items()}
            use_bf16 = device.type == "cuda" and torch.cuda.is_bf16_supported()
            with torch.autocast(device.type, dtype=torch.bfloat16, enabled=use_bf16):
                if engine["kind"] == "sequence":
                    logits = engine["model"](**batch).logits[0].float()
                    probs = logits.softmax(dim=-1).cpu().numpy()
                else:
                    output = engine["model"](**batch).last_hidden_state
                    mask = batch["attention_mask"].unsqueeze(-1).to(output.dtype)
                    pooled = torch.nn.functional.normalize((output * mask).sum(1) / mask.sum(1).clamp(min=1e-9), p=2, dim=1)
                    if engine["kind"] == "e5":
                        probs = engine["head"](pooled.float()).softmax(dim=-1)[0].cpu().numpy()
                    else:
                        weights = engine["weights"]
                        score = pooled.float().cpu().numpy() @ np.asarray(weights["coef"], dtype=np.float32).T
                        score = score[0] + np.asarray(weights["intercept"], dtype=np.float32)
                        score = score - score.max()
                        probs = np.exp(score) / np.exp(score).sum()
            vector = probs
        vector = np.asarray(vector, dtype=np.float64)
        class_ids = tuple(int(value) for value in (engine["model"].classes_ if engine["kind"] == "sklearn" else range(len(LABELS))))
        values = {LABELS[class_id]: float(vector[index]) for index, class_id in enumerate(class_ids)}
        best = max(values, key=values.get)
        if trace is None:
            trace = {"kind": "single", "stages": [{
                "id": model_id, "name": row["name"], "label": best, "probabilities": values,
            }]}
        return {
            "label": best, "confidence": values[best], "probabilities": values,
            "model": model_id, "modelName": row["name"], "runtime": str(device),
            "inferenceMs": (time.perf_counter() - started) * 1000,
            "trace": trace,
        }


def call_provider(body: dict, test_only: bool = False):
    provider = body.get("provider")
    if not isinstance(provider, str):
        raise ValueError("Choose DeepSeek or OpenAI.")
    config = PROVIDERS.get(provider)
    if config is None:
        raise ValueError("Choose DeepSeek or OpenAI.")
    api_key = body.get("apiKey")
    if not isinstance(api_key, str) or not api_key.strip() or len(api_key) > 300:
        raise ValueError(f"Enter a valid {config['name']} API key.")
    model = body.get("model")
    if not isinstance(model, str) or not model.strip() or len(model) > 128:
        raise ValueError("Enter a valid model ID.")
    if provider == "openai":
        valid_model_chars = all((char.isascii() and char.isalnum()) or char in "._:/-" for char in model)
        if not valid_model_chars:
            raise ValueError("The OpenAI model ID may contain only letters, numbers, dot, underscore, colon, slash, or hyphen.")
    elif model not in config["models"]:
        raise ValueError("Choose a supported model for this provider.")
    if test_only:
        prompt = "Reply with the single word connected."
        max_tokens = 8
    else:
        prompt = body.get("prompt")
        if not isinstance(prompt, str) or not prompt.strip():
            raise ValueError("Enter a question for the provider.")
        if len(prompt) > 10_000:
            raise ValueError("The provider prompt must be 10,000 characters or fewer.")
        max_tokens = 800

    if provider == "openai":
        request_body = {
            "model": model,
            "messages": [{"role": "user", "content": prompt.strip()}],
            "max_completion_tokens": max_tokens,
        }
    else:
        request_body = {
            "model": model,
            "messages": [{"role": "user", "content": prompt.strip()}],
            "max_tokens": max_tokens,
            "temperature": 0.2,
        }
    payload = json.dumps(request_body).encode("utf-8")
    request = urllib.request.Request(
        config["url"],
        data=payload,
        headers={
            "Authorization": f"Bearer {api_key.strip()}",
            "Content-Type": "application/json",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=60) as response:
            raw = response.read(2_000_001)
        if len(raw) > 2_000_000:
            raise ValueError("The provider response exceeded the 2 MB limit.")
        result = json.loads(raw.decode("utf-8"))
    except urllib.error.HTTPError as error:
        try:
            detail = json.loads(error.read(64_000).decode("utf-8"))
            message = detail.get("error", {}).get("message") if isinstance(detail, dict) else None
        except (UnicodeDecodeError, json.JSONDecodeError):
            message = None
        raise RuntimeError(message or f"{config['name']} rejected the request ({error.code}).") from None
    except (urllib.error.URLError, TimeoutError) as error:
        raise RuntimeError(f"Could not reach {config['name']}: {error}") from None
    except (UnicodeDecodeError, json.JSONDecodeError) as error:
        raise RuntimeError(f"{config['name']} returned an invalid response.") from error

    choices = result.get("choices") if isinstance(result, dict) else None
    first_choice = choices[0] if isinstance(choices, list) and choices else None
    message = first_choice.get("message") if isinstance(first_choice, dict) else None
    answer = message.get("content") if isinstance(message, dict) else None
    if not isinstance(answer, str) or not answer.strip():
        raise RuntimeError(f"{config['name']} returned no answer.")
    return {"status": "ok", "provider": provider, "model": model, "answer": answer.strip()}


class Handler(BaseHTTPRequestHandler):
    server_version = f"EmotionClassifierLocal/{SERVICE_VERSION}"

    def log_message(self, fmt, *args):
        quiet = os.environ.get("EMOTION_CLASSIFIER_QUIET", "")
        if quiet != "1":
            super().log_message(fmt, *args)

    def _send(self, status: int, data: bytes, content_type: str):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Content-Security-Policy", "default-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; script-src 'self'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; frame-ancestors 'none'")
        self.end_headers()
        self.wfile.write(data)

    def _json(self, status: int, value):
        self._send(status, json.dumps(value, ensure_ascii=False).encode("utf-8"), "application/json; charset=utf-8")

    def _static(self, path: Path, content_type: str):
        try:
            data = path.read_bytes()
        except OSError:
            return self._json(404, {"error": "App file unavailable. Extract the complete app ZIP."})
        return self._send(200, data, content_type)

    def do_GET(self):
        route = urllib.parse.urlsplit(self.path).path
        if route == "/favicon.ico":
            self.send_response(204)
            self.send_header("Cache-Control", "public, max-age=86400")
            self.end_headers()
            return
        if route in ("/", "/index.html", "/classic", "/classic/", "/classic/index.html"):
            return self._static(CLASSIC_ROOT / "index.html", "text/html; charset=utf-8")
        if route in ("/extension", "/extension/", "/extension/index.html"):
            return self._static(RUNTIME_ROOT / "index.html", "text/html; charset=utf-8")
        if route in ("/app.js", "/classic/app.js"):
            return self._static(CLASSIC_ROOT / "app.js", "text/javascript; charset=utf-8")
        if route == "/extension/app.js":
            return self._static(RUNTIME_ROOT / "app.js", "text/javascript; charset=utf-8")
        if route == "/viz.js":
            return self._static(RUNTIME_ROOT / "viz.js", "text/javascript; charset=utf-8")
        if route == "/styles.css":
            return self._static(RUNTIME_ROOT / "styles.css", "text/css; charset=utf-8")
        if route in ("/research.json", "/api/research"):
            try:
                return self._json(200, research())
            except (FileNotFoundError, json.JSONDecodeError):
                return self._json(404, {"error": "Research summary unavailable."})
        if route.startswith("/assets/"):
            asset = (RUNTIME_ROOT / route.lstrip("/")).resolve()
            allowed_root = (RUNTIME_ROOT / "assets").resolve()
            if not asset.is_relative_to(allowed_root) or not asset.is_file():
                return self._json(404, {"error": "Not found."})
            content_type = {
                ".woff2": "font/woff2", ".svg": "image/svg+xml", ".png": "image/png",
                ".json": "application/json; charset=utf-8",
            }.get(asset.suffix.lower())
            if content_type is None:
                return self._json(404, {"error": "Not found."})
            return self._send(200, asset.read_bytes(), content_type)
        if route == "/api/health":
            available = [model for model in MODELS if is_ready(model)]
            try:
                from importlib.metadata import version
                runtime = f"local inference ready · PyTorch {version('torch')}"
            except Exception:
                if any("file" in model for model in available):
                    runtime = "classical CPU inference ready · PyTorch unavailable"
                else:
                    runtime = "Python inference dependencies are not installed"
            return self._json(200, {"status": "ok", "service": SERVICE_NAME, "serviceVersion": SERVICE_VERSION,
                                    "instanceKey": service_instance_key(), "runtime": runtime,
                                    "webApps": [name for name, files in WEBAPP_FILES.items() if all(p.is_file() for p in files)],
                                    "availableModels": len(available), "totalModels": len(MODELS)})
        if route == "/api/models":
            return self._json(200, {"models": public_models()})
        if route == "/api/benchmark":
            return self._json(200, benchmark())
        self._json(404, {"error": "Not found."})

    def do_POST(self):
        route = urllib.parse.urlsplit(self.path).path
        if route not in ("/api/predict", "/api/provider/test", "/api/provider/chat"):
            self._json(404, {"error": "Not found."})
            return
        try:
            length = int(self.headers.get("content-length", "0"))
            max_body = MAX_PROVIDER_BODY if route.startswith("/api/provider/") else MAX_BODY
            if length <= 0 or length > max_body:
                raise ValueError(f"Request body must be between 1 and {max_body:,} bytes.")
            body = json.loads(self.rfile.read(length).decode("utf-8"))
            if not isinstance(body, dict):
                raise ValueError("Request body must be a JSON object.")
            if route == "/api/provider/test":
                self._json(200, call_provider(body, test_only=True))
                return
            if route == "/api/provider/chat":
                self._json(200, call_provider(body))
                return
            text = body.get("text")
            model = body.get("model")
            if not isinstance(text, str) or not text.strip():
                raise ValueError("The text field is required.")
            if len(text) > 5000:
                raise ValueError("Text must be 5,000 characters or fewer.")
            if not isinstance(model, str):
                raise ValueError("Choose one of the available local models.")
            self._json(200, predict(model, text.strip()))
        except FileNotFoundError as error:
            self._json(503, {"error": str(error)})
        except (ValueError, UnicodeDecodeError, json.JSONDecodeError) as error:
            self._json(400, {"error": str(error)})
        except RuntimeError as error:
            self._json(502, {"error": str(error)})
        except Exception:
            traceback.print_exc()
            self._json(500, {"error": "The local model failed to load or run. See the local server log."})


def main():
    host = os.environ.get("HOST", "127.0.0.1")
    port = int(os.environ.get("PORT", "4173"))
    ThreadingHTTPServer((host, port), Handler).serve_forever()


if __name__ == "__main__":
    main()

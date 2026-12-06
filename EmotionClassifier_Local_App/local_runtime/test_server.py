"""Fast local API and metadata checks; no model files or test-set inference."""
import json
import builtins
from http.server import ThreadingHTTPServer
import os
from pathlib import Path
from tempfile import TemporaryDirectory
import threading
import unittest
from unittest.mock import patch
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from . import server


class LocalServerTests(unittest.TestCase):
    def test_provider_proxy_uses_only_allowlisted_hosts_and_does_not_forward_key_in_body(self):
        with self.assertRaises(ValueError):
            server.call_provider({"provider": "https://example.com", "apiKey": "key", "model": "x"}, test_only=True)

        class Response:
            def __enter__(self):
                return self

            def __exit__(self, *_args):
                return False

            def read(self, _limit):
                return b'{"choices":[{"message":{"content":"connected"}}]}'

        requests = []

        def fake_open(request, timeout):
            requests.append((request, timeout))
            return Response()

        with patch("local_runtime.server.urllib.request.urlopen", side_effect=fake_open):
            result = server.call_provider({
                "provider": "deepseek", "apiKey": "session-secret", "model": "deepseek-v4-flash",
            }, test_only=True)
        self.assertEqual(result["answer"], "connected")
        request, timeout = requests[0]
        self.assertEqual(request.full_url, server.PROVIDERS["deepseek"]["url"])
        self.assertEqual(timeout, 60)
        self.assertEqual(request.get_header("Authorization"), "Bearer session-secret")
        self.assertNotIn(b"session-secret", request.data)

    def test_openai_provider_accepts_a_user_supplied_model_id(self):
        class Response:
            def __enter__(self): return self
            def __exit__(self, *_args): return False
            def read(self, _limit): return b'{"choices":[{"message":{"content":"ok"}}]}'

        requests = []
        def fake_open(request, timeout):
            requests.append(request)
            return Response()

        with patch("local_runtime.server.urllib.request.urlopen", side_effect=fake_open):
            answer = server.call_provider({
                "provider": "openai", "apiKey": "session-secret", "model": "org/custom-model-v2",
            }, test_only=True)
        self.assertEqual(answer["model"], "org/custom-model-v2")
        payload = json.loads(requests[0].data)
        self.assertEqual(payload["model"], "org/custom-model-v2")
        self.assertEqual(payload["max_completion_tokens"], 8)
        self.assertNotIn("max_tokens", payload)
        self.assertNotIn("temperature", payload)
        self.assertEqual(requests[0].full_url, server.PROVIDERS["openai"]["url"])

        with self.assertRaises(ValueError):
            server.call_provider({"provider": "openai", "apiKey": "key", "model": "bad model"}, test_only=True)

    def test_benchmark_keeps_benchmark_split_and_caveats(self):
        table = server.benchmark()
        self.assertEqual(table["testRows"], 2000)
        self.assertEqual(sum(row["id"] == "bert" for row in table["models"]), 1)
        self.assertEqual(next(row for row in table["models"] if row["id"] == "bert")["split"], "validation")
        self.assertRegex(table["scope"], r"(?i)official.*2,000-example test split")

    def test_c5_alias_is_one_roberta_base_model(self):
        c3_path = next(row["path"] for row in server.MODELS if row["id"] == "c5")
        self.assertEqual(c3_path.as_posix(), "roberta_base/C3_s2026")
        self.assertEqual(sum(row["pack"] == "roberta_base" for row in server.MODELS), 1)

    def test_per_model_absolute_paths_override_the_model_root_without_leaking(self):
        with TemporaryDirectory() as scratch:
            root = Path(scratch)
            direct_joblib = root / "my_baseline.joblib"
            direct_joblib.write_bytes(b"test-placeholder")
            direct_transformer = root / "my_roberta"
            direct_transformer.mkdir()
            for name in ("config.json", "tokenizer.json", "model.safetensors"):
                (direct_transformer / name).write_text("{}", encoding="utf-8")
            config = root / "model-paths.json"
            config.write_text(json.dumps({"b1": str(direct_joblib), "c5": str(direct_transformer)}), encoding="utf-8")
            with patch.dict(os.environ, {
                "EMOTION_CLASSIFIER_MODEL_DIR": str(root / "empty-root"),
                "EMOTION_CLASSIFIER_MODEL_PATHS_FILE": str(config),
            }):
                ready = {row["id"]: row["ready"] for row in server.public_models()}
                self.assertTrue(ready["b1"])
                self.assertTrue(ready["c5"])
                self.assertEqual(server.file_for(next(row for row in server.MODELS if row["id"] == "b1")), direct_joblib.resolve())
                self.assertNotIn(str(direct_joblib), json.dumps(server.public_models()))

    def test_classical_prediction_does_not_need_to_import_torch(self):
        model = next(row for row in server.MODELS if row["id"] == "m4")
        if not server.is_ready(model):
            self.skipTest("Bundled classical model archive is not installed")
        original_import = builtins.__import__

        def deny_torch(name, *args, **kwargs):
            if name == "torch":
                raise AssertionError("Classical inference must not import PyTorch")
            return original_import(name, *args, **kwargs)

        with patch("builtins.__import__", side_effect=deny_torch):
            result = server.predict("m4", "I am happy that everything worked out today.")
        self.assertEqual(result["model"], "m4")
        self.assertEqual(set(result["probabilities"]), set(server.LABELS))
        self.assertAlmostEqual(sum(result["probabilities"].values()), 1.0, places=6)

    def test_health_and_classical_mode_do_not_require_torch_dll_loading(self):
        httpd = ThreadingHTTPServer(("127.0.0.1", 0), server.Handler)
        thread = threading.Thread(target=httpd.serve_forever, daemon=True)
        thread.start()
        base = f"http://127.0.0.1:{httpd.server_port}"
        original_import = builtins.__import__

        def deny_torch(name, *args, **kwargs):
            if name == "torch":
                raise AssertionError("health and classical-only inventory must not import PyTorch")
            return original_import(name, *args, **kwargs)

        try:
            with patch("builtins.__import__", side_effect=deny_torch):
                with patch.dict(os.environ, {"EMOTION_CLASSIFIER_CLASSICAL_ONLY": "1"}):
                    with urlopen(base + "/api/health") as response:
                        self.assertEqual(json.load(response)["status"], "ok")
                    ids = {row["id"]: row["ready"] for row in server.public_models()}
            self.assertTrue(ids["b1"])
            self.assertTrue(ids["m4"])
            self.assertFalse(ids["c6"])
            self.assertFalse(ids["bert"])
        finally:
            httpd.shutdown()
            httpd.server_close()
            thread.join()

    def test_api_lists_model_presence_without_leaking_machine_paths(self):
        previous = os.environ.pop("EMOTION_CLASSIFIER_MODEL_DIR", None)
        try:
            with TemporaryDirectory() as scratch:
                os.environ["EMOTION_CLASSIFIER_MODEL_DIR"] = scratch
                rows = server.public_models()
                self.assertEqual(len(rows), 11)
                self.assertTrue(all("ready" in row for row in rows))
                payload = json.dumps(rows)
                self.assertNotIn(scratch, payload)
                self.assertFalse(any(row["ready"] for row in rows))
        finally:
            os.environ.pop("EMOTION_CLASSIFIER_MODEL_DIR", None)
            if previous is not None:
                os.environ["EMOTION_CLASSIFIER_MODEL_DIR"] = previous

    def test_http_health_models_predict_errors_and_static_files(self):
        httpd = ThreadingHTTPServer(("127.0.0.1", 0), server.Handler)
        thread = threading.Thread(target=httpd.serve_forever, daemon=True)
        thread.start()
        base = f"http://127.0.0.1:{httpd.server_port}"
        try:
            with urlopen(base + "/api/health") as response:
                health = json.load(response)
                self.assertEqual(health["totalModels"], 11)
                self.assertEqual(health["webApps"], ["classic", "extension"])
            with urlopen(base + "/api/models") as response:
                self.assertEqual(len(json.load(response)["models"]), 11)
            with urlopen(base + "/api/benchmark") as response:
                self.assertEqual(json.load(response)["models"][0]["id"], "b1")
            with urlopen(base + "/") as response:
                page = response.read()
                self.assertIn(b"Emotion Classifier", page)
                self.assertIn(b"Read the feeling", page)
                self.assertIn(b"Connect your API provider", page)
                self.assertIn(b"Model test results", page)
                self.assertIn(b'src="/classic/app.js"', page)
            with urlopen(base + "/classic/") as response:
                self.assertEqual(response.read(), page)
            with urlopen(base + "/extension/") as response:
                page = response.read()
                self.assertIn(b'src="/extension/app.js"', page)
                self.assertIn(b"Inside the 94.60% extension", page)
            with urlopen(base + "/classic/app.js") as response:
                self.assertEqual(response.read(), (server.CLASSIC_ROOT / "app.js").read_bytes())
            with urlopen(base + "/extension/app.js") as response:
                self.assertEqual(response.read(), (server.RUNTIME_ROOT / "app.js").read_bytes())
            for route in ("/viz.js", "/styles.css", "/assets/fonts/inter-latin.woff2"):
                with self.subTest(route=route), urlopen(base + route) as response:
                    self.assertTrue(response.read())
            with urlopen(base + "/api/research") as response:
                self.assertEqual(json.load(response), server.research())
            request = Request(base + "/api/provider/test", data=json.dumps({"provider": "invalid"}).encode(), headers={"content-type": "application/json"})
            with self.assertRaises(HTTPError) as provider_error:
                urlopen(request)
            self.assertEqual(provider_error.exception.code, 400)
            provider_result = {"status": "ok", "provider": "deepseek", "model": "deepseek-v4-flash", "answer": "connected"}
            with patch("local_runtime.server.call_provider", return_value=provider_result):
                request = Request(base + "/api/provider/test", data=json.dumps({"provider": "deepseek", "apiKey": "session-key", "model": "deepseek-v4-flash"}).encode(), headers={"content-type": "application/json"})
                with urlopen(request) as response:
                    self.assertEqual(json.load(response), provider_result)
            request = Request(base + "/api/predict", data=json.dumps({"model": "missing", "text": "A sample."}).encode(), headers={"content-type": "application/json"})
            with self.assertRaises(HTTPError) as error:
                urlopen(request)
            self.assertEqual(error.exception.code, 400)
            self.assertIn(b"Unknown model", error.exception.read())
            with TemporaryDirectory() as scratch, patch.dict(os.environ, {"EMOTION_CLASSIFIER_MODEL_DIR": scratch}):
                request = Request(base + "/api/predict", data=json.dumps({"model": "e1", "text": "A sample."}).encode(), headers={"content-type": "application/json"})
                with self.assertRaises(HTTPError) as missing:
                    urlopen(request)
                self.assertEqual(missing.exception.code, 503)
        finally:
            httpd.shutdown()
            httpd.server_close()
            thread.join()


if __name__ == "__main__":
    unittest.main(verbosity=2)

# Emotion Classifier Model Assets

Versioned inference bundles and technical reports for six-class text emotion classification. Releases contain model weights and minimal inference metadata; they do not contain training data, validation/test examples, per-example predictions, or API credentials.

## 2026-12-07 extension report and model

The standalone report documents E1, C1–C6 development, Qwen distillation, prompted-model comparisons, and the final multi-branch extension. Read the [technical report](docs/extension-94.60/README.md), or download its [PDF](docs/extension-94.60/Technical_Report.pdf) or [Word version](docs/extension-94.60/Technical_Report.docx).

The extension release is `v2026.12.07`. It reached **94.60% accuracy and 91.11% macro-F1** on the previously evaluated 2,000-row test split. Treat that as a retrospective descriptive result, not independent confirmation.

| Release asset | Contents | Approx. size |
|---|---|---:|
| `roberta_scale_3seed_bundle.zip` | Three complete 120K-trained RoBERTa-base seed classifiers, tokenizers, and training receipts | 1.41 GiB |
| `c6_e5_extension_deltas.zip` | C6 upper-eight-layer delta, E5 reranker delta, and aggregate reproduction receipts | 402 MiB |

The deltas require the exact base checkpoints from `v2026.11.23`: `roberta_large_c6.zip` and `multilingual_e5_e1.zip`. Their required weight hashes are recorded in [`extension_manifest.json`](docs/extension-94.60/extension_manifest.json). A small command-line inference script is provided in the report folder.

## Downloads

Base model packs: [v2026.11.23](https://github.com/Aik358/emotion-classifier-models/releases/tag/v2026.11.23). Extension weights: [v2026.12.07](https://github.com/Aik358/emotion-classifier-models/releases/tag/v2026.12.07).

| Asset | Contents | Approx. size |
|---|---|---:|
| `classic_models.zip` | TF-IDF and classical baselines | 9.2 MB |
| `roberta_base_c3_c5.zip` | RoBERTa-base checkpoint; two experiment entries share these weights | 480.2 MiB |
| `roberta_large_c6.zip` | RoBERTa-large classifier with auxiliary pairwise heads | 1.33 GiB |
| `multilingual_e5_e1.zip` | Fine-tuned multilingual-E5 classifier | 470.0 MiB |
| `multilingual_e5_teacher.zip` | Frozen multilingual-E5 encoder and classifier metadata | 470.1 MiB |
| `bert_base.zip` | Fine-tuned BERT-base classifier | 418.6 MiB |

All six unique archives total approximately 3.13 GiB. The release also provides `download-manifest.json` with exact byte counts and SHA-256 digests. Verify each archive before extraction. Public assets can be downloaded without an account.

## Model provenance

The bundles are based on upstream model families including multilingual E5, RoBERTa, and BERT. Consult each upstream model card and license before reuse. This repository distributes the listed inference bundles and does not replace or extend upstream licenses.

## Evaluation note

Interpret any associated metrics under the evaluation protocol and limitations documented by the distributing research group. Results from a previously inspected test split are descriptive and should not be presented as estimates from an untouched holdout.

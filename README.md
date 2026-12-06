# Emotion Classifier: Models, App, and Reproducibility

Public model bundles, a bilingual Windows inference app, reproducibility notebooks, and the technical report for six-class text emotion classification.

## Latest result

The multi-branch extension reached **94.60% accuracy and 91.11% macro-F1** on the official 2,000-example test split. Its inference path combines three independently trained RoBERTa-base classifiers, an adapted C6 upper-layer branch, and selective Multilingual E5 pair reranking.

The extension weights are in release `v2026.12.07`. The full technical report documents E1, C1–C6, Qwen distillation, prompted-model comparisons, training details, and the extension architecture. Download the [PDF](docs/extension-94.60/Technical_Report.pdf) or [Word report](docs/extension-94.60/Technical_Report.docx), or read the [Markdown report](docs/extension-94.60/README.md).

The [reproduction receipts](docs/extension-94.60/reproducibility/README.md) include final aggregate metrics, per-class results, the confusion matrix, base/delta hashes, and training receipts for the three RoBERTa branches, C6 transfer, and E5 reranker.

## Windows local app

Download [`EmotionClassifier_Local_App_v2026.12.07.3.zip`](https://github.com/Aik358/emotion-classifier-models/releases/download/v2026.12.07.3/EmotionClassifier_Local_App_v2026.12.07.3.zip) from release `v2026.12.07.3`, extract it, and run `Initialize-Local.bat`. After the Python and model checks, select **Start local app** and choose **Classic Web App** (default) or **Extension Web App**. The app can download the extension with its required C6 and E1 checkpoints or install all available model packs.

Both interfaces share one local inference service and model directory. The Extension interface shows the decision path, the research figures, and a 3D view of the encoder stacks. See the [release notes](docs/local-app-release-v2026.12.07.3.md).

The app ZIP includes the classic models. Transformer model assets remain separate, so teachers can download only the required models. The app displays aggregate model metrics and does not include dataset rows, test labels, or per-example predictions. Setup, disk-space, and troubleshooting details are in [`EmotionClassifier_Local_App/README_LOCAL.md`](EmotionClassifier_Local_App/README_LOCAL.md).

## Reproducibility notebooks

[`reproducibility/notebooks/`](reproducibility/notebooks/) contains cleaned data-cleaning and baseline-training notebooks. Both use a pinned public dataset revision; cell outputs were removed before publication. Download the [notebook bundle](https://github.com/Aik358/emotion-classifier-models/releases/download/v2026.12.07.1/Project_Reproducibility_Notebooks_v2026.12.07.1.zip) or run them from the repository.

## Versioned model assets

Base model packs: release `v2026.11.23`. The extension's `roberta_scale_3seed_bundle.zip` and `c6_e5_extension_deltas.zip` are in release `v2026.12.07`. The C6 and E1 base checkpoint hashes, fusion weights, and reranker gate are recorded in [`extension_manifest.json`](docs/extension-94.60/extension_manifest.json). A standalone [inference script](docs/extension-94.60/predict_extension.py) is also provided.

| Asset | Contents | Approx. download size |
|---|---|---:|
| `classic_models.zip` | TF-IDF and classical baselines | 9.2 MB |
| `roberta_base_c3_c5.zip` | Shared RoBERTa-base checkpoint | 480.2 MiB |
| `roberta_large_c6.zip` | RoBERTa-large classifier with pairwise auxiliary training heads | 1.33 GiB |
| `multilingual_e5_e1.zip` | Fine-tuned Multilingual E5 classifier | 470.0 MiB |
| `roberta_scale_3seed_bundle.zip` | Three RoBERTa-base extension branches and receipts | 1.41 GiB |
| `c6_e5_extension_deltas.zip` | C6 transfer and E5 reranker deltas | 402 MiB |

The repository does not redistribute training, validation, or test datasets. The full report records the test-evaluation protocol and project history.

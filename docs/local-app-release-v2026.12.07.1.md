# Local app and reproducibility release `v2026.12.07.1`

This release adds a Windows setup package and cleaned notebooks to the existing emotion-classification model repository.

## Download assets

| File | Purpose | SHA-256 |
|---|---|---|
| `EmotionClassifier_Local_App_v2026.12.07.1.zip` | Bilingual Windows setup, local UI/API, pinned model manifests, and bundled classic models | `ef1ea87b44cf1275aac3736ce601a0587e548c97b0ad3e5de1af2bc3f3878e12` |
| `Project_Reproducibility_Notebooks_v2026.12.07.1.zip` | Data-cleaning and baseline-training notebooks with cell outputs removed | `bb4d8c4651b9e7503b6b0f46f52c4cfa9b6ba64cb97c67e9232c330833a935cc` |
| `Emotion_Classifier_Extension_Receipts_v2026.12.07.1.zip` | Aggregate final result, release audit, asset manifest, and per-component training receipts | `7177086d197b172655d4d107bd8ad502a9d3176fdd9ea8c94651b89fe4eea7a2` |
| `Technical_Report.pdf` | Full extension report | `37314bf3f5548bc311dc254bed7e3c26d0a4eadd1feb2d93dbfe4426987fc7f2` |
| `Technical_Report.docx` | Editable full extension report | `47b7bdb5cefa0738eb535d49df51f6ea174062c579fdedbdadaf0f157d35860c` |
| `Technical_Report.md` | Report source | `0197becc1b10f8c34707734f8be883a677d45cae1e643f406340e7d26135e17b` |

The app ZIP does not include the large Transformer checkpoints. Run `Initialize-Local.bat`, select the extension or model bundles, and the app downloads the pinned assets from releases `v2026.11.23` and `v2026.12.07`. The classic-model ZIP is included. The package manifest verifies every bundled source file.

## Changes

- Added download, safe extraction, model selection, and inference for the 94.60% extension.
- The extension installer fetches the C6/E1 base checkpoints when missing, verifies the base-weight hashes, checks extension ZIP size/SHA-256, and installs each asset transactionally.
- Fixed repeated configuration updates by using a valid same-directory backup for Windows `File.Replace`.
- Repeated initializer runs reuse a matching local server instead of creating another model process. A stale app server is restarted only after its listener is confirmed to be the app's Python server.
- Python-environment choices are rendered as one terminal row each; long paths are shortened by display width so the selection arrow stays aligned.
- The installer preflights disk space for extracted assets and the largest temporary ZIP, and removes download ZIPs after successful installation.
- Existing per-user model paths are migrated by locating prior configuration files, without embedding project-specific folder names in the source.

## Verification performed

- Windows PowerShell 5.1 parsed all initializer, launcher, and runtime setup scripts.
- First-run configuration creation and repeated configuration replacement completed successfully.
- Two consecutive full initializer runs reused the same localhost service process.
- The packaged app inventory included the extension; an HTTP prediction returned six probabilities summing to 1.0 using CUDA.
- The published extension inference script reproduced 1,892/2,000 correct predictions, 94.60% accuracy, 0.911072 macro-F1, and the archived confusion matrix.
- Long-path menu formatting was checked with mixed English/Chinese labels at simulated widths of 34, 72, and 110 terminal cells; each row stayed within its width and retained the `python.exe` suffix.
- App ZIP CRC and all per-file SHA-256 entries were verified. It contains no Transformer weights, test rows, labels, or prediction tables.

The extension's 94.60% result is on the project's official 2,000-example test evaluation. The full technical report contains the experimental history and evaluation details.

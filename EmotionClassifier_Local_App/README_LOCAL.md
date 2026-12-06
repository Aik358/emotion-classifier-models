# Emotion Classifier: Windows local app

This package runs text-emotion predictions locally. The browser interface connects only to `127.0.0.1`; it does not serve the official test examples or labels. The bundled ZIP contains the classic models. Transformer weights are downloaded separately and verified against pinned SHA-256 manifests.

## Start

The interface is self-contained: fonts, styles, and scripts ship with the app, so the browser view works without internet access.

1. Extract the app ZIP, then double-click `Initialize-Local.bat`.
2. Choose English or Simplified Chinese. The initializer scans installed Python interpreters and marks environments whose dependencies already match. It requires Python 3.11 or later.
3. If needed, it creates an isolated runtime under `%LOCALAPPDATA%\EmotionClassifier\runtimes`. This runtime does not alter the selected system Python. An interrupted pip installation is repaired in that isolated folder.
4. Choose a model directory and install a model. The extension installer downloads the exact C6 and E1 prerequisite checkpoints when needed, verifies their weight hashes, and then fetches the two extension assets from the public release. Temporary ZIPs are deleted after extraction.
5. Select **Start local app** and choose **Classic Web App** (press Enter) or **Extension Web App** (enter `2`). The setup prints the selected local URL and offers to open it in your browser. Classic is the lightweight prediction interface and selects M4 when it is available. Extension shows the research figures, encoder architecture, and the decision path for predictions from the installed extension model.
6. To switch, rerun the launcher and select the other interface, or use `/classic/` and `/extension/` on the printed local port. Both pages use the same service and model directory. If only the bundled models are installed, both pages can use them.

To start the backend directly from PowerShell, run `.\run-local.ps1 -WebApp classic` or `.\run-local.ps1 -WebApp extension`. These commands print the URL for the selected interface.

## Model choices

- **94.60% extension**: three independently trained RoBERTa-base branches, the adapted upper eight layers of C6, and a selective Multilingual E5 pair reranker.
- **C6**: one RoBERTa-large encoder with a six-class inference head. The pairwise heads were auxiliary training objectives.
- **E1-balanced**: fully fine-tuned Multilingual E5-small encoder and six-class head.
- Classical baselines and other report models are available as separate model packs.

Use menu item **Download the 94.60% extension** to install only the extension and its required C6/E1 bases. **Download all base models and the extension** installs every available pack sequentially. The full collection is about 4.9 GiB of download assets. Starting from an empty model directory, keep about 6.6 GiB free to allow the largest ZIP and its extracted files to coexist during installation. The installer calculates the required space before it starts and removes temporary archives after installation.

The extension needs about 3.6 GiB of base and extension model files. Installing only the extension from an empty model directory also needs temporary download space, so keep about 5.3 GiB free. It uses CUDA when at least 8 GiB of free VRAM is available; otherwise it falls back to CPU inference. The first request loads and verifies the models and can take longer. Later requests reuse the loaded weights.

## Evaluation and reproducibility

The extension reached 94.60% accuracy and 91.11% macro-F1 on the official 2,000-row test split. This is the project's reported test evaluation. The app presents aggregate scores and does not expose test examples or labels.

`MODEL_DOWNLOAD_MANIFEST.json` pins the base model ZIPs. `EXTENSION_DOWNLOAD_MANIFEST.json` pins the extension asset hashes, base checkpoint hashes, fusion weights, and pair-routing rule. `LOCAL_APP_MANIFEST.json` lists the exact packaged files with byte counts and SHA-256 values. No test examples, labels, or per-example predictions are bundled.

To reuse an existing local model, choose its absolute model path in the initializer. Paths stay on the computer and are not returned by the API. The optional provider panel uses a key entered by the user for that browser session; local emotion classification does not require an API key.

## Troubleshooting

- If dependency installation fails, rerun the initializer. It checks the app-specific environment and repairs pip there before attempting installation again.
- With the same model directory and runtime mode, the launcher reuses the running service when switching interfaces. If an older process from this installation needs to be replaced, the initializer verifies the listener before it restarts the service.
- If the GPU runs low on memory, inference automatically switches to CPU. Close other model processes and restart the service to use the GPU again.
- If a download is interrupted, rerun initialization. Verified installed model folders are preserved; incomplete temporary downloads are removed and can be retried.

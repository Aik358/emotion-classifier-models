# Emotion Classifier

This source package contains a bilingual Windows app and the pinned manifests needed to download six-class emotion-classification models.

## Start the app

Download and extract the latest `EmotionClassifier_Local_App` ZIP from this repository's Releases, then run `Initialize-Local.bat`. The initializer checks Python and inference libraries, creates an isolated runtime when needed, lets you choose where models are stored, and launches the browser interface on a local port.

The initializer can install the 94.60% extension and its exact C6/E1 base checkpoints, or download all model packs. Every downloaded archive is checked against a pinned byte count and SHA-256. Temporary ZIPs are removed after installation. See `README_LOCAL.md` for model, storage, and troubleshooting details.

## Extension

The extension combines three independently trained RoBERTa-base classifiers, a C6-derived upper-layer transfer branch, and a selective Multilingual E5 pair reranker. It reached **94.60% accuracy and 91.11% macro-F1** on the official 2,000-row test split. The app presents this as the project's test evaluation.

The browser displays aggregate metrics only; this package does not contain data rows, test labels, or per-example predictions. Optional provider responses use a key supplied by the user and do not change local classifier predictions.

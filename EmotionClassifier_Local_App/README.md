# Emotion Classifier

This source package contains a bilingual Windows app and the pinned manifests needed to download six-class emotion-classification models.

## Start the app

Download and extract the latest `EmotionClassifier_Local_App` ZIP from this repository's Releases, then run `Initialize-Local.bat`. The initializer checks Python and inference libraries, creates an isolated runtime when needed, and lets you choose where models are stored. Select **Start local app**, then choose **Classic Web App** (default) or **Extension Web App**.

The initializer can install the 94.60% extension and its exact C6/E1 base checkpoints, or download all model packs. Every downloaded archive is checked against a pinned byte count and SHA-256. Temporary ZIPs are removed after installation. See `README_LOCAL.md` for model, storage, and troubleshooting details.

## Extension

The extension combines three independently trained RoBERTa-base classifiers, a C6-derived upper-layer transfer branch, and a selective Multilingual E5 pair reranker. It reached **94.60% accuracy and 91.11% macro-F1** on the official 2,000-row test split. The app presents this as the project's test evaluation.

The browser displays aggregate metrics only; this package does not contain data rows, test labels, or per-example predictions. Optional provider responses use a key supplied by the user and do not change local classifier predictions.

## Interface

Both interfaces work offline and share the local model service. Classic provides the original prediction form, six-class result, benchmark and optional assistant. Extension adds the following research views.

- **Analyze**: pick an installed checkpoint, enter a sentence, and read the six class probabilities.
- **Decision path**: after a prediction the app shows how the answer was produced. For the 94.60% extension this includes each branch, the fusion weights, and the reranking gate decision.
- **Research**: accuracy progression, per-class scores, saved training losses, the confusion matrix, and the residual-error analysis.
- **Architecture**: a draggable 3D view of the encoder stacks, with trained and frozen layers distinguished.
- English and Simplified Chinese, dark and light themes.

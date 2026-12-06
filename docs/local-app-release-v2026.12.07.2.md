# Local app release `v2026.12.07.2`

This release replaces the browser interface of the Windows local app. Model packs, the inference path, and the download manifests are unchanged.

## Download assets

| File | Purpose | SHA-256 |
|---|---|---|
| `EmotionClassifier_Local_App_v2026.12.07.2.zip` | Bilingual Windows setup, local UI/API, pinned model manifests, bundled classic models | `353e76ee3a041ae81a04a4cc7ed9700a931799f9e9e10913845d841a58777449` |

The app ZIP does not include the large Transformer checkpoints. Model assets stay in releases `v2026.11.23` and `v2026.12.07`; the extension installer downloads them with the same pinned hashes. Release `v2026.12.07.1` remains available with the previous interface.

## Interface

- Research-instrument interface with bundled fonts, dark and light themes, and English / Simplified Chinese.
- Hero: a 3D projection of the six emotion clusters. Drag to rotate; a prediction enlarges the predicted cluster and draws the query vector.
- Decision path: for the 94.60% extension the app shows the three RoBERTa-base branches, the weighted geometric pool, the C6 transfer branch, the fused distribution, and the selective E5 pair gate with the measured margin, threshold, and decision.
- Research figures: accuracy progression, per-class precision / recall / F1, saved training-loss records, confusion matrix, residual-error confusions, and the linguistic error review.
- Architecture: a draggable 3D view of the encoder stacks, with trained and frozen layers distinguished.
- Optional assistant and developer API panels keep their previous behaviour.

## Backend additions

- `POST /api/predict` returns a `trace` object. For the extension it contains per-branch probabilities, fusion weights, the fused distribution, the top-two pair, the reranker margin, the gate threshold, and the decision. Returned probabilities are unchanged.
- `GET /api/research` serves the aggregate research summary used by the figures. It contains no dataset rows, labels, or per-example predictions.
- The server now serves `/styles.css`, `/viz.js`, and the bundled font files. The content security policy no longer allows external font hosts, so the interface works offline.

## Verification

- 9/9 server tests pass.
- The extension trace logic was checked with stubbed models: switch, keep, and not-eligible decisions reproduce the expected labels and probabilities sum to 1.
- The packaged ZIP passed a CRC check, contains no Transformer weights or dataset rows, and its extracted server answered `/api/health`, the static assets, `/api/research`, and a real prediction.
- Browser checks at 1440x900 and 390x844 found no horizontal overflow; English, Chinese, dark, and light themes render the same data.

# Six-class emotion-classification extension

This release contains the inference weights for the 94.60% multi-branch extension described in the technical report at docs/extension-94.60.

## Assets

| Asset | Contents | Size |
|---|---|---:|
| roberta_scale_3seed_bundle.zip | Three 120K-trained RoBERTa-base classifiers, tokenizers, and per-seed receipts | 1.41 GiB |
| c6_e5_extension_deltas.zip | C6 upper-eight-layer transfer delta, E5 reranker delta, and aggregate reproduction receipts | 402 MiB |

The C6 and E5 deltas require the exact C6 seed-2026 and E1-balanced Multilingual E5-small base checkpoints from release v2026.11.23. Their weight SHA-256 values and the new asset checksums are in extension_manifest.json.

## Evaluation note

The frozen pipeline reproduces 94.60% accuracy and 91.11% macro-F1 on 2,000 examples. This test split had been evaluated during project development; report the score as a retrospective descriptive result, not independent confirmation. No dataset examples, labels, or per-example predictions are included in these assets.

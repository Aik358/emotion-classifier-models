# Extension reproduction receipts

These machine-readable receipts accompany the inference assets and the full technical report.

- `final_rebuild_receipt.json` records the final aggregate metrics, per-class metrics, confusion matrix, fusion weights, reranker gate, and the check that the rebuilt output matches the frozen result.
- `RELEASE_AUDIT_20261207.json` records the release asset hashes, base-checkpoint hashes, replay checks, and publication audit.
- `extension_manifest.json` pins the downloadable assets and inference configuration.
- `training_receipts/` records the three RoBERTa-base seed checkpoints, C6 upper-layer transfer, and E5 pair-reranker training configuration and hashes.

The receipts contain aggregate metrics and cryptographic hashes. They contain no training or test examples, labels, or individual predictions. The official test-set count and evaluation history are recorded in the full report and aggregate receipt.

# Reproducibility materials

This folder contains two cleaned Jupyter notebooks supplied as project evidence:

- `notebooks/data_cleaning.ipynb` audits the fixed train, validation, and test splits and performs training-set exploratory analysis.
- `notebooks/baseline_models_training.ipynb` fits the TF-IDF baselines and classical upgrades, reports their evaluation, and contains an optional prompted-model comparison.

Both notebooks load the public `dair-ai/emotion` dataset at revision `cab853a1dbdf4c42c2b3ef2173804746df8825fe`. Notebook outputs and execution counts were removed before publication. The package contains no dataset rows, API credentials, or cached model responses. The optional API section prompts for a key at runtime and skips inference when the key is blank.

The baseline notebook includes model evaluation on the official test split and an optional 300-example API comparison. Re-running it may create local CSV files containing example-level data; do not add those generated files to a public commit.

The later transformer extension, model weights, checksums, and full technical report are documented in the repository root and `docs/extension-94.60/`. Large model files are distributed through versioned GitHub Releases rather than tracked as repository files.

# C6 structural follow-up on DAIR-AI Emotion

We tested two small residual heads on a frozen C6 classifier and trained an independent Microsoft DeBERTa-v3-large branch. Both models estimate a distribution over the same six emotions. The original C6 is a RoBERTa-large classifier with auxiliary pairwise supervision during training. The new pairwise residual head also adjusts the logits at inference, using four bounded pairwise corrections. It has 8,196 trainable parameters.

DeBERTa was fine-tuned for three epochs on 15,961 screened rows from the official training split, with frozen token and position embeddings. Both the equal average and the logistic stack consume score vectors from the two encoders. The stacker was fit to development predictions only. Its development score uses five grouped out-of-fold partitions.

| Model | Development accuracy (n=1,991) | Official test accuracy (n=2,000) | Test macro-F1 | Test errors | Fixed / introduced vs C6 |
|---|---:|---:|---:|---:|---:|
| Original C6 (RoBERTa-large) | 94.32% | 93.55% | 89.25% | 129 | — |
| C6 + six-way residual head | 94.02% | 93.30% | 88.78% | 134 | 10 / 15 |
| C6 + pairwise residual head | 94.27% | 93.30% | 88.74% | 134 | 10 / 15 |
| DeBERTa-v3-large alone | 94.27% | 93.35% | 88.31% | 133 | 36 / 40 |
| C6 + DeBERTa, equal probability average (primary) | 94.37% | 93.40% | 88.83% | 132 | 20 / 23 |
| C6 + DeBERTa, logistic stack | 94.78% | 93.45% | 88.36% | 131 | 31 / 33 |
| Pairwise-residual C6 + DeBERTa, equal probability average | 94.37% | 93.55% | 89.12% | 129 | 22 / 22 |

The equal average of the original branches was the prespecified primary comparison. The pairwise-residual average matched C6 accuracy, fixing 22 errors and introducing 22. As a standalone model, DeBERTa corrected 36 examples missed by C6 and missed 40 examples that C6 classified correctly. Reaching 95% would require 29 net additional correct predictions. A perfect oracle restricted to the two original top-1 labels would score 95.35%, which indicates the available complementarity under perfect routing and uses the test labels.

Candidates were fixed before test scoring. The official split had been assessed earlier, so this is a descriptive follow-up. The published ensemble of Badiganti et al. reported approximately 95%, using a separate emotion-aware RoBERTa branch and a logistic stack. This follow-up adapts their fusion structure to C6. [Badiganti et al. (2025), §3.5 and Table 1](https://www.scitepress.org/Papers/2025/141953/141953.pdf)

The experiment retained aggregate results and configuration records. The temporary backbone download was cleaned up. Zero new model checkpoints or feature caches were retained.

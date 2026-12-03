# C6 accuracy follow-up

This note reports aggregate experiments on DAIR-AI Emotion. C6 is a supervised RoBERTa-large six-class classifier. The published C6 package is the reference deployment.

## Development comparison

The historical cohort contains 1,992 validation examples after overlap screening. C6 stays frozen for retrieval. A separate adaptation experiment uses rank-8 query/value adapters in the last four layers.

| Experiment | Accuracy | Macro-F1 |
| --- | ---: | ---: |
| C6 | 94.33% | 92.14% |
| C6 representations, 16-neighbor original training memory | 94.73% | 92.75% |
| Original training memory, 4/16/64 multiscale votes | 94.28% | 92.03% |
| C6 blended with original and supplemental retrieval | 94.53% | 92.35% |
| Grouped, five-fold out-of-fold stacking | 94.18% | 92.10% |
| Grouped, five-fold out-of-fold disagreement router | 94.28% | 92.01% |
| LoRA on original training examples | 94.23% | 91.89% |
| LoRA on 48K screened same-source examples, followed by original training examples | 94.18% | 91.72% |

## Frozen official test follow-up

The 16-neighbor rule was fixed before scoring the follow-up test. It uses frozen C6 first-token representations, training-mean centered cosine similarity, temperature 0.05, and a memory of 15,923 deduplicated training rows. All 2,000 official test examples were scored. This split has previously been inspected, so the follow-up is descriptive.

| Model | Accuracy | Macro-F1 | Errors / 2,000 |
| --- | ---: | ---: | ---: |
| Reference C6 | 93.55% | 89.25% | 129 |
| Frozen C6 representation kNN | 92.80% | 88.41% | 144 |

Relative to C6, retrieval corrected 30 errors and introduced 45. Its development advantage did not carry over to the official test. The follow-up retained zero extra checkpoints or embedding files.

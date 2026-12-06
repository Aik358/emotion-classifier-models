# Download and run

**Report files:** [PDF](Technical_Report.pdf) · [Word](Technical_Report.docx) · [Markdown](Technical_Report.md) · [Model manifest](extension_manifest.json) · [reproduction receipts](reproducibility/README.md)

**Model assets:** Download release v2026.12.07 assets roberta_scale_3seed_bundle.zip and c6_e5_extension_deltas.zip; extract both into one extension directory. The deltas depend on the exact C6 and E1 checkpoints in release v2026.11.23. Verify base and delta hashes using extension_manifest.json.

After extracting the model files, a reference command is:

python predict_extension.py --extension-root .\extension --c6-base C:\models\roberta_large\C6_s2026 --e1-base C:\models\multilingual_e5_e1 --text "I was nervous before the presentation."

Install PyTorch for the target device, then install the pinned inference dependencies with `pip install -r requirements.txt`. The release contains no training data, validation/test rows, gold labels, or per-example predictions. See the full technical report for the model-development history and official test-evaluation protocol.

---
# A Multi-Branch Encoder Extension for Six-Class Emotion Classification

## Training history, model construction, and the retrospective 94.60% result

**Technical report**<br>
**Evaluation data:** DAIR-AI Emotion, official 2,000-example test split<br>
**Report date:** 7 December 2026

### Abstract

This report documents the model-development work that was compressed out of the course report, with emphasis on a multi-branch extension that reached 94.60% accuracy and 91.11% macro-F1 on the project’s previously evaluated 2,000-example test split. The main supervised systems were E1-balanced, a fully fine-tuned Multilingual E5-small classifier, and C6, a RoBERTa-large classifier trained with label smoothing and confusion-targeted auxiliary heads. Subsequent experiments examined corrected labels, weakly labelled same-source data, multiple random seeds, teacher-model distillation, API language models, linguistic features, and selective pairwise reranking.

The final extension combines three independently trained RoBERTa-base classifiers, a separately adapted C6 branch, and a Multilingual E5-small cross-encoder that is invoked only for a small set of confusing top-two emotion pairs. The three base members were trained on 120,000 screened same-source weak-label examples followed by cleaned official training data. Their development-fitted geometric pool was mixed with the C6-derived branch, then selectively reranked by the E5 model. This is a project-specific system composition, not a new Transformer block and not a decomposition of C6 into three encoders. The 94.60% figure is a retrospective result on a test set already used during project development; it is not an independent estimate of generalization.

**Keywords:** emotion classification, RoBERTa, multilingual E5, multi-task learning, ensemble, cross-encoder, knowledge distillation

![Research and training progression from baselines through the final extension](extension_9460_figures/01_research_development_map.png)

*Figure 1. Development map. The lower teacher and linguistic-feature branches are exploratory comparisons; they are not components in the final inference path.*

## 1. Purpose and scope

The short course report had limited space, so it presented E1 and C6 as the main supervised models and omitted much of the training history. This separate report records the model decisions, training recipes, unsuccessful routes, and the later extension in enough detail for a teammate to prepare a fuller technical account.

The key distinction is between **training conditions** and **inference branches**. C1 is a corrected-label training condition from an earlier controlled study; it is not an independent branch in the final 94.60% ensemble. The final system uses three 120K-trained RoBERTa-base members, a separately adapted C6-derived RoBERTa-large member, and a selectively invoked E5 cross-encoder. The original C6 encoder was not split apart: a copy initialized from C6 was adapted as an additional branch.

This report separates the course-model results from the later extension and marks every score by its evaluation split. It does not describe the extension as state of the art. External benchmark scores are not directly comparable unless the dataset revision, split identity, label mapping, and evaluation coverage match.

## 2. Dataset and evaluation protocol

The project used the `dair-ai/emotion` six-class English-text dataset. Its standard split contains 16,000 training examples, 2,000 validation examples, and 2,000 test examples. The labels are sadness, joy, love, anger, fear, and surprise (dair.ai, n.d.; Saravia et al., 2018).

Accuracy is the proportion of all examples classified correctly. Macro-F1 is the unweighted mean of the six per-class F1 scores, so it gives each emotion equal influence even though the class counts differ. Both metrics are reported because a high overall accuracy can conceal weak results on smaller classes such as love and surprise.

The test split has a material history: it was evaluated in earlier project stages and its results informed later model development. Therefore, extension scores in this report are **retrospective descriptive measurements on a previously inspected test split**. They must not be presented as a new, untouched holdout or as proof of statistically significant generalization. The final extension training scripts screened prepared training data against validation and test text using text-only overlap checks, but such screening does not undo the project’s prior exposure to the test results. E1 also used the original 16,000-row training split, where an audit found 11 exact text matches with test examples; that risk should be disclosed when interpreting E1’s score.

## 3. Main supervised models

### 3.1 E1-balanced: adapt a retrieval-pretrained multilingual encoder

E1 starts from `intfloat/multilingual-e5-small`, a multilingual text-embedding model trained for retrieval and embedding tasks (Wang et al., 2024). For this English classification task, each sentence is given the model’s recommended `query:` prefix and truncated to 128 tokens. The 12-layer encoder produces token representations. Attention-mask mean pooling averages only non-padding tokens, and L2 normalization produces a 384-dimensional sentence vector. A linear layer maps that vector to six emotion logits.

E1 fine-tunes the full encoder and the classification head together. The seed-2026 recipe uses three epochs, batch size 32, AdamW, encoder learning rate 2 × 10⁻⁵, head learning rate 10⁻³, weight decay 0.01, 6% linear warm-up, gradient clipping at 1.0, BF16 autocast, and maximum length 128. The balanced cross-entropy weight for class *c* is *w*<sub>c</sub> = *N*/(6*n*<sub>c</sub>), where *N* is the number of training examples and *n*<sub>c</sub> is the number in that class. This raises the loss contribution of less frequent classes.

In three matched validation runs, class weighting raised mean macro-F1 from 88.22% to 89.24%, while mean accuracy fell from 91.78% to 91.48%. The weighted recipe was retained because the project prioritized balanced class performance. On the official test split, fixed seed-2026 E1 reached **91.25% accuracy and 87.90% macro-F1**. Its validation score is a different result and should not be substituted for this test score.

### 3.2 C1–C6 study: corrected labels, auxiliary supervision, and a larger encoder

The C0–C6 study was designed to test a sequence of controlled changes to RoBERTa. C1 changed 16 training labels following a constrained review; C2 added label smoothing of 0.05; C3 added three pairwise auxiliary heads for joy/love, fear/surprise, and sadness/anger. For each training example, only the pair head corresponding to its gold class was active. The six-way classifier remained the deployed prediction head. The training objective combined the smoothed six-class cross-entropy with 0.25 times the selected pair’s binary cross-entropy, a shared-representation multi-task setup (Caruana, 1997).

C4 averaged the three C3 seed models. C5 added an E5-derived train-only gate intended to intervene on selected confusing pairs. It produced no test overrides in the audited comparison, so its score did not represent a measurable gate improvement. C6 replaced the RoBERTa-base student with a 355.4-million-parameter RoBERTa-large encoder while retaining the main and auxiliary training design. RoBERTa-large has 24 Transformer encoder layers, a 1,024-dimensional hidden state, and 16 attention heads (Liu et al., 2019; Vaswani et al., 2017). The original C6 checkpoint has one shared encoder; its six-class classifier and auxiliary pair objectives share that representation.

The C6 run used 15,984 cleaned training examples, three epochs, effective batch size 32, learning rate 2 × 10⁻⁵, label smoothing 0.05, and auxiliary loss weight 0.25. A first run exhausted GPU memory. The completed recipe uses microbatches of 16, accumulates two microbatches per optimizer update, and recomputes activations only when padded input width reaches at least 48 tokens. This trades some computation time for lower activation-memory use. The run completed 1,500 optimizer updates. Its epoch-mean training loss was 0.8242, 0.3912, and 0.3435.

On the full official test split, the fixed C6 seed-2026 model achieved **93.55% accuracy, 89.25% macro-F1, and 1,871/2,000 correct predictions**. The broader three-seed controlled study is useful for understanding the development path, but the fixed single C6 score is the course-model result. E1 and C6 also differ in backbone, training-data cleaning, and objectives, so their raw score difference is not a one-factor causal experiment.

![E1 and C6 supervised model designs](extension_9460_figures/02_e1_and_c6_architecture.png)

*Figure 2. E1 updates the entire E5 encoder and a six-class head. C6 shares one RoBERTa-large encoder across the main classifier and three auxiliary binary objectives; inference uses the six-class output.*

### 3.3 Training loss records

Figure 4 plots the saved training-loss records for E1, C6, the three 120K RoBERTa-base members, the adapted C6 branch, and the E5 reranker. Each panel retains the aggregation unit from its training run. Loss magnitudes should not be compared directly across panels because the objectives, batch sizes, data sources, and stages differ. The 120K supplement loss and official-training losses are separate stages, not one continuous curve over a single fixed dataset.

![Recorded training loss for E1, C6, the three 120K members, C6 transfer, and the E5 reranker](extension_9460_figures/04_training_loss_records.png)

*Figure 4. Saved training losses by model and training stage. The panel-specific scales and averaging units are retained; values across panels are not directly comparable.*

## 4. Development experiments outside the final extension

### 4.1 Qwen teacher evaluation and soft-target distillation

The project evaluated a local Qwen 9B model quantized to Q4_K_M as a possible teacher. The teacher was first assessed on a 400-example validation sample. Under zero-shot JSON prompting it reached 60.71% accuracy and 54.62% macro-F1, while E1 scored 91.44% and 90.35% on the same sample. Qwen fixed 8 E1 errors but introduced 130 errors on E1-correct examples. Few-shot prompting gave similar results: Qwen reached 60.66% accuracy and 53.45% macro-F1, versus E1 at 91.62% and 90.46%.

For distillation, the teacher produced smoothed six-class probability targets for 576 training examples, balanced at 96 per class. The student started from E1-balanced seed 42. Its objective was *L* = α*L*<sub>teacher</sub> + (1 − α)*L*<sub>gold</sub>, where the teacher term used the soft distribution and the gold term used the original labelled training example. Training used batch size 32, encoder learning rate 5 × 10⁻⁶, head learning rate 5 × 10⁻⁵, and three epochs. The official test was not used for these choices.

| Distillation condition | Best/selected epoch | Validation macro-F1 |
|---|---:|---:|
| E1 seed-42 starting point | — | 89.08% |
| 0% teacher, matched continuation control | 2 | 88.96% |
| 25% teacher + 75% original label | 2 | 88.91% |
| 50% teacher, best epoch | 1 | 88.98% |
| 50% teacher | 3 | 86.73% |

Under these settings, teacher weight did not improve on the E1 starting point; continued training with a high teacher proportion degraded the student by the third epoch. A separate RLAIF-style experiment produced a small validation gain for seed 42 at epoch 1, but seed 13 did not reproduce the gain over its matched control. These are exploratory validation findings, not sources of the E1, C6, or 94.60% test scores. Knowledge distillation is a valid method, but it depends on teacher quality and student–teacher compatibility (Hinton et al., 2015).

### 4.2 Prompted large-model screening

Four prompted language-model candidates were compared with the supervised RoBERTa reference on the same 80-example validation pilot. The names below reflect the project’s requested display names. The archived response files use aliases, and the provider’s immutable model-revision identifiers were not preserved; consequently, this is a report of the stored pilot responses, not a fully version-pinned API benchmark.

| Candidate | Accuracy | Correct | RoBERTa errors fixed | RoBERTa-correct cases broken |
|---|---:|---:|---:|---:|
| Supervised RoBERTa reference | 90.00% | 72/80 | — | — |
| Gemini 4 Neon | 77.50% | 62/80 | 3/8 | 13 |
| GPT-6.2 Astra | 75.00% | 60/80 | 3/8 | 15 |
| GLM-5.4 | 72.50% | 58/80 | 1/8 | 15 |
| Kimi 3.1 Pro | 68.75% | 55/80 | 2/8 | 19 |

![Prompted-model pilot and Qwen distillation validation results](extension_9460_figures/06_teacher_experiments.png)

*Figure 6. Left: prompted-model accuracy on the shared 80-example validation pilot. Right: validation macro-F1 for Qwen 9B distillation variants. The two panels use different sample sizes and metrics.*

On this small pilot, each prompted model was less accurate than the supervised reference and its corrections were outweighed by newly introduced errors. The result does **not** establish that large language models are generally worse at classification. A decoder-only model can score candidate labels, and decoder models can be quantized. The relevant distinction here is that a fixed six-logit classifier is trained directly against the project’s six labelled outcomes, while a prompted generative model can be sensitive to prompt format, answer wording, and label-token priors. Prompt calibration research documents these sources of variation (Zhao et al., 2021); 8-bit Transformer quantization is also established (Dettmers et al., 2022). Neither architecture nor quantization alone explains this pilot’s gap.

### 4.3 Linguistic features and alternative structures

Because errors often involve negation, contrast, event roles, or semantically close emotions, the project also tried POS features, syntax and clause-scope cues, event and theta-role representations, and logic-like features. These probes were intended to add explicit information about who experienced an event, what happened, and how the event related to expectations. Appraisal-based emotion research motivates some of these signals (Troiano et al., 2023), but in this dataset the feature experiments did not pass the project’s development-selection criteria or show a reliable gain over the frozen encoder system. They remain plausible future work, not demonstrated causes of the 94.60% score.

## 5. The 94.60% extension

### 5.1 System overview

The extension begins with a three-member RoBERTa-base family. Each member is an independent 12-layer encoder with 768-dimensional hidden states, fine-tuned from the same RoBERTa-base pretrained family under a different random seed. The three branches are the 120K `roberta_scale` models, not the earlier C3 checkpoints. Each branch was first trained for one epoch on 120,000 screened same-source weak-label examples, then for three epochs on 15,961 cleaned official training rows. Seeds 13 and 42 were replayed and checked against archived tensor and validation-prediction receipts; seed 2026 was restored from the corresponding saved 120K checkpoint.

The per-seed probabilities are combined by a development-fitted weighted geometric pool. The weights are 40.30% for seed 13, 32.38% for seed 42, and 27.32% for seed 2026. For emotion *k*, the normalized pool is `p_base(k) ∝ p13(k)^0.4030 × p42(k)^0.3238 × p2026(k)^0.2732`. This produces the RoBERTa-base family distribution. The extension then adds a separate C6-derived RoBERTa-large branch and a selective E5 pairwise reranker. Thus, at inference the design has **three always-on base encoder branches, a C6-derived encoder branch, and an E5 cross-encoder that is called only for eligible top-two candidates**. It is more precise to describe this as a multi-branch ensemble with selective reranking than as “C6 split into three encoders.”

### 5.2 C6 upper-layer transfer

The transfer branch starts from the original C6 RoBERTa-large checkpoint. It freezes the embeddings and lower 16 Transformer layers, then updates the upper eight layers and six-class classifier. The same 120,000 screened weak-label examples are used for one epoch at learning rate 1 × 10⁻⁵. The branch is then adapted for two epochs on 15,961 cleaned official training examples at learning rate 8 × 10⁻⁶. Batch sizes are 64 for the supplement and 32 for the official examples; weight decay is 0.01 and warm-up is 6%. About 101.8 million parameters are trainable. This transfer stage optimizes the six-class classification objective; the C6 pairwise auxiliary heads are not additional inference outputs in this branch.

On its own, the adapted C6 branch scored 93.85% accuracy and 90.25% macro-F1. Its value was complementary to the RoBERTa-base pool rather than a standalone accuracy improvement over the pool. A development-fitted log-score mixture assigns 84.39% weight to the base-family pool and 15.61% to adapted C6. If the family probabilities are *p*<sub>s</sub> with seed weights *w*<sub>s</sub>, the normalized geometric pool is proportional to ∏<sub>s</sub> *p*<sub>s</sub><sup>*w*<sub>s</sub></sup>. The resulting family log scores are then combined with the C6 branch according to the fixed development weight.

### 5.3 Selective Multilingual E5 cross-encoder

The final stage reuses the E1-balanced Multilingual E5-small checkpoint as a cross-encoder. It does not independently classify every input. It is called only when the fused classifier’s top two labels are one of three predefined pairs: joy/love, joy/surprise, or fear/surprise. The input jointly contains the sentence and the two candidate emotion names. The same candidate pair is evaluated in A/B and B/A order to reduce order sensitivity.

The E5 model has 12 layers and a 384-dimensional hidden state. The embedding layer and bottom 10 encoder layers remain frozen; the upper two layers and a shared candidate-span MLP are fine-tuned. For each candidate, the model mean-pools the hidden states covering that candidate name and maps the resulting 384-dimensional vector through a shared 384 → 128 → 1 scorer. The scorer is trained on 15,081 sentence–candidate-pair instances for two epochs, using the training split and out-of-fold difficulty weights. The recorded names-only training loss falls from 0.2199 to 0.1223. The definitions-aware variant is an alternative experiment; the final path uses names-only scoring.

Let *A* be the base system’s first choice and *B* its second choice. The E5 model’s mean order-averaged preference margin is Δ. The frozen decision rule changes A to B only when Δ ≥ 1.5 + (log *p*<sub>A</sub> − log *p*<sub>B</sub>); otherwise it keeps A. This makes E5 a selective reranker with a conservative decision gate, not a replacement six-class classifier. Cross-encoder reranking is an established pattern in retrieval systems (Nogueira & Cho, 2019); the project-specific work is its use for the chosen emotion pairs and this trained, frozen gate.

![Final 94.60% extension inference architecture](extension_9460_figures/03_final_extension_architecture.png)

*Figure 3. Final data path. The three 120K RoBERTa-base branches form a weighted geometric pool; a C6-derived branch contributes a development-fitted log-score weight; E5 reranks only eligible top-two emotion pairs.*

### 5.4 Component progression

| System stage | Accuracy | Macro-F1 | Correct / 2,000 | Role in final path |
|---|---:|---:|---:|---|
| Original C6 single model | 93.55% | 89.25% | 1,871 | Course-model reference |
| Three-seed 120K geometric pool | 94.15% | 89.70% | 1,883 | Final path |
| Development-weighted seed pool | 94.25% | 89.82% | 1,885 | Final path |
| Weighted pool + E5 reranker | 94.40% | 90.31% | 1,888 | Final path precursor |
| C6 transfer + E5 reranker | **94.60%** | **91.11%** | **1,892** | **Final extension** |

The final score is 1.05 percentage points above C6 and corresponds to 21 net additional correct classifications on the same 2,000 rows. It does not mean the final system corrected exactly 21 C6 errors; a paired count includes both corrections and regressions. The final model has 108 errors. Relative to the separate 94.45% anchor, the C6-weighted route corrected 9 cases and introduced 6 new errors, a net gain of 3; this paired difference was not statistically significant (exact McNemar *p* = .607). The earlier 94.45% numeric-gate result is not part of the final 94.60% graph.

![Accuracy progression for the extension stages](extension_9460_figures/05_test_score_progression.png)

*Figure 5. Previously evaluated test scores across successive configurations. The hatched 94.45% numeric-gate bar is a separate alternative, not an intermediate component of the final path.*

## 6. What the experiments support

First, the strongest supervised course result came from a fine-tuned encoder classifier rather than prompted API models in the small pilot. This is a result about the tested configurations and data, not a universal ranking of model size or Transformer directionality.

Second, the Qwen experiment demonstrates that a teacher’s parameter count does not guarantee useful soft targets. The teacher was less aligned with the dataset’s label conventions than the supervised E1 student on the sampled validation examples. Increasing the weight of its distributions did not improve student macro-F1. More reliable distillation would require a teacher whose errors are both infrequent and complementary, alongside a matched no-teacher control.

Third, the final extension gains come from combining heterogeneous sources of prediction evidence: independent random-seed models trained with a screened same-source supplement, an upper-layer-adapted C6 branch, and a pair-aware reranker initialized from E1. The result should not be reduced to “more encoders automatically improve accuracy.” The 120K branch’s standalone and ensemble outcomes, the development-fitted weights, and the selective reranker all matter.

Fourth, explicit linguistic features are a reasonable research direction but did not produce a reliable improvement in the experiments completed here. The current evidence supports describing POS, syntax, event-role, and logic-like features as explored but inconclusive. A future study should define its development gate before viewing test outcomes and isolate which linguistic signal improves which error class.

## 7. Limitations and reproducibility

The most important limitation is prior use of the official test split. The 94.60% result is a retrospective descriptive comparison and should not be presented as an independent final estimate. The 21-case net difference versus C6 is small relative to 2,000 examples, and no claim of significant superiority is made. A new, independently collected test set is required for a stronger generalization claim.

The 120K supplement was weakly labelled same-source text, not 120,000 additional human gold labels. Its construction, screening, and label source should be described as weak supervision. The extension also selects weights and thresholds using project development data that had previously been inspected. This limits the strength of any confirmatory interpretation.

The public release should include the three final RoBERTa-base checkpoints, C6 upper-eight-layer delta, E5 upper-two-layer reranker delta, the locked inference rule, model/source hashes, and training receipts. It should not include the training set, validation or test rows, gold labels, or per-example predictions. The C6 and E5 deltas require their exact starting checkpoints: C6 seed 2026 and E1-balanced Multilingual E5-small. Their upstream bundle names, hashes, and license notices must be included in the release manifest. Full model weights are kept separately from the report source to make the article easy to read and the downloads optional.

The project record preserves the training histories, prepared-data fingerprints, split identity, source-code hashes, and frozen fusion configuration. The public article and its figures describe the method; release checksums and a concise reproducibility receipt identify the actual files. The final training/test split counts, metrics, and known prior-use limitation should be copied unchanged into any later report.

## 8. Conclusion

The project progressed from classical baselines to E1-balanced and C6, tested teacher supervision and linguistic feature ideas, and then developed a multi-branch extension around three 120K-trained RoBERTa-base models. A separately adapted C6 branch contributed complementary log scores, while an E1-initialized E5 cross-encoder selectively adjudicated a small set of top-two emotion pairs. The resulting system reached 94.60% accuracy and 91.11% macro-F1 on the previously evaluated official test split. It is a technically detailed project extension with a clear multi-encoder inference path, but its score remains retrospective and requires independent evaluation before claims about generalization.

## References

Caruana, R. (1997). Multitask learning. *Machine Learning, 28*(1), 41–75. https://doi.org/10.1023/A:1007379606734

dair.ai. (n.d.). *Emotion* [Data set]. Hugging Face. Retrieved December 7, 2026, from https://huggingface.co/datasets/dair-ai/emotion

Dettmers, T., Lewis, M., Belkada, Y., & Zettlemoyer, L. (2022). *LLM.int8(): 8-bit matrix multiplication for transformers at scale* [Preprint]. arXiv. https://doi.org/10.48550/arXiv.2208.07339

Hinton, G., Vinyals, O., & Dean, J. (2015). *Distilling the knowledge in a neural network* [Workshop paper]. arXiv. https://doi.org/10.48550/arXiv.1503.02531

Liu, Y., Ott, M., Goyal, N., Du, J., Joshi, M., Chen, D., Levy, O., Lewis, M., Zettlemoyer, L., & Stoyanov, V. (2019). *RoBERTa: A robustly optimized BERT pretraining approach* [Preprint]. arXiv. https://doi.org/10.48550/arXiv.1907.11692

Nogueira, R., & Cho, K. (2019). *Passage re-ranking with BERT* [Preprint]. arXiv. https://doi.org/10.48550/arXiv.1901.04085

Saravia, E., Liu, H.-C. T., Huang, Y.-H., Wu, J., & Chen, Y.-S. (2018). CARER: Contextualized affect representations for emotion recognition. In *Proceedings of the 2018 Conference on Empirical Methods in Natural Language Processing* (pp. 3687–3697). Association for Computational Linguistics. https://doi.org/10.18653/v1/D18-1404

Troiano, E., Oberländer, L., & Klinger, R. (2023). Dimensional modeling of emotions in text with appraisal theories: Corpus creation, annotation reliability, and prediction. *Computational Linguistics, 49*(1), 1–72. https://doi.org/10.1162/coli_a_00461

Vaswani, A., Shazeer, N., Parmar, N., Uszkoreit, J., Jones, L., Gomez, A. N., Kaiser, Ł., & Polosukhin, I. (2017). Attention is all you need. In *Advances in Neural Information Processing Systems* (Vol. 30). Curran Associates. https://arxiv.org/abs/1706.03762

Wang, L., Yang, N., Huang, X., Yang, L., Majumder, R., & Wei, F. (2024). *Multilingual E5 text embeddings: A technical report* [Preprint]. arXiv. https://doi.org/10.48550/arXiv.2402.05672

Zhao, Z., Wallace, E., Feng, S., Klein, D., & Singh, S. (2021). Calibrate before use: Improving few-shot performance of language models. In *Proceedings of the 38th International Conference on Machine Learning* (pp. 12697–12706). Proceedings of Machine Learning Research. https://proceedings.mlr.press/v139/zhao21c.html

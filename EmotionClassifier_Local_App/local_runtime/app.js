/* ==========================================================================
   Emotion Classifier - application logic
   Local inference UI: model selection, prediction, decision path, research views.
   ========================================================================== */
const $ = (id) => document.getElementById(id);
const VIZ = window.ECViz;
const LABELS = VIZ.LABELS;
const COLORS = VIZ.COLORS;

const state = {
  lang: "en",
  theme: "dark",
  models: [],
  benchmark: null,
  research: null,
  health: null,
  lastPrediction: null,
  busy: false,
  provider: null,
  field: null,
};

const providerCatalog = {
  deepseek: { name: "DeepSeek", url: "https://api.deepseek.com/chat/completions", models: ["deepseek-v4-flash", "deepseek-v4-pro"] },
  openai: { name: "OpenAI", url: "https://api.openai.com/v1/chat/completions", models: ["gpt-4o-mini", "gpt-4o", "__custom__"] },
};

const labels = {
  sadness: { en: "sadness", zh: "悲伤", description: { en: "low mood or loss", zh: "低落或失落" } },
  joy: { en: "joy", zh: "喜悦", description: { en: "positive energy or pleasure", zh: "积极情绪或愉悦" } },
  love: { en: "love", zh: "关爱", description: { en: "affection or connection", zh: "亲近、关怀或连结" } },
  anger: { en: "anger", zh: "愤怒", description: { en: "frustration or irritation", zh: "挫折或恼怒" } },
  fear: { en: "fear", zh: "恐惧", description: { en: "worry or uncertainty", zh: "担忧或不确定" } },
  surprise: { en: "surprise", zh: "惊讶", description: { en: "unexpected reaction", zh: "意外或惊奇" } },
};

const samples = [
  { emotion: "joy", en: ["Positive moment", "Everything worked out", "I am so happy that everything worked out today."], zh: ["开心时刻", "一切都顺利解决了", "I am so happy that everything worked out today."] },
  { emotion: "fear", en: ["Uncertain feeling", "Something will go wrong", "I keep worrying that something will go wrong."], zh: ["不安情绪", "担心事情会出错", "I keep worrying that something will go wrong."] },
  { emotion: "anger", en: ["Frustrated reaction", "Makes me angry", "I am tired of being ignored and it makes me angry."], zh: ["受挫反应", "这让我很生气", "I am tired of being ignored and it makes me angry."] },
  { emotion: "love", en: ["Warm connection", "Accepted for who I am", "I feel truly accepted and cared for by the people closest to me."], zh: ["温暖连结", "被真实地接纳", "I feel truly accepted and cared for by the people closest to me."] },
  { emotion: "surprise", en: ["Unexpected turn", "Never saw it coming", "I never expected the news to be this good, it caught me completely off guard."], zh: ["意外转折", "完全没料到", "I never expected the news to be this good, it caught me completely off guard."] },
  { emotion: "sadness", en: ["Quiet loss", "Feeling empty", "I feel empty and lost since the people I trusted moved away."], zh: ["安静的失落", "感到空落", "I feel empty and lost since the people I trusted moved away."] },
];

const modelZh = {
  b1: { name: "B1：Unigram TF-IDF + 逻辑回归", family: "TF-IDF / 逻辑回归", group: "Baseline 基线", method: "Unigram TF-IDF；未使用类别权重；C=1。" },
  b2: { name: "B2：Unigram TF-IDF + 朴素贝叶斯", family: "TF-IDF / MultinomialNB", group: "Baseline 基线", method: "Unigram TF-IDF；Multinomial Naive Bayes；alpha=1。" },
  m3: { name: "M3：Unigram + Bigram 逻辑回归", family: "TF-IDF / 逻辑回归", group: "N-gram 改进", method: "Unigram 与 Bigram TF-IDF；未使用类别权重。" },
  m4_c1: { name: "M4 对照：类别平衡逻辑回归 · C=1", family: "类别平衡 TF-IDF / 逻辑回归 · C=1", group: "类别权重改进", method: "Unigram TF-IDF；balanced 类别权重；C=1。" },
  m4: { name: "M4 验证集选择：类别平衡逻辑回归 · C=4", family: "类别平衡 TF-IDF / 逻辑回归 · C=4", group: "类别权重改进", method: "Unigram TF-IDF；balanced 类别权重；验证集选择 C=4。" },
  e1: { name: "E1：Multilingual-E5-small · 全参数微调", family: "multilingual-E5-small · 全参数微调", group: "Multilingual 模型", method: "Balanced cross-entropy；seed=2026；训练 3 轮；最大 128 tokens。" },
  c5: { name: "C5：RoBERTa-base + E5 教师门控实验", family: "RoBERTa-base · C5 与 C3 相同", group: "E5 教师门控实验", method: "预设的 train-only 门控未通过可靠性门槛，因此未启用；预测与 C3 完全相同。" },
  c6: { name: "C6：RoBERTa-large + 成对辅助分类头", family: "RoBERTa-large · 成对辅助目标", group: "大模型 + 成对辅助目标", method: "355.37M 参数；label smoothing=0.05；3 个成对分类头；辅助 loss 权重=0.25。" },
  extension_9460: { name: "94.60% 扩展：多分支集成 + 选择性重排", family: "3×RoBERTa-base · C6 上层迁移 · E5 成对重排", group: "研究性扩展", method: "三个独立训练的 RoBERTa-base 分支进行开发集加权几何融合，再结合 C6 上层迁移与 Multilingual E5 选择性成对重排；在官方 2,000 条 test 上获得 94.60% 准确率。" },
  teacher_e5: { name: "E5 教师诊断：冻结向量 + 逻辑回归", family: "multilingual-E5-small · 冻结教师", group: "E5 教师诊断", method: "冻结的 E5-small 向量与 train-only 逻辑回归；单独教师诊断，并非 E1。" },
  bert: { name: "BERT-base：全参数微调 · 类别平衡", family: "BERT-base-uncased · 全参数微调", group: "BERT 改进 · 仅验证集", method: "bert-base-uncased；seed=2026；训练 3 轮；balanced loss。该结果来自 validation，不是 test。" },
};

const packZh = {
  classic: { name: "传统分类模型", description: "B1、B2、M3、M4 C=1、M4 C=4 五个已拟合的 scikit-learn pipeline。" },
  multilingual_e5_e1: { name: "E1 微调版 Multilingual-E5", description: "已微调的 E5-small 编码器与六分类头。" },
  roberta_base: { name: "RoBERTa-base / C5 别名", description: "C3 与 C5 共用同一权重；C5 门控未启用，不重复打包。" },
  roberta_large: { name: "C6 RoBERTa-large", description: "355.37M 参数的 RoBERTa-large 分类模型。" },
  extension_9460: { name: "94.60% 多分支扩展", description: "3 个 RoBERTa-base 分类器、C6 上层迁移增量、Multilingual E5 成对重排器及必需的 C6/E1 基座。" },
  multilingual_e5_teacher: { name: "冻结版 E5 教师", description: "冻结的 E5-small 编码器及仅用 train 拟合的逻辑回归头。" },
  bert: { name: "BERT-base", description: "微调后的 BERT-base；仅报告验证集结果。" },
};

const copy = {
  en: {
    brand: "Emotion Classifier", brandSub: "SIX-CLASS / LOCAL", local: "Local model engine", serviceDown: "Service offline",
    eyebrow: "TEXT EMOTION ANALYSIS", title: "Read the feeling <em>inside the words.</em>",
    subtitle: "Paste a short English sentence and the model will estimate its dominant emotion across six categories.",
    ctaAnalyze: "Analyze a sentence", ctaResearch: "Explore the research",
    metricAccuracy: "extension test accuracy", metricMacro: "extension Macro-F1", metricErrors: "errors / 2,000 test rows", classes: "emotion classes",
    fieldTitle: "Emotion embedding space", fieldCopy: "A 3D projection of the six emotion clusters. Drag to rotate; run a prediction to see where the sentence lands.", fieldTag: "6 CLASSES",
    navAnalyze: "Analyze", navPipeline: "Pipeline", navResearch: "Research", navArchitecture: "Architecture", navResults: "Results",
    workspaceKicker: "01 / INFERENCE", workspaceTitle: "Analyze a sentence",
    workspaceCopy: "Everything runs on this computer. Pick an installed checkpoint, type a sentence, and inspect the full decision path.",
    inputKicker: "01 / INPUT", inputTitle: "What does the sentence express?", classifier: "Local classifier",
    source: "Selected local checkpoint", modelMissing: "Model pack not installed", inputLabel: "English sentence",
    inputHint: "I felt nervous before the presentation, but I was proud when it was over.",
    shortcut: "Ctrl / Cmd + Enter to analyze", clear: "Clear", run: "Analyze emotion",
    checking: "Checking the local model service...", ready: "Local inference ready", loading: "Running local model...",
    required: "Enter a sentence first.", serviceError: "Local inference is unavailable. Check that the local server is running.",
    sentenceLimit: "Sentence must be 5,000 characters or fewer.", predictionError: "Prediction failed.",
    resultKicker: "02 / RESULT", prediction: "Dominant emotion",
    empty: "Your selected model's prediction and six class probabilities will appear here.",
    confidence: "confidence", elapsed: "Inference time", characters: "characters",
    trySample: "Try sample", samplesTitle: "Start with one of these",
    pipelineKicker: "02 / DECISION PATH", pipelineTitle: "How the model decided",
    pipelineCopy: "Every branch of the multi-branch extension, the fusion weights, and the selective reranking gate for the sentence you just analyzed.",
    viewFlow: "Flow", viewTable: "Table",
    researchKicker: "03 / RESEARCH", researchTitle: "Inside the 94.60% extension",
    researchCopy: "Aggregate results on the official 2,000-example test split, the training records behind each component, and what the remaining errors look like.",
    vizProgressionTitle: "Accuracy progression", vizProgressionCopy: "Official test accuracy as each component was added.",
    vizClassTitle: "Per-class performance", vizClassCopy: "Precision, recall and F1 for each emotion.",
    vizLossTitle: "Training loss records", vizLossCopy: "Saved training losses. Panels keep their own scale; values are not comparable across models.",
    vizHeatTitle: "Confusion matrix", vizHeatCopy: "Rows are true labels, columns are predictions, on the 2,000-row test split.",
    vizErrorsTitle: "Where the 108 errors go", vizErrorsCopy: "Most frequent true to predicted confusions among the residual errors.",
    vizCatsTitle: "Why they are hard", vizCatsCopy: "Post-hoc linguistic review of the residual errors, grouped by the dominant difficulty.",
    metricAccuracyTab: "Accuracy", metricMacroTab: "Macro-F1", tabF1: "F1", tabPrecision: "Precision", tabRecall: "Recall",
    tabCounts: "Counts", tabRow: "Row %", tabLinguistic: "Linguistic", tabEvidence: "Evidence",
    architectureKicker: "04 / ARCHITECTURE", architectureTitle: "The extension, layer by layer",
    architectureCopy: "Three independently fine-tuned RoBERTa-base branches, a C6-derived branch that reuses the upper eight layers, and a selective Multilingual E5 cross-encoder.",
    resultsKicker: "05 / EXPERIMENTS", testTitle: "Model test results",
    testScope: "Official 2,000-example test split; aggregate results for project evaluation.",
    group: "Group", modelHeading: "Model / method", accuracyHeading: "Accuracy", split: "Split", errors: "Errors",
    packages: "Local model packs", packageIntro: "The selector only enables packs installed on this computer.",
    caption: "Results on the fixed official test split. The app displays aggregate scores only; it does not serve test examples or labels.",
    installed: "Installed", missing: "Not installed",
    bert: "BERT reports validation only; no official-test result is included. E1 has 11 exact text matches between training and test.",
    best: "Highest observed accuracy among the course models; its paired difference from C5 did not establish statistical significance.",
    gate: "E5 teacher gate was disabled by its predeclared reliability rule. C5 predictions equal C3.",
    extensionCaveat: "Official test result on 2,000 examples.",
    assistantSectionKicker: "06 / OPTIONAL ASSISTANT", assistantSectionTitle: "Ask a follow-up question",
    assistantSectionCopy: "Local classification never needs an API key. Connect a provider only if you want a second opinion or an explanation.",
    providerKicker: "OPTIONAL PROVIDER", connectTitle: "Connect your {provider} API",
    providerCopy: "Use your own provider key for an additional assistant response. The key stays in this browser session and is sent only when you test or ask the provider.",
    provider: "Provider", providerModel: "Model", customModel: "Enter a model ID...", customModelLabel: "Custom OpenAI model ID",
    customModelPlaceholder: "Enter the model ID shown in your OpenAI account", customModelRequired: "Enter the OpenAI model ID you want to use.",
    apiKey: "API key", apiKeyPlaceholder: "API key", bind: "Bind and test", notConnected: "Not connected",
    connected: "Connected for this session.", assistantReady: "Provider ready for this session.", enterKey: "Enter an API key first.",
    testing: "Testing key...", providerError: "Provider connection failed.", changeProvider: "Provider changed. Bind and test again.",
    assistantKicker: "ASSISTANT", assistantTitle: "Ask a follow-up question", assistantNotConnected: "NOT CONNECTED",
    assistantPlaceholder: "Ask the provider to explain the prediction or explore another sentence.",
    bindFirst: "Bind a provider to enable this panel.", ask: "Ask {provider}", asking: "Waiting for {provider}...",
    assistantRequired: "Enter a follow-up question first.", responseFrom: "Response received from {provider}.",
    apiKicker: "DEVELOPER API", apiTitle: "Verify the local backend", apiHealth: "GET /api/health",
    predictionEndpoint: "Prediction endpoint",
    footerLeft: "Trained on the dair-ai/emotion dataset", footerRight: "Local model inference / 6 labels",
    splitTest: "test", splitValidation: "validation", tryLabel: "Try sample",
    modelCount: "{ready} of {total} models installed",
  },
  zh: {
    brand: "情绪分类器", brandSub: "六分类 / 本地推理", local: "本地模型服务", serviceDown: "服务未启动",
    eyebrow: "文本情绪分析", title: "读懂文字<br><em>背后的情绪。</em>",
    subtitle: "输入一条英文短句，本地模型会从六类情绪中估计主要情绪。",
    ctaAnalyze: "分析一句话", ctaResearch: "查看研究内容",
    metricAccuracy: "扩展模型 test 准确率", metricMacro: "扩展模型 Macro-F1", metricErrors: "错例 / 2,000 条 test", classes: "种情绪类别",
    fieldTitle: "情绪向量空间", fieldCopy: "六类情绪簇的三维投影。可拖拽旋转；运行预测后可以看到这句话落在哪一簇。", fieldTag: "6 类",
    navAnalyze: "分析", navPipeline: "决策路径", navResearch: "研究", navArchitecture: "架构", navResults: "结果",
    workspaceKicker: "01 / 推理", workspaceTitle: "分析一句话",
    workspaceCopy: "全部计算都在本机完成。选择已安装的检查点，输入一句话，然后查看完整的决策路径。",
    inputKicker: "01 / 输入", inputTitle: "这句话表达了什么情绪？", classifier: "本地分类模型",
    source: "已选择本地模型", modelMissing: "模型包尚未安装", inputLabel: "英文句子",
    inputHint: "演讲前我有些紧张，但结束后我为自己感到骄傲。",
    shortcut: "Ctrl / Cmd + Enter 开始分析", clear: "清除", run: "分析情绪",
    checking: "正在检查本地模型服务...", ready: "本地推理已就绪", loading: "正在运行本地模型...",
    required: "请先输入一句话。", serviceError: "本地推理暂不可用，请检查服务是否已启动。",
    sentenceLimit: "文本长度不能超过 5,000 个字符。", predictionError: "分类失败。",
    resultKicker: "02 / 结果", prediction: "主要情绪",
    empty: "分类结果和六类情绪概率会显示在这里。",
    confidence: "置信率", elapsed: "推理耗时", characters: "个字符",
    trySample: "试试样例", samplesTitle: "从以下句子开始",
    pipelineKicker: "02 / 决策路径", pipelineTitle: "模型如何做出判断",
    pipelineCopy: "展示多分支扩展的每个分支、融合权重，以及刚才这句话触发的选择性重排门控。",
    viewFlow: "流程", viewTable: "表格",
    researchKicker: "03 / 研究", researchTitle: "94.60% 扩展模型内部",
    researchCopy: "官方 2,000 条 test 上的汇总结果、各组件的训练记录，以及剩余错例的分布。",
    vizProgressionTitle: "准确率演进", vizProgressionCopy: "每加入一个组件后的官方 test 准确率。",
    vizClassTitle: "各类别表现", vizClassCopy: "每种情绪的精确率、召回率与 F1。",
    vizLossTitle: "训练 loss 记录", vizLossCopy: "保存下来的训练 loss。各面板保留自身量纲，不同模型之间不可直接比较。",
    vizHeatTitle: "混淆矩阵", vizHeatCopy: "行是真实标签，列是预测结果，基于 2,000 条 test。",
    vizErrorsTitle: "108 个错例去了哪里", vizErrorsCopy: "剩余错例中最常见的「真实 → 预测」组合。",
    vizCatsTitle: "为什么难", vizCatsCopy: "对剩余错例的事后语言学复核，按主要难点分组。",
    metricAccuracyTab: "准确率", metricMacroTab: "Macro-F1", tabF1: "F1", tabPrecision: "精确率", tabRecall: "召回率",
    tabCounts: "计数", tabRow: "行占比", tabLinguistic: "语言学", tabEvidence: "证据",
    architectureKicker: "04 / 架构", architectureTitle: "逐层拆解扩展模型",
    architectureCopy: "三个独立微调的 RoBERTa-base 分支、一个复用上八层的 C6 派生分支，以及一个选择性 Multilingual E5 交叉编码器。",
    resultsKicker: "05 / 实验结果", testTitle: "模型测试结果",
    testScope: "官方 2,000 条 test split 的项目评估汇总。",
    group: "实验组", modelHeading: "模型 / 方法", accuracyHeading: "准确率", split: "数据集", errors: "错例数",
    packages: "本地模型包", packageIntro: "选择器仅开放已安装在本机的模型检查点。",
    caption: "固定官方 test split 的评估结果。本应用仅展示汇总分数，不提供 test 样本或标签。",
    installed: "已安装", missing: "尚未安装",
    bert: "BERT 仅报告验证集结果，没有 official test 成绩。E1 训练集与 test 有 11 条逐字相同的文本。",
    best: "课程模型中观察到的最高准确率；与 C5 的配对差异未达到统计显著。",
    gate: "E5 教师门控未达到预设可靠性门槛，因此未启用；C5 预测与 C3 相同。",
    extensionCaveat: "官方 2,000 条 test 评估结果。",
    assistantSectionKicker: "06 / 可选助手", assistantSectionTitle: "继续追问",
    assistantSectionCopy: "本地分类不需要任何 API 密钥。只有想获得第二意见或解释时，才需要连接服务商。",
    providerKicker: "可选 API 服务", connectTitle: "连接 {provider} API",
    providerCopy: "可选接入 API 服务，获取额外的助手回复。密钥只保存在当前浏览器会话中，仅在点击测试或提问时发送。",
    provider: "服务商", providerModel: "模型", customModel: "输入自定义模型...", customModelLabel: "自定义 OpenAI 模型 ID",
    customModelPlaceholder: "填写 OpenAI 账户中可用的模型 ID", customModelRequired: "请输入要使用的 OpenAI 模型 ID。",
    apiKey: "API 密钥", apiKeyPlaceholder: "输入 API 密钥", bind: "绑定并测试", notConnected: "尚未连接",
    connected: "已连接（仅当前会话）", assistantReady: "服务商已就绪（仅当前会话）。", enterKey: "请先输入 API 密钥。",
    testing: "正在测试密钥...", providerError: "服务商连接失败。", changeProvider: "服务商已更改，请重新绑定并测试。",
    assistantKicker: "助手", assistantTitle: "继续追问", assistantNotConnected: "尚未连接",
    assistantPlaceholder: "请服务商解释预测结果，或分析另一句话。",
    bindFirst: "绑定服务商后即可使用。", ask: "向 {provider} 提问", asking: "正在等待 {provider} 回复...",
    assistantRequired: "请先输入追问内容。", responseFrom: "已收到 {provider} 的回复。",
    apiKicker: "开发者 API", apiTitle: "验证本地后端", apiHealth: "GET /api/health",
    predictionEndpoint: "分类接口",
    footerLeft: "训练数据：dair-ai/emotion", footerRight: "本地模型推理 / 6 类情绪",
    splitTest: "测试集", splitValidation: "验证集", tryLabel: "试用样例",
    modelCount: "已安装 {ready} / {total} 个模型",
  },
};

const t = () => copy[state.lang];
const escapeHtml = (value) => { const node = document.createElement("span"); node.textContent = String(value); return node.innerHTML; };
const percent = (value, digits = 2) => `${(Number(value) * 100).toFixed(digits)}%`;

function setStatus(text, kind = "") { $("status").textContent = text; $("status").dataset.kind = kind; }
function currentModel() { return state.models.find((model) => model.id === $("model-select").value); }
function modelText(model, field) { return state.lang === "zh" ? (modelZh[model.id]?.[field] || model[field]) : model[field]; }
function setText(id, value) { const node = $(id); if (node) node.textContent = value; }
function setHtml(id, value) { const node = $(id); if (node) node.innerHTML = value; }

function renderServicePill() {
  const pill = $("service-pill");
  if (!state.health) { pill.dataset.state = "down"; setText("local-label", t().serviceDown); return; }
  pill.dataset.state = "ok";
  setText("local-label", t().modelCount.replace("{ready}", state.health.availableModels).replace("{total}", state.health.totalModels));
}

/* ---------------------------------------------------------------- models */

function renderModelOptions() {
  const select = $("model-select");
  if (!state.models.length) return;
  const previous = select.value;
  select.replaceChildren();
  const groups = new Map();
  for (const model of state.models) {
    if (!groups.has(model.group)) groups.set(model.group, []);
    groups.get(model.group).push(model);
  }
  for (const [group, models] of groups) {
    const optgroup = document.createElement("optgroup");
    optgroup.label = state.lang === "zh" ? modelZh[models[0].id]?.group || group : group;
    for (const model of models) {
      const option = document.createElement("option");
      option.value = model.id;
      option.textContent = `${model.ready ? "" : "[missing] "}${modelText(model, "name")}`;
      option.disabled = !model.ready;
      option.title = `${modelText(model, "family")}${model.ready ? "" : ` - ${t().modelMissing}`}`;
      optgroup.append(option);
    }
    select.append(optgroup);
  }
  if (state.models.some((model) => model.id === previous && model.ready)) select.value = previous;
  else if (state.models.some((model) => model.id === "extension_9460" && model.ready)) select.value = "extension_9460";
  else if (state.models.some((model) => model.id === "m4" && model.ready)) select.value = "m4";
  else select.value = state.models.find((model) => model.ready)?.id || "";
}

function renderModelInfo() {
  const model = currentModel();
  const host = $("model-info");
  if (!model || !host) return;
  const split = model.split === "test" ? t().splitTest : t().splitValidation;
  const errors = state.benchmark?.models.find((row) => row.id === model.id)?.errors;
  const rows = [
    { kind: model.ready ? "ok" : "bad", text: model.ready ? t().installed : t().missing },
    { kind: "", text: split },
    { kind: "", text: `${percent(model.accuracy)} ${t().metricAccuracyTab}` },
    { kind: "", text: `${Number(model.macroF1).toFixed(3)} Macro-F1` },
    { kind: "", text: `${errors ?? "-"} ${t().errors}` },
  ];
  host.replaceChildren(...rows.map((row) => {
    const tag = document.createElement("span");
    tag.className = "tag";
    if (row.kind) tag.dataset.kind = row.kind;
    tag.textContent = row.text;
    return tag;
  }));

  const badges = {
    extension_9460: "94.60% / TEST", c6: "C6 / TEST", e1: "E1 / TEST", c5: "C5 / TEST",
    m4: "BALANCED LR / C=4", m4_c1: "BALANCED LR / C=1", b1: "TF-IDF / LOGISTIC",
    b2: "TF-IDF / NAIVE BAYES", m3: "UNIGRAM + BIGRAM", teacher_e5: "FROZEN E5",
    bert: "BERT / VALIDATION",
  };
  $("model-badge").textContent = badges[model.id] || `${model.metric || model.id} / ${split}`.toUpperCase();
  $("api-sample").textContent = JSON.stringify({ text: "I feel nervous before the presentation.", model: model.id });
}

function renderBenchmark() {
  if (!state.benchmark) return;
  const priority = { extension_9460: 0, c6: 1, e1: 2, c5: 3, m4: 4, m4_c1: 5, b1: 6, m3: 7, teacher_e5: 8, bert: 9, b2: 10 };
  const rows = [...state.benchmark.models].sort((a, b) => (priority[a.id] ?? 99) - (priority[b.id] ?? 99));
  const best = Math.max(...rows.filter((row) => row.split === "test").map((row) => row.accuracy));
  $("results-body").innerHTML = rows.map((model) => {
    const kind = model.group === "Baseline" ? "baseline" : model.id === "extension_9460" ? "best" : model.group.includes("diagnostic") || model.split !== "test" ? "diag" : "";
    const note = model.id === "c6" ? t().best : model.id === "c5" ? t().gate : model.id === "extension_9460" ? t().extensionCaveat : "";
    const split = model.split === "test" ? t().splitTest : t().splitValidation;
    const width = Math.max(2, Math.min(100, (model.accuracy / best) * 100));
    return `<tr data-selected="${model.id === $("model-select").value}">
      <td data-label="${escapeHtml(t().group)}"><span class="chip" ${kind ? `data-kind="${kind}"` : ""}>${escapeHtml(modelText(model, "group"))}</span></td>
      <td data-label="${escapeHtml(t().modelHeading)}"><div class="name">${escapeHtml(modelText(model, "name"))}</div>${note ? `<div class="sub">${escapeHtml(note)}</div>` : ""}</td>
      <td data-label="${escapeHtml(t().split)}">${escapeHtml(split)}</td>
      <td data-label="${escapeHtml(t().accuracyHeading)}"><div class="mini-bar"><span><i style="--w:${width.toFixed(1)}%"></i></span><b class="mono">${percent(model.accuracy)}</b></div></td>
      <td class="num" data-label="Macro-F1">${percent(model.macroF1)}</td>
      <td class="num" data-label="${escapeHtml(t().errors)}">${model.errors}</td>
    </tr>`;
  }).join("");
  setText("results-caption", t().caption);
  setText("results-scope", t().testScope);
  setText("bert-caveat", t().bert);

  const packs = [...new Map(state.models.map((model) => [model.pack, model])).values()];
  $("package-list").innerHTML = packs.map((model) => {
    const translated = state.lang === "zh" ? packZh[model.pack] : null;
    return `<div class="pack"><div class="pack-top"><strong>${escapeHtml(translated?.name || model.packName)}</strong><span class="tag" data-kind="${model.ready ? "ok" : "bad"}">${escapeHtml(model.ready ? t().installed : t().missing)}</span></div><p>${escapeHtml(translated?.description || model.packDescription)}</p></div>`;
  }).join("");
}

function renderSamples() {
  const host = $("sample-grid");
  if (!host) return;
  host.querySelectorAll(".sample").forEach((node) => node.remove());
  for (const sample of samples) {
    const [title, short, sentence] = sample[state.lang];
    const button = document.createElement("button");
    button.type = "button";
    button.className = "sample";
    button.dataset.example = sentence;
    button.style.setProperty("--c", COLORS[sample.emotion]);
    button.setAttribute("aria-label", `${t().tryLabel}: ${title}`);
    button.innerHTML = `<small>${escapeHtml(labels[sample.emotion][state.lang])}</small><strong>${escapeHtml(title)}</strong><span>${escapeHtml(short)}</span>`;
    button.addEventListener("click", () => {
      $("text-input").value = sentence;
      $("text-input").dispatchEvent(new Event("input"));
      $("text-input").focus();
      $("workspace").scrollIntoView({ behavior: "smooth", block: "start" });
    });
    host.append(button);
  }
}

/* ------------------------------------------------------------ prediction */

function renderPrediction(result) {
  $("output-empty").hidden = true;
  $("prediction").hidden = false;
  const tone = COLORS[result.label] || "var(--accent)";
  const card = document.querySelector(".result-card");
  card.style.setProperty("--tone", tone);
  $("emotion").textContent = labels[result.label]?.[state.lang] || result.label;
  $("emotion-description").textContent = labels[result.label]?.description[state.lang] || result.modelName;
  $("confidence-value").textContent = percent(result.confidence);
  setText("confidence-label", t().confidence);

  const sorted = Object.entries(result.probabilities).sort((a, b) => b[1] - a[1]);
  $("probabilities").innerHTML = sorted.map(([name, value], index) => {
    const width = Math.max(0, Math.min(100, Number(value) * 100)).toFixed(2);
    return `<div class="prob" data-top="${index === 0}" style="--c:${COLORS[name] || "var(--accent)"}">
      <span class="prob-name"><i></i>${escapeHtml(labels[name]?.[state.lang] || name)}</span>
      <span class="prob-track"><span class="prob-fill" style="--w:${width}%;animation-delay:${index * 40}ms"></span></span>
      <strong>${percent(value)}</strong>
    </div>`;
  }).join("");

  const foot = [
    `${t().elapsed}: ${Number(result.inferenceMs).toFixed(1)} ms`,
    `runtime: ${result.runtime}`,
    result.modelName,
  ];
  $("inference-time").innerHTML = foot.map((item) => `<span class="tag">${escapeHtml(item)}</span>`).join("");

  if (state.field) state.field.setProbabilities(result.probabilities, result.label);
  VIZ.setTrace(result.trace || null);
  VIZ.renderPipeline();
}

/* -------------------------------------------------------------- provider */

function updateProviderStatus(text, kind = "") {
  const node = $("bind-status");
  node.textContent = text;
  node.dataset.kind = kind;
}

function renderProviderModels(preferred = "") {
  const provider = $("provider-select").value;
  const config = providerCatalog[provider];
  const select = $("provider-model");
  const previous = preferred || select.value;
  select.replaceChildren(...config.models.map((model) => {
    const option = document.createElement("option");
    option.value = model;
    option.textContent = model === "__custom__" ? t().customModel : model;
    return option;
  }));
  select.value = config.models.includes(previous) ? previous : config.models[0];
  renderCustomModelField();
  $("provider-url").textContent = config.url;
  setText("connect-title", t().connectTitle.replace("{provider}", config.name));
  $("ask-button").textContent = t().ask.replace("{provider}", config.name);
  setText("assistant-kicker", state.lang === "zh" ? `${config.name} 助手` : `${config.name.toUpperCase()} ASSISTANT`);
}

function renderCustomModelField() {
  const custom = $("provider-select").value === "openai" && $("provider-model").value === "__custom__";
  $("custom-model-wrap").hidden = !custom;
  setText("custom-model-label", t().customModelLabel);
  $("custom-model-input").placeholder = t().customModelPlaceholder;
}

function selectedProviderModel() {
  if ($("provider-select").value === "openai" && $("provider-model").value === "__custom__") {
    return $("custom-model-input").value.trim();
  }
  return $("provider-model").value;
}

function renderProviderState() {
  const active = state.provider && state.provider.provider === $("provider-select").value;
  const name = providerCatalog[$("provider-select").value].name;
  setText("connect-title", t().connectTitle.replace("{provider}", name));
  $("ask-button").textContent = t().ask.replace("{provider}", name);
  setText("assistant-kicker", state.lang === "zh" ? `${name} 助手` : `${name.toUpperCase()} ASSISTANT`);
  if (active) {
    $("provider-model").value = state.provider.modelChoice || state.provider.model;
    if ($("provider-model").value === "__custom__") $("custom-model-input").value = state.provider.model;
    renderCustomModelField();
    updateProviderStatus(t().connected, "success");
    $("assistant-input").disabled = false;
    $("ask-button").disabled = false;
    const status = $("assistant-status");
    status.textContent = t().assistantReady;
    status.dataset.kind = "success";
    $("assistant-badge").textContent = state.provider.model.toUpperCase();
  } else {
    state.provider = null;
    renderCustomModelField();
    updateProviderStatus(t().notConnected);
    $("assistant-input").disabled = true;
    $("ask-button").disabled = true;
    const status = $("assistant-status");
    status.textContent = t().bindFirst;
    status.dataset.kind = "";
    $("assistant-badge").textContent = t().assistantNotConnected;
  }
}

function disconnectProvider(message = t().notConnected) {
  state.provider = null;
  sessionStorage.removeItem("providerConfig");
  renderProviderModels();
  renderProviderState();
  if (message !== t().notConnected) updateProviderStatus(message, "error");
}

function restoreProvider() {
  try {
    const stored = JSON.parse(sessionStorage.getItem("providerConfig") || "null");
    if (!stored || !providerCatalog[stored.provider] || typeof stored.apiKey !== "string" || typeof stored.model !== "string") return;
    const storedChoice = stored.modelChoice || (providerCatalog[stored.provider].models.includes(stored.model) ? stored.model : "__custom__");
    if (stored.provider === "deepseek" && !providerCatalog.deepseek.models.includes(stored.model)) return;
    if (stored.provider === "openai" && storedChoice !== "__custom__" && !providerCatalog.openai.models.includes(stored.model)) return;
    state.provider = stored;
    $("provider-select").value = stored.provider;
    renderProviderModels(storedChoice);
    renderProviderState();
  } catch {
    sessionStorage.removeItem("providerConfig");
  }
}

async function bindProvider() {
  const provider = $("provider-select").value;
  const model = selectedProviderModel();
  const apiKey = $("provider-key").value.trim();
  if (!apiKey) { updateProviderStatus(t().enterKey, "error"); $("provider-key").focus(); return; }
  if (provider === "openai" && (!model || !/^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}$/.test(model))) {
    updateProviderStatus(t().customModelRequired, "error");
    $("custom-model-input").focus();
    return;
  }
  $("bind-button").disabled = true;
  updateProviderStatus(t().testing);
  try {
    const response = await fetch("/api/provider/test", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ provider, apiKey, model }),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || t().providerError);
    state.provider = { provider, providerName: providerCatalog[provider].name, apiKey, model, modelChoice: $("provider-model").value };
    sessionStorage.setItem("providerConfig", JSON.stringify(state.provider));
    $("provider-key").value = "";
    renderProviderState();
  } catch (error) {
    updateProviderStatus(error.message || t().providerError, "error");
  } finally {
    $("bind-button").disabled = false;
  }
}

async function askProvider() {
  const prompt = $("assistant-input").value.trim();
  const status = $("assistant-status");
  if (!state.provider) { status.textContent = t().bindFirst; return; }
  if (!prompt) { status.textContent = t().assistantRequired; status.dataset.kind = "error"; return; }
  $("ask-button").disabled = true;
  status.textContent = t().asking.replace("{provider}", state.provider.providerName);
  status.dataset.kind = "";
  $("assistant-output").hidden = true;
  try {
    const response = await fetch("/api/provider/chat", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ provider: state.provider.provider, apiKey: state.provider.apiKey, model: state.provider.model, prompt }),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || t().providerError);
    $("assistant-output").textContent = result.answer;
    $("assistant-output").hidden = false;
    status.textContent = t().responseFrom.replace("{provider}", state.provider.providerName);
    status.dataset.kind = "success";
  } catch (error) {
    status.textContent = error.message || t().providerError;
    status.dataset.kind = "error";
  } finally {
    $("ask-button").disabled = !state.provider;
  }
}

/* -------------------------------------------------------------- language */

function renderLanguage() {
  document.documentElement.lang = state.lang === "zh" ? "zh-CN" : "en";
  document.title = state.lang === "zh" ? "情绪分类 | Emotion Classifier" : "Emotion Classifier";
  const text = t();

  const map = {
    "brand-name": text.brand, "brand-sub": text.brandSub, eyebrow: text.eyebrow,
    "page-subtitle": text.subtitle, "field-tag": text.fieldTag,
    "cta-analyze-label": text.ctaAnalyze, "cta-research-label": text.ctaResearch,
    "metric-accuracy-label": text.metricAccuracy, "metric-macrof1-label": text.metricMacro,
    "metric-errors-label": text.metricErrors, "metric-classes": text.classes,
    "field-title": text.fieldTitle, "field-copy": text.fieldCopy,
    "nav-analyze": text.navAnalyze, "nav-pipeline": text.navPipeline, "nav-research": text.navResearch,
    "nav-architecture": text.navArchitecture, "nav-results": text.navResults,
    "workspace-kicker": text.workspaceKicker, "workspace-title": text.workspaceTitle, "workspace-copy": text.workspaceCopy,
    "input-kicker": text.inputKicker, "input-title": text.inputTitle, "model-label": text.classifier,
    "text-label": text.inputLabel, shortcut: text.shortcut, "clear-button": text.clear, "run-label": text.run,
    "result-kicker": text.resultKicker, "result-title": text.prediction, "output-empty-text": text.empty,
    "pipeline-kicker": text.pipelineKicker, "pipeline-title": text.pipelineTitle, "pipeline-copy": text.pipelineCopy,
    "pipeline-view-flow": text.viewFlow, "pipeline-view-table": text.viewTable,
    "research-kicker": text.researchKicker, "research-title": text.researchTitle, "research-copy": text.researchCopy,
    "viz-progression-title": text.vizProgressionTitle, "viz-progression-copy": text.vizProgressionCopy,
    "viz-class-title": text.vizClassTitle, "viz-class-copy": text.vizClassCopy,
    "viz-loss-title": text.vizLossTitle, "viz-loss-copy": text.vizLossCopy,
    "viz-heat-title": text.vizHeatTitle, "viz-heat-copy": text.vizHeatCopy,
    "viz-errors-title": text.vizErrorsTitle, "viz-errors-copy": text.vizErrorsCopy,
    "viz-cats-title": text.vizCatsTitle, "viz-cats-copy": text.vizCatsCopy,
    "architecture-kicker": text.architectureKicker, "architecture-title": text.architectureTitle, "architecture-copy": text.architectureCopy,
    "results-kicker": text.resultsKicker, "results-heading": text.testTitle, "results-scope": text.testScope,
    "th-group": text.group, "th-model": text.modelHeading, "th-split": text.split,
    "th-accuracy": text.accuracyHeading, "th-errors": text.errors,
    "packages-heading": text.packages, "packages-copy": text.packageIntro,
    "assistant-section-kicker": text.assistantSectionKicker, "assistant-section-title": text.assistantSectionTitle,
    "assistant-section-copy": text.assistantSectionCopy,
    "provider-kicker": text.providerKicker, "provider-copy": text.providerCopy,
    "provider-label": text.provider, "provider-model-label": text.providerModel,
    "custom-model-label": text.customModelLabel, "api-key-label": text.apiKey, "bind-button": text.bind,
    "assistant-kicker": text.assistantKicker, "assistant-title": text.assistantTitle, "assistant-label": text.assistantTitle,
    "api-kicker": text.apiKicker, "api-title": text.apiTitle, "health-link": text.apiHealth,
    "prediction-endpoint-label": text.predictionEndpoint,
    "footer-left": text.footerLeft, "footer-right": text.footerRight,
  };
  for (const [id, value] of Object.entries(map)) setText(id, value);

  setHtml("page-title", text.title);
  $("text-input").placeholder = text.inputHint;
  $("provider-key").placeholder = text.apiKeyPlaceholder;
  $("custom-model-input").placeholder = text.customModelPlaceholder;
  $("assistant-input").placeholder = text.assistantPlaceholder;
  $("assistant-output").hidden = !$("assistant-output").textContent;

  document.querySelectorAll("[data-metric]").forEach((button) => {
    button.textContent = button.dataset.metric === "accuracy" ? text.metricAccuracyTab : text.metricMacroTab;
  });
  document.querySelectorAll("[data-classmetric]").forEach((button) => {
    button.textContent = { f1: text.tabF1, precision: text.tabPrecision, recall: text.tabRecall }[button.dataset.classmetric];
  });
  document.querySelectorAll("[data-heat]").forEach((button) => {
    button.textContent = button.dataset.heat === "count" ? text.tabCounts : text.tabRow;
  });
  document.querySelectorAll("[data-errgroup]").forEach((button) => {
    button.textContent = button.dataset.errgroup === "category" ? text.tabLinguistic : text.tabEvidence;
  });

  document.querySelectorAll("[data-lang]").forEach((button) => {
    button.setAttribute("aria-pressed", String(button.dataset.lang === state.lang));
  });

  $("character-count").textContent = `${$("text-input").value.length.toLocaleString()} ${text.characters}`;

  VIZ.setLanguage(state.lang);
  renderServicePill();
  if (state.field) state.field.refresh();
  renderSamples();
  renderProviderModels(state.provider?.model || "");
  renderProviderState();
  renderModelOptions();
  renderModelInfo();
  renderBenchmark();
  VIZ.renderAll();
  if ($("status").dataset.kind === "success") setStatus(text.ready, "success");
  if (state.lastPrediction) renderPrediction(state.lastPrediction);
}

function applyTheme(theme) {
  state.theme = theme;
  document.documentElement.dataset.theme = theme;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", theme === "dark" ? "#060914" : "#f4f6fc");
  try { localStorage.setItem("ec-theme", theme); } catch { /* storage unavailable */ }
  VIZ.renderAll();
  if (state.field) state.field.refresh();
}

/* -------------------------------------------------------------- loading */

async function loadModels() {
  try {
    const getJson = (url) => fetch(url).then((response) => { if (!response.ok) throw new Error(url); return response.json(); });
    const [health, modelsResponse, benchmark, research] = await Promise.all([
      getJson("/api/health"), getJson("/api/models"), getJson("/api/benchmark"),
      getJson("/api/research").catch(() => null),
    ]);
    state.health = health;
    state.models = modelsResponse.models;
    state.benchmark = benchmark;
    state.research = research;
    VIZ.setResearch(research);
    document.querySelectorAll("#research, #architecture").forEach((node) => { node.hidden = !research; });
    renderModelOptions();
    $("run-button").disabled = !state.models.some((model) => model.ready);
    renderModelInfo();
    renderBenchmark();
    VIZ.renderAll();
    renderServicePill();
    setStatus(t().ready, "success");
  } catch {
    state.models = [];
    $("model-select").innerHTML = `<option>${escapeHtml(t().serviceError)}</option>`;
    renderServicePill();
    setStatus(t().serviceError, "error");
  }
}

async function classify() {
  const text = $("text-input").value.trim();
  const model = currentModel();
  if (!text) { setStatus(t().required, "error"); $("text-input").focus(); return; }
  if (text.length > 5000) { setStatus(t().sentenceLimit, "error"); return; }
  if (!model?.ready || state.busy) return;
  state.busy = true;
  $("run-button").disabled = true;
  setStatus(t().loading);
  $("run-label").textContent = t().loading;
  try {
    const response = await fetch("/api/predict", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ model: model.id, text }),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || t().predictionError);
    state.lastPrediction = result;
    renderPrediction(result);
    setStatus(t().ready, "success");
  } catch (error) {
    setStatus(error.message || t().predictionError, "error");
  } finally {
    state.busy = false;
    $("run-button").disabled = !currentModel()?.ready;
    $("run-label").textContent = t().run;
  }
}

/* ---------------------------------------------------------------- events */

document.querySelectorAll("[data-lang]").forEach((button) => button.addEventListener("click", () => {
  state.lang = button.dataset.lang;
  renderLanguage();
}));
$("theme-toggle").addEventListener("click", () => applyTheme(state.theme === "dark" ? "light" : "dark"));
$("provider-form").addEventListener("submit", (event) => { event.preventDefault(); bindProvider(); });
$("provider-select").addEventListener("change", () => disconnectProvider(t().changeProvider));
$("provider-model").addEventListener("change", () => {
  if (state.provider) disconnectProvider(t().changeProvider);
  else { renderCustomModelField(); renderProviderState(); }
});
$("custom-model-input").addEventListener("change", () => {
  if (state.provider && selectedProviderModel() !== state.provider.model) disconnectProvider(t().changeProvider);
});
$("bind-button").addEventListener("click", bindProvider);
$("ask-button").addEventListener("click", askProvider);
$("model-select").addEventListener("change", () => { renderModelInfo(); renderBenchmark(); });
$("text-input").addEventListener("input", () => {
  $("character-count").textContent = `${$("text-input").value.length.toLocaleString()} ${t().characters}`;
});
$("run-button").addEventListener("click", classify);
$("clear-button").addEventListener("click", () => {
  $("text-input").value = "";
  $("text-input").dispatchEvent(new Event("input"));
  $("text-input").focus();
});
$("text-input").addEventListener("keydown", (event) => {
  if ((event.ctrlKey || event.metaKey) && event.key === "Enter") classify();
});

document.querySelectorAll("[data-metric]").forEach((button) => button.addEventListener("click", () => {
  document.querySelectorAll("[data-metric]").forEach((node) => node.setAttribute("aria-pressed", "false"));
  button.setAttribute("aria-pressed", "true");
  VIZ.setProgressionMetric(button.dataset.metric);
}));
document.querySelectorAll("[data-classmetric]").forEach((button) => button.addEventListener("click", () => {
  document.querySelectorAll("[data-classmetric]").forEach((node) => node.setAttribute("aria-pressed", "false"));
  button.setAttribute("aria-pressed", "true");
  VIZ.setClassMetric(button.dataset.classmetric);
}));
document.querySelectorAll("[data-heat]").forEach((button) => button.addEventListener("click", () => {
  document.querySelectorAll("[data-heat]").forEach((node) => node.setAttribute("aria-pressed", "false"));
  button.setAttribute("aria-pressed", "true");
  VIZ.setHeatMode(button.dataset.heat);
}));
document.querySelectorAll("[data-errgroup]").forEach((button) => button.addEventListener("click", () => {
  document.querySelectorAll("[data-errgroup]").forEach((node) => node.setAttribute("aria-pressed", "false"));
  button.setAttribute("aria-pressed", "true");
  VIZ.setErrorGroup(button.dataset.errgroup);
}));
$("pipeline-view-flow").addEventListener("click", () => {
  $("pipeline-view-flow").setAttribute("aria-pressed", "true");
  $("pipeline-view-table").setAttribute("aria-pressed", "false");
  VIZ.setPipelineView("flow");
});
$("pipeline-view-table").addEventListener("click", () => {
  $("pipeline-view-table").setAttribute("aria-pressed", "true");
  $("pipeline-view-flow").setAttribute("aria-pressed", "false");
  VIZ.setPipelineView("table");
});

const sections = ["workspace", "pipeline", "research", "architecture", "model-results"]
  .map((id) => $(id)).filter(Boolean);
const navLinks = [...document.querySelectorAll(".topnav a")];
if ("IntersectionObserver" in window) {
  const observer = new IntersectionObserver((entries) => {
    const visible = entries.filter((entry) => entry.isIntersecting).sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
    if (!visible) return;
    navLinks.forEach((link) => link.setAttribute("aria-current", String(link.getAttribute("href") === `#${visible.target.id}`)));
  }, { rootMargin: "-30% 0px -55% 0px", threshold: [0.05, 0.25, 0.5] });
  sections.forEach((section) => observer.observe(section));
}

/* ------------------------------------------------------------------ boot */

try {
  const saved = localStorage.getItem("ec-theme");
  if (saved === "light" || saved === "dark") state.theme = saved;
} catch { /* storage unavailable */ }
applyTheme(state.theme);

state.field = VIZ.createField($("emotion-field"), $("field-legend"));
renderLanguage();
restoreProvider();
loadModels();

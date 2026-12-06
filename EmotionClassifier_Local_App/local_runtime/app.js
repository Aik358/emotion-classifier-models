const $ = (id) => document.getElementById(id);
const state = { lang: "en", models: [], benchmark: null, lastPrediction: null, busy: false, provider: null };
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
const samples = {
  joy: { en: ["Positive moment", "“Everything worked out”"], zh: ["开心时刻", "“一切都顺利解决了”"] },
  fear: { en: ["Uncertain feeling", "“Something will go wrong”"], zh: ["不安情绪", "“担心事情会出错”"] },
  anger: { en: ["Frustrated reaction", "“Makes me angry”"], zh: ["受挫反应", "“这让我很生气”"] },
};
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
    course: "EMOTION CLASSIFIER", local: "Local model engine", eyebrow: "TEXT EMOTION ANALYSIS", title: "Read the feeling<br><em>inside the words.</em>", subtitle: "Paste a short English sentence and the model will estimate its dominant emotion across six categories.",
    classes: "emotion classes", accuracy: "Accuracy", macro: "Macro-F1", splitTest: "test", splitValidation: "validation",
    providerKicker: "OPTIONAL PROVIDER", connectTitle: "Connect your {provider} API", providerCopy: "Use your own provider key for an additional assistant response. The key stays in this browser session and is sent only when you test or ask the provider.", provider: "Provider", providerModel: "Model", customModel: "Enter a model ID…", customModelLabel: "Custom OpenAI model ID", customModelPlaceholder: "Enter the model ID shown in your OpenAI account", customModelRequired: "Enter the OpenAI model ID you want to use.", apiKey: "API key", apiKeyPlaceholder: "API key", bind: "Bind and test", notConnected: "Not connected", connected: "Connected for this session.", assistantReady: "Provider ready for this session.", enterKey: "Enter an API key first.", testing: "Testing key…", providerError: "Provider connection failed.", changeProvider: "Provider changed. Bind and test again.",
    inputKicker: "01 / INPUT", inputTitle: "What does the sentence express?", classifier: "Local classifier", source: "Selected local checkpoint", modelMissing: "Model pack not installed", inputLabel: "English sentence", inputHint: "I felt nervous before the presentation, but I was proud when it was over.", shortcut: "Ctrl / Cmd + Enter to analyze", clear: "Clear", run: "Analyze emotion", checking: "Checking the local model service…", ready: "Local inference ready", loading: "Running local model…", required: "Enter a sentence first.", serviceError: "Local inference is unavailable. Check that the local server is running.", sentenceLimit: "Sentence must be 5,000 characters or fewer.", predictionError: "Prediction failed.",
    resultKicker: "02 / RESULT", prediction: "Dominant emotion", empty: "Your model prediction and six class probabilities will appear here.", confidence: "confidence", elapsed: "Inference time", trySample: "TRY A SAMPLE", sampleHeading: "Start with one of these",
    assistantKicker: "DEEPSEEK ASSISTANT", assistantTitle: "Ask a follow-up question", assistantNotConnected: "NOT CONNECTED", assistantPlaceholder: "Ask the provider to explain the prediction or explore another sentence.", bindFirst: "Bind a provider to enable this panel.", ask: "Ask {provider}", asking: "Waiting for {provider}…", assistantRequired: "Enter a follow-up question first.", responseFrom: "Response received from {provider}.",
    apiKicker: "DEVELOPER API", apiTitle: "Verify the local backend", apiHealth: "GET /api/health", resultsLink: "TEST RESULTS", predictionEndpoint: "Prediction endpoint", experiments: "EXPERIMENTS", testTitle: "Model test results", group: "Group", modelHeading: "Model / method", accuracyHeading: "Accuracy", split: "Split", errors: "Errors", packages: "Local model packs", packageIntro: "The selector enables checkpoints installed on this computer.",
    caption: "Results on the fixed official test split. The app displays aggregate scores only; it does not serve test examples or labels.", installed: "Installed", missing: "Not installed", testScope: "Official 2,000-example test split; aggregate results for project evaluation.",
    bert: "BERT reports validation only; no official-test result is included. E1 has 11 exact text matches between training and test.", best: "Highest observed accuracy; its paired difference from C5 did not establish statistical significance.", gate: "E5 teacher gate was disabled by its predeclared reliability rule. C5 predictions equal C3.", extensionCaveat: "Official test result · 2,000 examples.",
    footerLeft: "Trained on the dair-ai/emotion dataset", footerRight: "Local model inference · 6 labels", tryLabel: "Try sample",
  },
  zh: {
    course: "情绪分类器", local: "本地模型服务", eyebrow: "文本情绪分析", title: "读懂文字<br><em>背后的情绪。</em>", subtitle: "输入一条英文短句，本地模型会从六类情绪中估计主要情绪。",
    classes: "种情绪类别", accuracy: "准确率", macro: "Macro-F1", splitTest: "测试集", splitValidation: "验证集",
    providerKicker: "可选 API 服务", connectTitle: "连接 {provider} API", providerCopy: "可选接入 API 服务，获取额外的助手回复。密钥只保存在当前浏览器会话中，仅在点击测试或提问时发送。", provider: "服务商", providerModel: "模型", customModel: "输入自定义模型…", customModelLabel: "自定义 OpenAI 模型 ID", customModelPlaceholder: "填写 OpenAI 账户中可用的模型 ID", customModelRequired: "请输入要使用的 OpenAI 模型 ID。", apiKey: "API 密钥", apiKeyPlaceholder: "输入 API 密钥", bind: "绑定并测试", notConnected: "尚未连接", connected: "已连接（仅当前会话）", assistantReady: "服务商已就绪（仅当前会话）。", enterKey: "请先输入 API 密钥。", testing: "正在测试密钥…", providerError: "服务商连接失败。", changeProvider: "服务商已更改，请重新绑定并测试。",
    inputKicker: "01 / 输入", inputTitle: "这句话表达了什么情绪？", classifier: "本地分类模型", source: "已选择本地模型", modelMissing: "模型包尚未安装", inputLabel: "英文句子", inputHint: "演讲前我有些紧张，但结束后我为自己感到骄傲。", shortcut: "Ctrl / Cmd + Enter 开始分析", clear: "清除", run: "分析情绪", checking: "正在检查本地模型服务…", ready: "本地推理已就绪", loading: "正在运行本地模型…", required: "请先输入一句话。", serviceError: "本地推理暂不可用，请检查服务是否已启动。", sentenceLimit: "文本长度不能超过 5,000 个字符。", predictionError: "分类失败。",
    resultKicker: "02 / 结果", prediction: "主要情绪", empty: "分类结果和六类情绪概率会显示在这里。", confidence: "置信率", elapsed: "推理耗时", trySample: "试试样例", sampleHeading: "从以下句子开始",
    assistantKicker: "DeepSeek 助手", assistantTitle: "继续追问", assistantNotConnected: "尚未连接", assistantPlaceholder: "请服务商解释预测结果，或分析另一句话。", bindFirst: "绑定服务商后即可使用。", ask: "向 {provider} 提问", asking: "正在等待 {provider} 回复…", assistantRequired: "请先输入追问内容。", responseFrom: "已收到 {provider} 的回复。",
    apiKicker: "开发者 API", apiTitle: "验证本地后端", apiHealth: "GET /api/health", resultsLink: "测试结果", predictionEndpoint: "分类接口", experiments: "实验结果", testTitle: "模型测试结果", group: "实验组", modelHeading: "模型 / 方法", accuracyHeading: "准确率", split: "数据集", errors: "错例数", packages: "本地模型包", packageIntro: "选择器仅开放已安装在本机的模型检查点。",
    caption: "固定官方 test split 的评估结果。本应用仅展示汇总分数，不提供 test 样本或标签。", installed: "已安装", missing: "尚未安装", testScope: "官方 2,000 条 test split 的项目评估汇总。",
    bert: "BERT 仅报告验证集结果，没有 official test 成绩。E1 训练集与 test 有 11 条逐字相同的文本。", best: "当前观察到的准确率最高；与 C5 的配对差异未达到统计显著。", gate: "E5 教师门控未达到预设可靠性门槛，因此未启用；C5 预测与 C3 相同。", extensionCaveat: "官方 2,000 条 test 评估结果。",
    footerLeft: "训练数据：dair-ai/emotion", footerRight: "本地模型推理 · 6 类情绪", tryLabel: "试用样例",
  },
};

const t = () => copy[state.lang];
const escapeHtml = (value) => { const node = document.createElement("span"); node.textContent = String(value); return node.innerHTML; };
const percent = (value) => `${(Number(value) * 100).toFixed(2)}%`;

function setStatus(text, kind = "") { $("status").textContent = text; $("status").dataset.kind = kind; }
function currentModel() { return state.models.find((model) => model.id === $("model-select").value); }
function modelText(model, field) { return state.lang === "zh" ? (modelZh[model.id]?.[field] || model[field]) : model[field]; }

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
      option.textContent = `${model.ready ? "" : "○ "}${modelText(model, "name")}`;
      option.disabled = !model.ready;
      option.title = `${modelText(model, "family")}${model.ready ? "" : ` · ${t().modelMissing}`}`;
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
  if (!model) return;
  const split = model.split === "test" ? t().splitTest : t().splitValidation;
  $("selected-source").textContent = model.ready ? `${split} · ${t().source}` : `${modelText(model, "family")} · ${t().modelMissing}`;
  $("selected-metrics").textContent = `${percent(model.accuracy)} accuracy · ${percent(model.macroF1)} Macro-F1`;
  $("metric-accuracy").textContent = percent(model.accuracy);
  $("metric-macrof1").textContent = Number(model.macroF1).toFixed(3);
  const metricName = model.metric || model.id.toUpperCase();
  $("metric-accuracy-label").textContent = `${metricName} ${split} ${state.lang === "zh" ? "准确率" : "accuracy"}`;
  $("metric-macrof1-label").textContent = `${metricName} ${split} Macro-F1`;
  const badges = { extension_9460: "94.60% · RETROSPECTIVE TEST", c6: "C6 · TEST", m4: "BALANCED LR · C4.0", m4_c1: "BALANCED LR · C1.0", b1: "TF-IDF · LOGISTIC", b2: "TF-IDF · NAIVE BAYES", m3: "UNIGRAM + BIGRAM · LR" };
  $("model-badge").textContent = badges[model.id] || `${model.metric || model.id} · ${split}`.toUpperCase();
  $("api-sample").textContent = JSON.stringify({ text: "I feel nervous before the presentation.", model: model.id });
}

function renderBenchmark() {
  if (!state.benchmark) return;
  const priority = { extension_9460: 0, c6: 1, bert: 2, c5: 3, e1: 4, m4: 5, m4_c1: 6, b1: 7, teacher_e5: 8, m3: 9, b2: 10 };
  const rows = [...state.benchmark.models].sort((a, b) => (priority[a.id] ?? 99) - (priority[b.id] ?? 99));
  $("results-body").innerHTML = rows.map((model) => {
    const badge = model.group === "Baseline" ? "baseline" : model.group === "Teacher diagnostic" ? "diagnostic" : "";
    const note = model.id === "c6" ? t().best : model.id === "c5" ? t().gate : model.id === "extension_9460" ? t().extensionCaveat : "";
    const split = model.split === "test" ? t().splitTest : t().splitValidation;
    return `<tr><td><span class="tag ${badge}">${escapeHtml(modelText(model, "group"))}</span></td><td title="${escapeHtml(modelText(model, "method"))}">${escapeHtml(modelText(model, "name"))}${note ? `<div class="footnote">${escapeHtml(note)}</div>` : ""}</td><td data-label="${escapeHtml(t().split)}">${escapeHtml(split)}</td><td data-label="${escapeHtml(t().accuracy)}">${percent(model.accuracy)}</td><td data-label="Macro-F1">${percent(model.macroF1)}</td><td data-label="${escapeHtml(t().errors)}">${model.errors}</td></tr>`;
  }).join("");
  $("results-caption").textContent = t().caption;
  $("results-scope").textContent = t().testScope;
  $("bert-caveat").textContent = t().bert;
  const packs = [...new Map(state.models.map((model) => [model.pack, model])).values()];
  $("package-list").innerHTML = packs.map((model) => {
    const translated = state.lang === "zh" ? packZh[model.pack] : null;
    return `<div class="package-row"><strong>${escapeHtml(translated?.name || model.packName)}</strong><span>${escapeHtml(translated?.description || model.packDescription)}</span><span class="availability ${model.ready ? "" : "missing"}">${escapeHtml(model.ready ? t().installed : t().missing)}</span></div>`;
  }).join("");
}

function renderPrediction(result) {
  $("output-empty").hidden = true;
  $("prediction").hidden = false;
  $("emotion").textContent = labels[result.label]?.[state.lang] || result.label;
  $("emotion-description").textContent = labels[result.label]?.description[state.lang] || result.modelName;
  $("confidence").textContent = `${percent(result.confidence)} ${t().confidence}`;
  $("probabilities").innerHTML = Object.entries(result.probabilities).sort((a, b) => b[1] - a[1]).map(([name, value]) => {
    const width = Math.max(0, Math.min(100, Number(value) * 100)).toFixed(2);
    return `<div class="probability-row"><span>${escapeHtml(labels[name]?.[state.lang] || name)}</span><span class="track"><span class="fill" data-emotion="${escapeHtml(name)}" style="display:block;width:${width}%"></span></span><strong>${percent(value)}</strong></div>`;
  }).join("");
  $("inference-time").textContent = `${t().elapsed}: ${Number(result.inferenceMs).toFixed(1)} ms · ${result.runtime}`;
}

function updateProviderStatus(text, kind = "") {
  $("bind-status").textContent = text;
  $("bind-status").dataset.kind = kind;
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
  $("connect-title").textContent = t().connectTitle.replace("{provider}", config.name);
  $("ask-button").textContent = t().ask.replace("{provider}", config.name);
  $("assistant-kicker").textContent = state.lang === "zh" ? `${config.name} 助手` : `${config.name.toUpperCase()} ASSISTANT`;
}

function renderCustomModelField() {
  const custom = $("provider-select").value === "openai" && $("provider-model").value === "__custom__";
  $("custom-model-wrap").hidden = !custom;
  $("custom-model-label").textContent = t().customModelLabel;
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
  $("connect-title").textContent = t().connectTitle.replace("{provider}", name);
  $("ask-button").textContent = t().ask.replace("{provider}", name);
  $("assistant-kicker").textContent = state.lang === "zh" ? `${name} 助手` : `${name.toUpperCase()} ASSISTANT`;
  if (active) {
    $("provider-model").value = state.provider.modelChoice || state.provider.model;
    if ($("provider-model").value === "__custom__") { $("custom-model-input").value = state.provider.model; }
    renderCustomModelField();
    updateProviderStatus(t().connected, "success");
    $("assistant-input").disabled = false;
    $("ask-button").disabled = false;
    $("assistant-status").textContent = t().assistantReady;
    $("assistant-status").dataset.kind = "success";
    $("assistant-badge").textContent = state.provider.model.toUpperCase();
  } else {
    state.provider = null;
    renderCustomModelField();
    updateProviderStatus(t().notConnected);
    $("assistant-input").disabled = true;
    $("ask-button").disabled = true;
    $("assistant-status").textContent = t().bindFirst;
    $("assistant-status").dataset.kind = "";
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
    const response = await fetch("/api/provider/test", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ provider, apiKey, model }) });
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
  if (!state.provider) { $("assistant-status").textContent = t().bindFirst; return; }
  if (!prompt) { $("assistant-status").textContent = t().assistantRequired; $("assistant-status").dataset.kind = "error"; return; }
  $("ask-button").disabled = true;
  $("assistant-status").textContent = t().asking.replace("{provider}", state.provider.providerName);
  $("assistant-status").dataset.kind = "";
  $("assistant-output").hidden = true;
  try {
    const response = await fetch("/api/provider/chat", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ provider: state.provider.provider, apiKey: state.provider.apiKey, model: state.provider.model, prompt }) });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || t().providerError);
    $("assistant-output").textContent = result.answer;
    $("assistant-output").hidden = false;
    $("assistant-status").textContent = t().responseFrom.replace("{provider}", state.provider.providerName);
    $("assistant-status").dataset.kind = "success";
  } catch (error) {
    $("assistant-status").textContent = error.message || t().providerError;
    $("assistant-status").dataset.kind = "error";
  } finally {
    $("ask-button").disabled = !state.provider;
  }
}

function renderLanguage() {
  document.documentElement.lang = state.lang === "zh" ? "zh-CN" : "en";
  document.title = state.lang === "zh" ? "情绪分类 | Emotion Classifier" : "Emotion Classifier";
  const text = t();
  $("course-label").textContent = text.course;
  $("local-label").textContent = text.local;
  $("eyebrow").textContent = text.eyebrow;
  $("page-title").innerHTML = text.title;
  $("page-subtitle").textContent = text.subtitle;
  $("metric-classes").textContent = text.classes;
  $("metric-accuracy-label").textContent = text.accuracy;
  $("metric-macrof1-label").textContent = text.macro;
  $("provider-kicker").textContent = text.providerKicker;
  $("provider-copy").textContent = text.providerCopy;
  $("provider-label").textContent = text.provider;
  $("provider-model-label").textContent = text.providerModel;
  $("custom-model-label").textContent = text.customModelLabel;
  $("custom-model-input").placeholder = text.customModelPlaceholder;
  $("api-key-label").textContent = text.apiKey;
  $("provider-key").placeholder = text.apiKeyPlaceholder;
  $("bind-button").textContent = text.bind;
  $("input-kicker").textContent = text.inputKicker;
  $("input-title").textContent = text.inputTitle;
  $("model-label").textContent = text.classifier;
  $("text-label").textContent = text.inputLabel;
  $("text-input").placeholder = text.inputHint;
  $("shortcut").textContent = text.shortcut;
  $("clear-button").textContent = text.clear;
  $("run-label").textContent = text.run;
  $("result-kicker").textContent = text.resultKicker;
  $("result-title").textContent = text.prediction;
  $("output-empty").textContent = text.empty;
  $("examples-kicker").textContent = text.trySample;
  $("examples-title").textContent = text.sampleHeading;
  $("sample-joy-title").textContent = samples.joy[state.lang][0];
  $("sample-joy-copy").textContent = samples.joy[state.lang][1];
  $("sample-fear-title").textContent = samples.fear[state.lang][0];
  $("sample-fear-copy").textContent = samples.fear[state.lang][1];
  $("sample-anger-title").textContent = samples.anger[state.lang][0];
  $("sample-anger-copy").textContent = samples.anger[state.lang][1];
  $("assistant-kicker").textContent = text.assistantKicker;
  $("assistant-title").textContent = text.assistantTitle;
  $("assistant-label").textContent = text.assistantTitle;
  $("assistant-input").placeholder = text.assistantPlaceholder;
  $("assistant-output").hidden = !$("assistant-output").textContent;
  $("api-kicker").textContent = text.apiKicker;
  $("api-title").textContent = text.apiTitle;
  $("health-link").textContent = text.apiHealth;
  $("results-link").textContent = text.resultsLink;
  $("prediction-endpoint-label").textContent = text.predictionEndpoint;
  $("results-kicker").textContent = text.experiments;
  $("results-heading").textContent = text.testTitle;
  $("th-group").textContent = text.group;
  $("th-model").textContent = text.modelHeading;
  $("th-split").textContent = text.split;
  $("th-accuracy").textContent = text.accuracyHeading;
  $("th-errors").textContent = text.errors;
  $("packages-heading").textContent = text.packages;
  $("packages-copy").textContent = text.packageIntro;
  $("footer-left").textContent = text.footerLeft;
  $("footer-right").textContent = text.footerRight;
  $("character-count").textContent = `${$("text-input").value.length.toLocaleString()} ${state.lang === "zh" ? "个字符" : "characters"}`;
  document.querySelectorAll("[data-lang]").forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.lang === state.lang)));
  document.querySelectorAll(".example-card[data-emotion]").forEach((button) => button.setAttribute("aria-label", `${text.tryLabel}: ${samples[button.dataset.emotion][state.lang][0]}`));
  renderProviderModels(state.provider?.model || "");
  renderProviderState();
  renderModelOptions();
  renderModelInfo();
  renderBenchmark();
  if ($("status").dataset.kind === "success") setStatus(text.ready, "success");
  if (state.lastPrediction) renderPrediction(state.lastPrediction);
}

async function loadModels() {
  try {
    const [health, modelsResponse, benchmark] = await Promise.all([
      fetch("/api/health").then((response) => { if (!response.ok) throw new Error(); return response.json(); }),
      fetch("/api/models").then((response) => { if (!response.ok) throw new Error(); return response.json(); }),
      fetch("/api/benchmark").then((response) => { if (!response.ok) throw new Error(); return response.json(); }),
    ]);
    state.health = health;
    state.models = modelsResponse.models;
    state.benchmark = benchmark;
    renderModelOptions();
    $("run-button").disabled = !state.models.some((model) => model.ready);
    renderModelInfo();
    renderBenchmark();
    setStatus(t().ready, "success");
  } catch {
    state.models = [];
    $("model-select").innerHTML = `<option>${escapeHtml(t().serviceError)}</option>`;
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
    const response = await fetch("/api/predict", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ model: model.id, text }) });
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

document.querySelectorAll("[data-lang]").forEach((button) => button.addEventListener("click", () => {
  state.lang = button.dataset.lang;
  renderLanguage();
}));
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
$("model-select").addEventListener("change", renderModelInfo);
$("text-input").addEventListener("input", () => {
  $("character-count").textContent = `${$("text-input").value.length.toLocaleString()} ${state.lang === "zh" ? "个字符" : "characters"}`;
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
document.querySelectorAll("[data-example]").forEach((button) => button.addEventListener("click", () => {
  $("text-input").value = button.dataset.example;
  $("text-input").dispatchEvent(new Event("input"));
  $("text-input").focus();
}));

renderLanguage();
restoreProvider();
loadModels();

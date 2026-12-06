/* placeholder */
/* ==========================================================================
   Emotion Classifier - visualization module
   Canvas emotion field, SVG research charts, architecture and pipeline views.
   No external dependencies. All data comes from the local API.
   ========================================================================== */
(function () {
  "use strict";

  const LABELS = ["sadness", "joy", "love", "anger", "fear", "surprise"];
  const COLORS = {
    sadness: "#6f8cff", joy: "#ffc24d", love: "#ff6fa8",
    anger: "#ff5a5f", fear: "#2fd3b8", surprise: "#b98cff",
  };
  const NS = "http://www.w3.org/2000/svg";
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const TEXT = {
    en: {
      classes: { sadness: "sadness", joy: "joy", love: "love", anger: "anger", fear: "fear", surprise: "surprise" },
      stage: {
        c6: "C6 single model", pool_equal: "3-seed geometric pool", pool_weighted: "Weighted seed pool",
        pool_e5: "+ E5 pair reranker", final: "+ C6 upper transfer",
      },
      category: {
        SCOPE: "Scope: no explicit cue", DISTRESS: "General distress vs. specific emotion",
        STATE: "Physical or mental state", CONTEXT: "Context dependence", REL: "Relationship wording",
        EVENT: "Event and role structure", DISCOURSE: "Discourse shift", EXPERIENCER: "Experiencer ambiguity",
      },
      support: {
        insufficient: "Evidence insufficient", prediction_supported: "Prediction supported",
        source_supported: "Gold label supported", both_plausible: "Both plausible",
        other_emotion: "A third emotion fits",
      },
      lossTab: {
        e1: "E1", c6: "C6", seed_13: "Seed 13", seed_42: "Seed 42", seed_2026: "Seed 2026",
        c6_transfer: "C6 transfer", e5: "E5 reranker",
      },
      lossAxis: { supplement: "120K", official: "official" },
      lossNote: {
        e1: "E1-balanced: mean loss over the last 100 optimizer updates",
        c6: "C6: epoch-mean joint loss (six-class + pairwise auxiliary)",
        seed_13: "RoBERTa-base seed 13: one 120K epoch, then three official epochs",
        seed_42: "RoBERTa-base seed 42: one 120K epoch, then three official epochs",
        seed_2026: "RoBERTa-base seed 2026: one 120K epoch, then three official epochs",
        c6_transfer: "C6 upper-eight-layer transfer: one 120K epoch, then two official epochs",
        e5: "E5 pair reranker: names-only training loss",
      },
      trueLabel: "true", predictedLabel: "predicted",
      support2: "support", rows: "rows",
      arch: {
        base: "RoBERTa-base branch", baseSub: "12 layers / d=768 / 3 seeds",
        transfer: "C6 transfer branch", transferSub: "24 layers / d=1024",
        reranker: "E5 cross-encoder", rerankerSub: "12 layers / d=384",
        fuse: "Fusion and gate", fuseSub: "log-score pool + frozen rule",
        poolTitle: "Development-weighted geometric pool",
        poolCopy: "Per-emotion probabilities are combined as p(k) proportional to p13^0.4030 * p42^0.3238 * p2026^0.2732, then mixed with the C6 branch at 15.61%.",
        tuned: "trained in this stage", frozen: "frozen", layer: "layer",
        gateTitle: "Selective reranking gate",
        gateCopy: "The E5 cross-encoder only runs when the fused top two are joy/love, joy/surprise or fear/surprise.",
      },
      pipe: {
        empty: "Run a prediction to see the full decision path of the selected model.",
        single: "Single-model inference",
        singleCopy: "This checkpoint produces the six class probabilities in one pass.",
        branches: "Three RoBERTa-base branches",
        branchesCopy: "Independent seeds, each a 12-layer encoder fine-tuned on the screened 120K supplement and the cleaned official training rows.",
        pool: "Weighted geometric pool",
        poolCopy: "Development-fitted weights combine the three branch distributions in log space.",
        transfer: "C6 upper-layer transfer branch",
        transferCopy: "A copy of C6 with the upper eight layers and classifier adapted on the same data.",
        fused: "Fused distribution",
        fusedCopy: "Base pool and C6 branch are mixed with a fixed development weight.",
        gate: "Selective E5 pair reranker",
        gateCopy: "Only eligible top-two pairs are adjudicated by the cross-encoder, in both A/B and B/A order.",
        weight: "weight", topLabel: "top label", seed: "seed",
        eligible: "eligible", notEligible: "not eligible",
        switched: "Switched to the second candidate", kept: "Kept the first candidate",
        notRun: "Reranker not invoked for this pair",
        evidence: "order-averaged margin", threshold: "threshold", gap: "base log gap",
        final: "Final prediction", table: "Branch", topTwo: "top two", decision: "decision",
      },
    },
    zh: {
      classes: { sadness: "悲伤", joy: "喜悦", love: "关爱", anger: "愤怒", fear: "恐惧", surprise: "惊讶" },
      stage: {
        c6: "C6 单模型", pool_equal: "三种子几何融合", pool_weighted: "加权种子融合",
        pool_e5: "+ E5 成对重排", final: "+ C6 上层迁移",
      },
      category: {
        SCOPE: "范围：缺少明确线索", DISTRESS: "笼统痛苦 vs 具体情绪",
        STATE: "身体或心理状态", CONTEXT: "语境依赖", REL: "关系类词汇",
        EVENT: "事件与角色结构", DISCOURSE: "话语转折", EXPERIENCER: "体验者歧义",
      },
      support: {
        insufficient: "证据不足", prediction_supported: "预测有据",
        source_supported: "标注有据", both_plausible: "两者皆可",
        other_emotion: "第三种情绪更贴切",
      },
      lossTab: {
        e1: "E1", c6: "C6", seed_13: "种子 13", seed_42: "种子 42", seed_2026: "种子 2026",
        c6_transfer: "C6 迁移", e5: "E5 重排",
      },
      lossAxis: { supplement: "120K", official: "官方" },
      lossNote: {
        e1: "E1-balanced：每 100 次优化器更新的平均 loss",
        c6: "C6：每轮平均联合 loss（六分类 + 成对辅助）",
        seed_13: "RoBERTa-base 种子 13：1 轮 120K + 3 轮官方数据",
        seed_42: "RoBERTa-base 种子 42：1 轮 120K + 3 轮官方数据",
        seed_2026: "RoBERTa-base 种子 2026：1 轮 120K + 3 轮官方数据",
        c6_transfer: "C6 上八层迁移：1 轮 120K + 2 轮官方数据",
        e5: "E5 成对重排器：仅情绪名训练 loss",
      },
      trueLabel: "真实", predictedLabel: "预测",
      support2: "支持度", rows: "条",
      arch: {
        base: "RoBERTa-base 分支", baseSub: "12 层 / d=768 / 3 个种子",
        transfer: "C6 迁移分支", transferSub: "24 层 / d=1024",
        reranker: "E5 交叉编码器", rerankerSub: "12 层 / d=384",
        fuse: "融合与门控", fuseSub: "对数池化 + 冻结规则",
        poolTitle: "开发集加权的几何融合",
        poolCopy: "各类别概率按 p(k) ∝ p13^0.4030 · p42^0.3238 · p2026^0.2732 融合，再以 15.61% 的权重与 C6 分支混合。",
        tuned: "本阶段训练", frozen: "冻结", layer: "层",
        gateTitle: "选择性重排门控",
        gateCopy: "仅当融合后的前两名是 joy/love、joy/surprise 或 fear/surprise 时，才会调用 E5 交叉编码器。",
      },
      pipe: {
        empty: "运行一次预测，即可查看所选模型的完整决策路径。",
        single: "单模型推理",
        singleCopy: "该检查点一次前向即可得到六类情绪概率。",
        branches: "三个 RoBERTa-base 分支",
        branchesCopy: "三个独立随机种子，每个都是 12 层编码器，先在筛选后的 120K 补充数据上训练，再在清洗后的官方训练集上微调。",
        pool: "加权几何融合",
        poolCopy: "使用开发集拟合的权重，在对数空间合并三个分支的分布。",
        transfer: "C6 上层迁移分支",
        transferCopy: "C6 的一份拷贝，仅上八层与分类头在相同数据上继续训练。",
        fused: "融合分布",
        fusedCopy: "基础池与 C6 分支按固定的开发集权重混合。",
        gate: "选择性 E5 成对重排",
        gateCopy: "只有符合条件的前两名组合才会交给交叉编码器，并按 A/B 与 B/A 两种顺序平均。",
        weight: "权重", topLabel: "最高类别", seed: "种子",
        eligible: "符合条件", notEligible: "不符合条件",
        switched: "改判为第二候选", kept: "保持第一候选",
        notRun: "该组合未触发重排",
        evidence: "顺序平均间隔", threshold: "阈值", gap: "基础对数间隔",
        final: "最终预测", table: "分支", topTwo: "前两名", decision: "决策",
      },
    },
  };

  const state = {
    lang: "en",
    research: null,
    progressionMetric: "accuracy",
    classMetric: "f1",
    lossTab: "e1",
    heatMode: "count",
    errorGroup: "category",
    pipelineView: "flow",
    trace: null,
  };

  const t = () => TEXT[state.lang];
  const pct = (value, digits = 2) => `${(Number(value) * 100).toFixed(digits)}%`;
  const fmt = (value, digits = 3) => Number(value).toFixed(digits);
  const byId = (id) => document.getElementById(id);

  function el(tag, attrs, children) {
    const node = document.createElement(tag);
    if (attrs) {
      for (const [key, value] of Object.entries(attrs)) {
        if (value === null || value === undefined || value === false) continue;
        if (key === "class") node.className = value;
        else if (key === "text") node.textContent = value;
        else if (key === "html") node.innerHTML = value;
        else if (key === "style" && typeof value === "object") {
          for (const [prop, val] of Object.entries(value)) {
            if (prop.startsWith("--")) node.style.setProperty(prop, String(val));
            else node.style[prop] = val;
          }
        }
        else node.setAttribute(key, value === true ? "" : value);
      }
    }
    for (const child of [].concat(children || [])) {
      if (child === null || child === undefined || child === false) continue;
      node.append(child.nodeType ? child : document.createTextNode(String(child)));
    }
    return node;
  }

  function svgEl(tag, attrs, children) {
    const node = document.createElementNS(NS, tag);
    if (attrs) {
      for (const [key, value] of Object.entries(attrs)) {
        if (value === null || value === undefined) continue;
        node.setAttribute(key, value);
      }
    }
    for (const child of [].concat(children || [])) {
      if (child === null || child === undefined) continue;
      node.append(child.nodeType ? child : document.createTextNode(String(child)));
    }
    return node;
  }

  function cssVar(name) {
    return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  }

  function mount(host, width, height, children) {
    if (!host) return null;
    const svg = svgEl("svg", {
      class: "viz", viewBox: `0 0 ${width} ${height}`, role: "img", preserveAspectRatio: "xMidYMid meet",
    });
    svg.append(...children);
    host.replaceChildren(svg);
    return svg;
  }

  function hexToRgba(hex, alpha) {
    const value = hex.replace("#", "");
    const bigint = parseInt(value.length === 3 ? value.split("").map((c) => c + c).join("") : value, 16);
    const r = (bigint >> 16) & 255, g = (bigint >> 8) & 255, b = bigint & 255;
    return `rgba(${r},${g},${b},${alpha})`;
  }

  /* ------------------------------------------------------------------ field */

  function createField(canvas, legendHost) {
    const ctx = canvas.getContext("2d");
    const colors = LABELS.map((name) => COLORS[name]);
    const centers = LABELS.map((_, index) => {
      const phi = Math.acos(1 - (2 * (index + 0.5)) / 6);
      const theta = Math.PI * (1 + Math.sqrt(5)) * index;
      return [Math.sin(phi) * Math.cos(theta), Math.cos(phi), Math.sin(phi) * Math.sin(theta)];
    });

    // Deterministic pseudo-random point cloud so the scene is identical on every load.
    let seedValue = 20261207;
    const random = () => {
      seedValue |= 0; seedValue = (seedValue + 0x6d2b79f5) | 0;
      let t = Math.imul(seedValue ^ (seedValue >>> 15), 1 | seedValue);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const gauss = () => {
      const u = Math.max(random(), 1e-6), v = random();
      return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
    };

    const points = [];
    for (let i = 0; i < 480; i += 1) {
      const cluster = i % 6;
      const spread = 0.13 + random() * 0.1;
      points.push({
        cluster,
        x: centers[cluster][0] + gauss() * spread,
        y: centers[cluster][1] + gauss() * spread,
        z: centers[cluster][2] + gauss() * spread,
        size: 0.9 + random() * 1.2,
      });
    }

    const targets = new Float32Array(6).fill(1 / 6);
    const current = new Float32Array(6).fill(1 / 6);
    let width = 240, height = 240, dpr = 1, frame = null, active = -1, lastProbabilities = null;
    let yaw = -0.62, pitch = 0.38, dragging = false, lastX = 0, lastY = 0;

    function resize() {
      const rect = canvas.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = Math.max(240, rect.width || 240);
      height = Math.max(240, rect.height || 240);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function project(x, y, z) {
      const radius = Math.min(width, height) * 0.26;
      const cosY = Math.cos(yaw), sinY = Math.sin(yaw);
      const x1 = x * cosY + z * sinY;
      const z1 = -x * sinY + z * cosY;
      const cosP = Math.cos(pitch), sinP = Math.sin(pitch);
      const y2 = y * cosP - z1 * sinP;
      const z2 = y * sinP + z1 * cosP;
      const scale = 3.2 / (3.2 + z2);
      return { x: width / 2 + x1 * radius * scale, y: height * 0.45 - y2 * radius * scale, depth: z2, scale };
    }

    function ring(axis, value) {
      const segments = 48;
      ctx.beginPath();
      for (let i = 0; i <= segments; i += 1) {
        const angle = (i / segments) * Math.PI * 2;
        const point = axis === "y"
          ? project(Math.cos(angle) * value, 0, Math.sin(angle) * value)
          : project(Math.cos(angle) * value, Math.sin(angle) * value, 0);
        if (i === 0) ctx.moveTo(point.x, point.y); else ctx.lineTo(point.x, point.y);
      }
      ctx.stroke();
    }

    function draw() {
      ctx.clearRect(0, 0, width, height);
      const line = cssVar("--line-strong") || "rgba(150,168,226,.3)";
      const faint = cssVar("--line") || "rgba(150,168,226,.16)";

      ctx.lineWidth = 1;
      ctx.strokeStyle = faint;
      ring("y", 1.32);
      ring("z", 1.32);
      ctx.strokeStyle = line;
      ctx.setLineDash([2, 4]);
      ring("y", 0.66);
      ctx.setLineDash([]);

      // axes
      ctx.strokeStyle = faint;
      ctx.beginPath();
      const origin = project(0, 0, 0);
      [[1.35, 0, 0], [0, 1.35, 0], [0, 0, 1.35]].forEach(([x, y, z]) => {
        const tip = project(x, y, z);
        ctx.moveTo(origin.x, origin.y);
        ctx.lineTo(tip.x, tip.y);
      });
      ctx.stroke();

      const total = current.reduce((a, b) => a + b, 0) || 1;
      const ordered = points
        .map((point) => ({ point, screen: project(point.x, point.y, point.z) }))
        .sort((a, b) => b.screen.depth - a.screen.depth);

      for (const { point, screen } of ordered) {
        const weight = current[point.cluster] / total;
        const alpha = 0.22 + 0.6 * weight + (point.cluster === active ? 0.2 : 0);
        ctx.fillStyle = hexToRgba(colors[point.cluster], Math.min(0.95, alpha));
        ctx.beginPath();
        ctx.arc(screen.x, screen.y, point.size * screen.scale, 0, Math.PI * 2);
        ctx.fill();
      }

      const radius = Math.min(width, height) * 0.26;
      LABELS.forEach((name, index) => {
        const weight = current[index] / total;
        const centre = project(centers[index][0], centers[index][1], centers[index][2]);
        const halo = radius * (0.1 + 0.75 * weight);
        const gradient = ctx.createRadialGradient(centre.x, centre.y, 0, centre.x, centre.y, halo);
        gradient.addColorStop(0, hexToRgba(colors[index], 0.1 + 0.5 * weight));
        gradient.addColorStop(1, hexToRgba(colors[index], 0));
        ctx.fillStyle = gradient;
        ctx.beginPath();
        ctx.arc(centre.x, centre.y, halo, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = colors[index];
        ctx.beginPath();
        ctx.arc(centre.x, centre.y, (index === active ? 5.5 : 3.5) * centre.scale, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = cssVar("--ink-2") || "#c8d2f2";
        ctx.font = `${index === active ? 600 : 500} 11px "JetBrains Mono Variable", ui-monospace, monospace`;
        ctx.textAlign = "left";
        ctx.fillText(t().classes[name], centre.x + 9, centre.y + 4);
      });

      if (active >= 0) {
        const target = project(centers[active][0], centers[active][1], centers[active][2]);
        ctx.strokeStyle = hexToRgba(colors[active], 0.75);
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(origin.x, origin.y);
        ctx.lineTo(target.x, target.y);
        ctx.stroke();
        ctx.fillStyle = colors[active];
        ctx.beginPath();
        ctx.arc(origin.x, origin.y, 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.lineWidth = 1;
      }
    }

    function tick() {
      if (!dragging && !reducedMotion) yaw += 0.0028;
      for (let i = 0; i < 6; i += 1) current[i] += (targets[i] - current[i]) * 0.07;
      draw();
      frame = window.requestAnimationFrame(tick);
    }

    function renderLegend() {
      if (!legendHost) return;
      legendHost.replaceChildren(...LABELS.map((name, index) => el("div", {
        class: "field-chip", "data-active": String(index === active),
        style: { "--c": COLORS[name] },
      }, [
        el("i"), el("b", { text: t().classes[name] }),
        el("span", { text: lastProbabilities ? pct(lastProbabilities[name], 1) : "-" }),
      ])));
    }

    function setProbabilities(probabilities, label) {
      if (!probabilities) {
        active = -1;
        lastProbabilities = null;
        targets.fill(1 / 6);
        renderLegend();
        return;
      }
      active = Math.max(0, LABELS.indexOf(label));
      lastProbabilities = probabilities;
      LABELS.forEach((name, index) => { targets[index] = Number(probabilities[name] ?? 0); });
      renderLegend();
    }

    canvas.addEventListener("pointerdown", (event) => {
      dragging = true;
      lastX = event.clientX;
      lastY = event.clientY;
      canvas.setPointerCapture(event.pointerId);
    });
    canvas.addEventListener("pointermove", (event) => {
      if (!dragging) return;
      yaw += (event.clientX - lastX) * 0.008;
      pitch = Math.max(-1.2, Math.min(1.2, pitch + (event.clientY - lastY) * 0.006));
      lastX = event.clientX;
      lastY = event.clientY;
      if (reducedMotion) draw();
    });
    const endDrag = () => { dragging = false; };
    canvas.addEventListener("pointerup", endDrag);
    canvas.addEventListener("pointercancel", endDrag);

    resize();
    renderLegend();
    if (reducedMotion) draw(); else frame = window.requestAnimationFrame(tick);
    window.addEventListener("resize", () => { resize(); if (reducedMotion) draw(); });

    return { setProbabilities, refresh: renderLegend, stop: () => { if (frame) window.cancelAnimationFrame(frame); } };
  }

  /* --------------------------------------------------------------- charts */

  function renderProgression(host) {
    if (!state.research || !host) return;
    const rows = state.research.progression;
    const metric = state.progressionMetric;
    const width = 560, rowH = 44, top = 18, left = 176, right = 28;
    const height = top + rows.length * rowH + 34;
    const values = rows.map((row) => row[metric]);
    const min = Math.floor(Math.min(...values) * 100 - 0.3) / 100;
    const max = Math.ceil(Math.max(...values) * 100 + 0.3) / 100;
    const scale = (value) => left + ((value - min) / (max - min || 1)) * (width - left - right);
    const children = [];

    for (let i = 0; i <= 4; i += 1) {
      const value = min + ((max - min) * i) / 4;
      const x = scale(value);
      children.push(svgEl("line", { class: "grid", x1: x, x2: x, y1: top - 6, y2: height - 26 }));
      children.push(svgEl("text", { class: "num", x, y: height - 10, "text-anchor": "middle" }, pct(value, 1)));
    }

    const path = rows.map((row, index) => `${index === 0 ? "M" : "L"}${scale(row[metric])},${top + index * rowH + rowH / 2}`).join(" ");
    children.push(svgEl("path", { class: "line", d: path, stroke: cssVar("--accent") || "#8b9bff", "stroke-opacity": ".4" }));

    rows.forEach((row, index) => {
      const y = top + index * rowH + rowH / 2;
      const isFinal = row.role === "final";
      children.push(svgEl("text", { class: "label", x: 0, y: y + 4 }, t().stage[row.id] || row.id));
      children.push(svgEl("circle", {
        class: "dot", cx: scale(row[metric]), cy: y, r: isFinal ? 7 : 5,
        fill: isFinal ? cssVar("--ok") || "#34d399" : cssVar("--accent") || "#8b9bff",
      }));
      children.push(svgEl("text", { class: "val", x: scale(row[metric]) + 12, y: y + 4 },
        metric === "accuracy" ? pct(row.accuracy) : fmt(row.macroF1)));
      children.push(svgEl("text", { class: "num", x: width - 2, y: y + 4, "text-anchor": "end", "fill-opacity": ".55" }, `${row.correct}/2000`));
    });

    mount(host, width, height, children);
  }

  function renderClass(host) {
    if (!state.research || !host) return;
    const rows = state.research.final.perClass;
    const metric = state.classMetric;
    const width = 520, rowH = 38, top = 10, left = 96, right = 62;
    const height = top + rows.length * rowH + 8;
    const children = [];
    rows.forEach((row, index) => {
      const y = top + index * rowH;
      const value = row[metric];
      children.push(svgEl("text", { class: "label", x: 0, y: y + 17 }, t().classes[row.emotion]));
      children.push(svgEl("rect", { x: left, y: y + 6, width: width - left - right, height: 14, rx: 7, fill: cssVar("--track") || "rgba(148,163,214,.14)" }));
      children.push(svgEl("rect", { class: "bar", x: left, y: y + 6, width: (width - left - right) * value, height: 14, rx: 7, fill: COLORS[row.emotion] }));
      children.push(svgEl("text", { class: "val", x: width - 2, y: y + 17, "text-anchor": "end" }, pct(value, 1)));
      children.push(svgEl("text", { class: "num", x: left, y: y + 31, "fill-opacity": ".6" }, `${t().support2} ${row.support}`));
    });
    mount(host, width, height, children);
  }

  function lossSeries(key) {
    const data = state.research.training;
    if (key === "e1") {
      return { note: t().lossNote.e1, points: data.e1.updates.map((row) => ({ x: String(row.update), y: row.loss, group: "official" })) };
    }
    if (key === "c6") {
      return { note: t().lossNote.c6, points: data.c6.epochMeans.map((row) => ({ x: `E${row.epoch}`, y: row.loss, group: "official" })) };
    }
    if (key === "e5") {
      return { note: t().lossNote.e5, points: data.e5Reranker.loss.map((value, index) => ({ x: `E${index + 1}`, y: value, group: "official" })) };
    }
    const source = key === "c6_transfer" ? data.c6Transfer : data.seeds[key.replace("seed_", "")];
    const points = [];
    source.forEach((stage) => {
      const values = Array.isArray(stage.loss) ? stage.loss : [stage.loss];
      values.forEach((value, index) => {
        points.push({
          x: stage.stage === "supplement" ? t().lossAxis.supplement : `E${index + 1}`,
          y: value, group: stage.stage,
        });
      });
    });
    return { note: t().lossNote[key], points };
  }

  function renderLoss(host) {
    if (!state.research || !host) return;
    const series = lossSeries(state.lossTab);
    const points = series.points;
    const width = 560, height = 262, left = 52, right = 20, top = 18, bottom = 54;
    const max = Math.max(...points.map((p) => p.y));
    const min = Math.min(...points.map((p) => p.y));
    const lo = Math.max(0, min - (max - min) * 0.12);
    const hi = max + (max - min || 1) * 0.1;
    const stepX = points.length > 1 ? (width - left - right) / (points.length - 1) : 0;
    const scaleY = (value) => top + (1 - (value - lo) / (hi - lo || 1)) * (height - top - bottom);
    const children = [];

    for (let i = 0; i <= 3; i += 1) {
      const value = lo + ((hi - lo) * i) / 3;
      const y = scaleY(value);
      children.push(svgEl("line", { class: "grid", x1: left, x2: width - right, y1: y, y2: y }));
      children.push(svgEl("text", { class: "num", x: left - 8, y: y + 4, "text-anchor": "end" }, fmt(value, 3)));
    }

    const segments = [];
    let currentSegment = [];
    points.forEach((point, index) => {
      if (currentSegment.length && currentSegment[currentSegment.length - 1].group !== point.group) {
        segments.push(currentSegment);
        currentSegment = [];
      }
      currentSegment.push({ ...point, index });
      if (index === points.length - 1) segments.push(currentSegment);
    });

    for (const segment of segments) {
      const color = segment[0].group === "supplement" ? cssVar("--accent-2") || "#5eead4" : cssVar("--accent") || "#8b9bff";
      const d = segment.map((point, i) => `${i === 0 ? "M" : "L"}${left + point.index * stepX},${scaleY(point.y)}`).join(" ");
      children.push(svgEl("path", { class: "line", d, stroke: color }));
      segment.forEach((point) => {
        children.push(svgEl("circle", { class: "dot", cx: left + point.index * stepX, cy: scaleY(point.y), r: 4.5, fill: color }));
      });
    }

    points.forEach((point, index) => {
      children.push(svgEl("text", { class: "num", x: left + index * stepX, y: height - 34, "text-anchor": "middle" }, point.x));
    });
    children.push(svgEl("text", { class: "num", x: 0, y: height - 10, "fill-opacity": ".6" }, series.note));

    const svg = svgEl("svg", { class: "viz", viewBox: `0 0 ${width} ${height}`, role: "img" });
    svg.append(...children);
    const legend = el("div", { class: "viz-legend" }, [
      el("span", { style: { "--c": cssVar("--accent-2") || "#5eead4" } }, [el("i"), t().lossAxis.supplement]),
      el("span", { style: { "--c": cssVar("--accent") || "#8b9bff" } }, [el("i"), t().lossAxis.official]),
    ]);
    host.replaceChildren(svg, legend);
  }

  function renderHeat(host) {
    if (!state.research || !host) return;
    const matrix = state.research.final.confusionMatrix;
    const size = 56, left = 78, top = 32, width = left + size * 6 + 12, height = top + size * 6 + 30;
    const children = [];
    const max = Math.max(...matrix.flat());
    const rowSums = matrix.map((row) => row.reduce((a, b) => a + b, 0));

    LABELS.forEach((name, index) => {
      children.push(svgEl("text", { class: "label", x: left + index * size + size / 2, y: top - 10, "text-anchor": "middle" }, t().classes[name]));
      children.push(svgEl("text", { class: "label", x: left - 10, y: top + index * size + size / 2 + 4, "text-anchor": "end" }, t().classes[name]));
    });

    matrix.forEach((row, r) => {
      row.forEach((value, c) => {
        const intensity = state.heatMode === "row" ? value / (rowSums[r] || 1) : value / max;
        const x = left + c * size, y = top + r * size;
        children.push(svgEl("rect", {
          class: "cell", x: x + 2, y: y + 2, width: size - 4, height: size - 4, rx: 8,
          fill: r === c ? cssVar("--ok") || "#34d399" : cssVar("--accent") || "#8b9bff",
          "fill-opacity": (0.08 + 0.82 * intensity).toFixed(3),
        }));
        children.push(svgEl("text", {
          class: "num", x: x + size / 2, y: y + size / 2 + 4, "text-anchor": "middle",
          fill: intensity > 0.55 ? "#0b1022" : cssVar("--ink") || "#eef2ff", "font-weight": "600",
        }, state.heatMode === "row" ? pct(value / (rowSums[r] || 1), 0) : String(value)));
      });
    });

    children.push(svgEl("text", { class: "num", x: left, y: height - 6, "fill-opacity": ".6" }, `${t().trueLabel} (rows) / ${t().predictedLabel} (columns)`));
    mount(host, width, height, children);
  }

  function renderErrorPairs(host) {
    if (!state.research || !host) return;
    const rows = state.research.errors.pairs.slice(0, 8);
    const width = 520, rowH = 32, top = 8, left = 138, right = 46;
    const height = top + rows.length * rowH + 6;
    const max = Math.max(...rows.map((row) => row.count));
    const children = [];
    rows.forEach((row, index) => {
      const y = top + index * rowH;
      children.push(svgEl("text", { class: "label", x: 0, y: y + 16 }, `${t().classes[row.true]} -> ${t().classes[row.predicted]}`));
      children.push(svgEl("rect", { x: left, y: y + 6, width: width - left - right, height: 12, rx: 6, fill: cssVar("--track") || "rgba(148,163,214,.14)" }));
      children.push(svgEl("rect", { class: "bar", x: left, y: y + 6, width: ((width - left - right) * row.count) / max, height: 12, rx: 6, fill: COLORS[row.predicted] }));
      children.push(svgEl("text", { class: "val", x: width - 2, y: y + 16, "text-anchor": "end" }, String(row.count)));
    });
    mount(host, width, height, children);
  }

  function renderErrorGroups(host) {
    if (!state.research || !host) return;
    const source = state.research.errors[state.errorGroup] || {};
    const rows = Object.entries(source).sort((a, b) => b[1] - a[1]);
    if (!rows.length) { host.replaceChildren(); return; }
    const total = state.research.errors.total;
    const width = 520, rowH = 32, top = 8, left = 190, right = 62;
    const height = top + rows.length * rowH + 6;
    const max = Math.max(...rows.map((row) => row[1]));
    const children = [];
    rows.forEach(([key, count], index) => {
      const y = top + index * rowH;
      const name = state.errorGroup === "category" ? t().category[key] || key : t().support[key] || key;
      children.push(svgEl("text", { class: "label", x: 0, y: y + 16 }, name));
      children.push(svgEl("rect", { x: left, y: y + 6, width: width - left - right, height: 12, rx: 6, fill: cssVar("--track") || "rgba(148,163,214,.14)" }));
      children.push(svgEl("rect", { class: "bar", x: left, y: y + 6, width: ((width - left - right) * count) / max, height: 12, rx: 6, fill: cssVar("--accent") || "#8b9bff" }));
      children.push(svgEl("text", { class: "val", x: width - 2, y: y + 16, "text-anchor": "end" }, `${count} / ${pct(count / total, 0)}`));
    });
    mount(host, width, height, children);
  }

  /* ---------------------------------------------------------- architecture */

  function towerPlates(total, tunedFrom) {
    const indices = [];
    if (tunedFrom === 0) {
      for (let i = 0; i < total; i += 1) indices.push(i);
    } else {
      indices.push(0, 1, 2);
      indices.push(null); // dashed gap marker
      for (let i = tunedFrom; i < total; i += 1) indices.push(i);
    }
    return indices.map((layer, slot) => {
      if (layer === null) return el("div", { class: "plate", "data-gap": "true", style: { "--i": slot } }, [el("span", { text: "..." })]);
      return el("div", {
        class: "plate", "data-tuned": String(layer >= tunedFrom), "data-frozen": String(layer < tunedFrom),
        style: { "--i": slot }, title: `${t().arch.layer} ${layer + 1}`,
      });
    });
  }

  function buildTower(spec) {
    const node = el("div", { class: "tower", style: { "--x": spec.x } });
    if (spec.layers) node.append(...towerPlates(spec.layers, spec.tunedFrom));
    else node.append(el("div", { class: "plate gate-slab", style: { "--i": 0 } }, [el("span", { text: spec.gate })]));
    const cap = el("div", { class: "tower-cap", style: { "--x": spec.x } }, [
      el("strong", { text: spec.title }),
      el("small", { text: spec.sub }),
    ]);
    return [node, cap];
  }

  function renderArchitecture(host) {
    if (!host) return;
    const copy = t().arch;
    const weights = state.research ? state.research.fusion.seedWeights : [0.403, 0.3238, 0.2732];
    const c6Weight = state.research ? state.research.fusion.c6Weight : 0.1561;
    const seeds = [13, 42, 2026];

    const stage = el("div", { class: "towers", id: "arch-stage" }, [
      ...buildTower({ x: -2.9, title: copy.base, sub: copy.baseSub, layers: 12, tunedFrom: 0 }),
      ...buildTower({ x: -1.0, title: copy.transfer, sub: copy.transferSub, layers: 24, tunedFrom: 16 }),
      ...buildTower({ x: 1.0, title: copy.reranker, sub: copy.rerankerSub, layers: 12, tunedFrom: 10 }),
      ...buildTower({ x: 2.9, title: copy.fuse, sub: copy.fuseSub, layers: 0, gate: "pool + gate" }),
    ]);

    const applyUnit = () => {
      const width = stage.clientWidth || 760;
      stage.style.setProperty("--u", String(Math.max(0.5, Math.min(1.1, width / 760))));
    };
    applyUnit();
    window.addEventListener("resize", applyUnit);

    let rot = -34, tilt = 62, dragging = false, lastX = 0, lastY = 0;
    stage.addEventListener("pointerdown", (event) => {
      dragging = true; lastX = event.clientX; lastY = event.clientY;
      stage.setPointerCapture(event.pointerId);
    });
    stage.addEventListener("pointermove", (event) => {
      if (!dragging) return;
      rot += (event.clientX - lastX) * 0.35;
      tilt = Math.max(28, Math.min(84, tilt - (event.clientY - lastY) * 0.3));
      lastX = event.clientX; lastY = event.clientY;
      stage.style.setProperty("--rot", `${rot}deg`);
      stage.style.setProperty("--tilt", `${tilt}deg`);
    });
    const endDrag = () => { dragging = false; };
    stage.addEventListener("pointerup", endDrag);
    stage.addEventListener("pointercancel", endDrag);

    host.replaceChildren(
      stage,
      el("div", { class: "arch-legend" }, [
        el("span", null, [el("i", { "data-tuned": "true" }), copy.tuned]),
        el("span", null, [el("i"), copy.frozen]),
        el("span", { class: "mono", text: `C6 ${t().pipe.weight} ${pct(c6Weight, 2)}` }),
      ]),
      el("div", { class: "arch-pool" }, [
        el("h4", { text: copy.poolTitle }),
        el("p", { text: copy.poolCopy }),
        ...weights.map((weight, index) => el("div", null, [
          el("b", { text: `${copy.base} / ${seeds[index]}` }),
          el("span", { text: `${pct(weight, 2)} ${t().pipe.weight}` }),
        ])),
      ]),
    );
  }

  /* -------------------------------------------------------------- pipeline */

  function probBars(probabilities, limit = 3) {
    const rows = Object.entries(probabilities).sort((a, b) => b[1] - a[1]).slice(0, limit);
    return el("div", { class: "branch-bars" }, rows.map(([name, value]) => el("div", { class: "branch-bar", style: { "--c": COLORS[name] } }, [
      el("span", { text: t().classes[name] || name }),
      el("span", null, [el("i", { style: { "--w": `${(value * 100).toFixed(1)}%` } })]),
      el("b", { text: pct(value, 1) }),
    ])));
  }

  function branchCard(label, sub, probabilities, weight) {
    return el("div", { class: "branch", style: { "--tone": COLORS[label] || "var(--ink)" } }, [
      el("div", { class: "branch-top" }, [el("span", { text: sub }), el("b", { text: weight })]),
      el("div", { class: "branch-label", text: t().classes[label] || label }),
      probBars(probabilities),
    ]);
  }

  function stage(number, title, copy, children) {
    return el("div", { class: "pipe-stage" }, [
      el("h4", null, [el("span", { class: "n", text: String(number) }), title]),
      el("p", { text: copy }),
      ...[].concat(children || []),
    ]);
  }

  function arrow() {
    return el("div", { class: "pipe-arrow" }, [svgEl("svg", {
      viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "2",
      "stroke-linecap": "round", "stroke-linejoin": "round",
    }, [svgEl("path", { d: "M12 5v14M6 13l6 6 6-6" })])]);
  }

  function buildTableRows(trace) {
    const rows = [];
    const add = (name, label, probabilities, weight) => {
      rows.push(el("tr", null, [
        el("td", null, [el("div", { class: "name", text: name })]),
        el("td", { text: t().classes[label] || label }),
        el("td", { class: "num", text: pct(probabilities[label]) }),
        el("td", { class: "num", text: weight }),
      ]));
    };
    if (trace.kind === "extension") {
      trace.members.forEach((member) => add(`RoBERTa-base / seed ${member.seed}`, member.label, member.probabilities, pct(member.weight, 2)));
      add(t().pipe.pool, trace.pool.label, trace.pool.probabilities, "100%");
      add(t().pipe.transfer, trace.c6Transfer.label, trace.c6Transfer.probabilities, pct(trace.c6Transfer.weight, 2));
      add(t().pipe.fused, trace.fused.label, trace.fused.probabilities, "-");
      add(t().pipe.final, trace.final.label, trace.final.probabilities, "-");
    } else {
      trace.stages.forEach((row) => add(row.name, row.label, row.probabilities, "-"));
    }
    return rows;
  }

  function renderPipeline(host) {
    if (!host) return;
    const copy = t().pipe;
    const trace = state.trace;
    if (!trace) {
      host.replaceChildren(el("div", { class: "pipe-empty" }, [el("p", { text: copy.empty })]));
      return;
    }

    if (state.pipelineView === "table") {
      host.replaceChildren(el("div", { class: "table-wrap" }, [el("table", null, [
        el("thead", null, [el("tr", null, [
          el("th", { text: copy.table }), el("th", { text: copy.topLabel }),
          el("th", { text: "P(top)" }), el("th", { text: copy.weight }),
        ])]),
        el("tbody", null, buildTableRows(trace)),
      ])]));
      return;
    }

    if (trace.kind !== "extension") {
      const first = trace.stages[0];
      host.replaceChildren(stage(1, copy.single, copy.singleCopy, [
        branchCard(first.label, first.name, first.probabilities, "-"),
      ]));
      return;
    }

    const gatePairs = [["joy", "love"], ["joy", "surprise"], ["fear", "surprise"]];
    const topTwo = trace.topTwo;
    const gateCells = el("div", { class: "gate" }, gatePairs.map(([a, b]) => {
      const on = (topTwo[0] === a && topTwo[1] === b) || (topTwo[0] === b && topTwo[1] === a);
      return el("div", { class: "gate-cell", "data-on": String(on) }, [
        el("b", { text: `${t().classes[a]} / ${t().classes[b]}` }),
        el("span", { text: on ? copy.eligible : copy.notEligible }),
      ]);
    }));

    const verdict = trace.pairEligible
      ? el("div", { class: "gate-verdict", "data-decision": trace.decision }, [
          el("div", null, [el("span", { text: `${copy.evidence}: ` }), el("b", { text: fmt(trace.evidence, 3) })]),
          el("div", null, [el("span", { text: `${copy.threshold}: ` }), el("b", { text: fmt(trace.threshold, 2) })]),
          el("div", null, [el("span", { text: `${copy.gap}: ` }), el("b", { text: fmt(trace.baseLogGap, 3) })]),
          el("div", { style: { marginTop: "6px", fontWeight: "650" }, text: trace.decision === "switched" ? copy.switched : copy.kept }),
        ])
      : el("div", { class: "gate-verdict" }, [el("div", { text: copy.notRun })]);

    host.replaceChildren(
      stage(1, copy.branches, copy.branchesCopy, [
        el("div", { class: "branch-grid" }, trace.members.map((member) => branchCard(
          member.label, `${copy.seed} ${member.seed}`, member.probabilities, pct(member.weight, 2),
        ))),
      ]),
      arrow(),
      stage(2, copy.pool, copy.poolCopy, [branchCard(trace.pool.label, copy.topLabel, trace.pool.probabilities, "100%")]),
      arrow(),
      stage(3, copy.transfer, copy.transferCopy, [branchCard(trace.c6Transfer.label, copy.topLabel, trace.c6Transfer.probabilities, pct(trace.c6Transfer.weight, 2))]),
      arrow(),
      stage(4, copy.fused, copy.fusedCopy, [branchCard(trace.fused.label, copy.topLabel, trace.fused.probabilities, "-")]),
      arrow(),
      stage(5, copy.gate, copy.gateCopy, [gateCells, verdict]),
      arrow(),
      stage(6, copy.final, `${t().classes[trace.final.label]} / ${pct(trace.final.probabilities[trace.final.label])}`, [
        branchCard(trace.final.label, copy.topLabel, trace.final.probabilities, "-"),
      ]),
    );
  }

  function buildLossTabs() {
    const host = byId("loss-tabs");
    if (!host || !state.research) return;
    const keys = ["e1", "c6", "seed_13", "seed_42", "seed_2026", "c6_transfer", "e5"];
    host.replaceChildren(...keys.map((key) => {
      const button = el("button", { type: "button", "aria-pressed": String(key === state.lossTab), text: t().lossTab[key] });
      button.addEventListener("click", () => {
        host.querySelectorAll("button").forEach((node) => node.setAttribute("aria-pressed", "false"));
        button.setAttribute("aria-pressed", "true");
        state.lossTab = key;
        renderLoss(byId("viz-loss"));
      });
      return button;
    }));
  }

  function renderAll() {
    renderProgression(byId("viz-progression"));
    renderClass(byId("viz-class"));
    renderLoss(byId("viz-loss"));
    renderHeat(byId("viz-heat"));
    renderErrorPairs(byId("viz-errors"));
    renderErrorGroups(byId("viz-cats"));
    renderArchitecture(byId("arch-body"));
    renderPipeline(byId("pipeline-body"));
    buildLossTabs();
  }

  window.ECViz = {
    LABELS,
    COLORS,
    setLanguage(lang) { state.lang = lang === "zh" ? "zh" : "en"; },
    setResearch(data) { state.research = data; },
    setTrace(trace) { state.trace = trace; },
    setProgressionMetric(metric) { state.progressionMetric = metric; renderProgression(byId("viz-progression")); },
    setClassMetric(metric) { state.classMetric = metric; renderClass(byId("viz-class")); },
    setHeatMode(mode) { state.heatMode = mode; renderHeat(byId("viz-heat")); },
    setErrorGroup(group) { state.errorGroup = group; renderErrorGroups(byId("viz-cats")); },
    setPipelineView(view) { state.pipelineView = view; renderPipeline(byId("pipeline-body")); },
    renderAll,
    renderArchitecture() { renderArchitecture(byId("arch-body")); },
    renderPipeline() { renderPipeline(byId("pipeline-body")); },
    createField,
  };
})();

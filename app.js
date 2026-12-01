// Prompt Engineering Lab: AI and Math
// Runs a small language model in the browser with WebLLM (WebGPU).
// Nothing typed on this page is sent to a server: prompts go only to the model on this computer.

// WebLLM, pinned to an exact version so the page behaves the same every time.
// (Same file that https://esm.run/@mlc-ai/web-llm@0.2.89 redirects to.)
const WEBLLM_URL = "https://cdn.jsdelivr.net/npm/@mlc-ai/web-llm@0.2.89/+esm";

// Formatting for the model's answers: Markdown (headings, bold, lists) and LaTeX math.
// If these fail to load, answers are shown as plain text.
const MARKED_URL = "https://cdn.jsdelivr.net/npm/marked@18.2.0/+esm";
const KATEX_URL = "https://cdn.jsdelivr.net/npm/katex@0.19.1/+esm";

// Models offered in the dropdown. IDs come from WebLLM 0.2.89's prebuiltAppConfig.
// The q4f32_1 builds are used because they do not need the "shader-f16" GPU feature,
// so they run on more laptops, and they are the builds that were tested (see TESTING.md).
// downloadMB: weights + tokenizer + compiled GPU code, measured from the model files.
// defaultSystem: the system prompt the model uses when the System prompt box is empty
// (from each model's mlc-chat-config.json).
const MODELS = [
  {
    id: "Qwen3-0.6B-q4f32_1-MLC",
    label: "Qwen3 0.6B",
    downloadMB: 360,
    defaultSystem: "You are a helpful assistant.",
    disableThinking: true,
  },
  {
    id: "Qwen3-1.7B-q4f32_1-MLC",
    label: "Qwen3 1.7B (larger)",
    downloadMB: 990,
    defaultSystem: "You are a helpful assistant.",
    disableThinking: true,
  },
  {
    id: "Qwen2.5-1.5B-Instruct-q4f32_1-MLC",
    label: "Qwen2.5 1.5B (older model)",
    downloadMB: 885,
    defaultSystem: "You are a helpful assistant.",
  },
];
const DEFAULT_MODEL_ID = "Qwen3-0.6B-q4f32_1-MLC";

// Locked generation settings, so the same prompt gives the same answer.
// max_tokens: the models have a 4096-token context window (prompt + answer); if a long
// conversation fills it first, WebLLM simply stops the answer there.
const GEN_SETTINGS = { temperature: 0, top_p: 1, seed: 42, max_tokens: 2048 };

// Settings sent with every request for a given model. Qwen3 models "think" at length before
// answering unless thinking is turned off, which would use up the token limit.
function requestOptions(model) {
  const options = { ...GEN_SETTINGS };
  if (model.disableThinking ?? /^Qwen3/i.test(model.id)) options.extra_body = { enable_thinking: false };
  return options;
}

const PROBLEM =
  "A patch of lily pads on a lake grows steadily, tripling its area every 24 hours. " +
  "It covers the entire lake after exactly 48 days. After how many days did it cover half of the lake?";

const PRESETS = {
  plain: PROBLEM,
  think:
    PROBLEM +
    "\n\nBefore answering, restate what the problem tells you. Write an equation for the fraction of the lake " +
    "covered after t days, then solve it. Do not assume the answer is one day before.",
  fewshot:
    "Example 1: A patch doubles in area every 24 hours, growing steadily, and covers a lake after exactly 20 days. " +
    "When did it cover one third of the lake?\n" +
    "Solution: coverage after t days is 2^(t−20). Set 2^(t−20) = 1/3, so t = 20 − log₂3 ≈ 20 − 1.585 = 18.42 days.\n\n" +
    "Example 2: A patch quadruples in area every 24 hours, growing steadily, and covers a pond after exactly 10 days. " +
    "When did it cover half of the pond?\n" +
    "Solution: coverage after t days is 4^(t−10). Set 4^(t−10) = 1/2, so t = 10 − log₄2 = 10 − 0.5 = 9.50 days.\n\n" +
    "Now solve this one the same way, briefly:\n" +
    PROBLEM,
};

const NO_WEBGPU_HTML =
  "This computer/browser can't run the model. Use Chrome or Edge (recent version), or use " +
  '<a href="https://duck.ai" target="_blank" rel="noopener">https://duck.ai</a> with the Mistral Small model instead.';

// ---------------------------------------------------------------------------

const $ = (id) => document.getElementById(id);

const els = {
  gpuStatus: $("gpu-status"),
  setupControls: $("setup-controls"),
  modelSelect: $("model-select"),
  loadBtn: $("load-btn"),
  modelNote: $("model-note"),
  progressWrap: $("progress-wrap"),
  progress: $("load-progress"),
  percent: $("load-percent"),
  loadText: $("load-text"),
  settingsValues: $("settings-values"),
  problemText: $("problem-text"),
  revealBtn: $("reveal-btn"),
  answerBox: $("answer-box"),
  systemInput: $("system-input"),
  promptInput: $("prompt-input"),
  sendBtn: $("send-btn"),
  stopBtn: $("stop-btn"),
  historyToggle: $("history-toggle"),
  clearBtn: $("clear-btn"),
  sendHint: $("send-hint"),
  responseArea: $("response-area"),
  compareA: $("compare-a"),
  compareB: $("compare-b"),
  compareOutA: $("compare-out-a"),
  compareOutB: $("compare-out-b"),
  compareBtn: $("compare-btn"),
  compareStopBtn: $("compare-stop-btn"),
};

let webllm = null; // the WebLLM module, once imported
let engine = null; // MLCEngine instance
let loadedModelId = null;
let busy = false; // true while loading or generating
let stopRequested = false;
let chatHistory = []; // [{role, content}] for "Keep conversation history"
let lastExchange = null; // most recent [user, assistant] pair
let formatter = null; // { md, katex } once the formatting libraries have loaded
let availableModels = MODELS; // MODELS that exist in this WebLLM version, plus any ?model= addition

// ---------------------------------------------------------------------------
// Startup

init();

async function init() {
  els.problemText.textContent = PROBLEM;
  els.settingsValues.textContent =
    `temperature ${GEN_SETTINGS.temperature} · top_p ${GEN_SETTINGS.top_p} · ` +
    `seed ${GEN_SETTINGS.seed} · max_tokens ${GEN_SETTINGS.max_tokens}`;
  els.compareA.value = PRESETS.plain;
  els.compareB.value = PRESETS.fewshot;
  wireEvents();

  // 1. WebGPU check. Nothing is downloaded if this fails.
  const gpu = await checkWebGPU();
  if (!gpu.ok) {
    setStatus("error", NO_WEBGPU_HTML);
    setState("no-webgpu");
    els.sendHint.textContent = "This browser can't run the model (see the message at the top).";
    return;
  }

  loadFormatter(); // in the background; not needed until the first answer

  // 2. Load the WebLLM library (about 6 MB of JavaScript; this is not the model).
  try {
    webllm = await import(WEBLLM_URL);
  } catch (err) {
    console.error(err);
    setStatus(
      "error",
      "Couldn't load the WebLLM library from cdn.jsdelivr.net. The network may be blocking it. " +
        'Try another network, or use <a href="https://duck.ai" target="_blank" rel="noopener">https://duck.ai</a> ' +
        "with the Mistral Small model instead."
    );
    setState("error");
    return;
  }

  populateModels();
  if (gpu.fallback) {
    setStatus(
      "warn",
      "WebGPU is available, but only as a slow software fallback (no graphics card was found). " +
        "The model may take minutes per answer. A recent Chrome or Edge on a laptop with a GPU works best."
    );
  } else {
    setStatus("ok", "This browser can run the model. Choose a model and click <strong>Load model</strong>.");
  }
  els.setupControls.hidden = false;
  setState("ready");
  refreshModelNote();
  refreshButtons();
}

async function checkWebGPU() {
  if (!("gpu" in navigator) || !navigator.gpu) return { ok: false };
  try {
    const adapter = await navigator.gpu.requestAdapter({ powerPreference: "high-performance" });
    if (!adapter) return { ok: false };
    const fallback = Boolean(adapter.isFallbackAdapter || (adapter.info && adapter.info.isFallbackAdapter));
    return { ok: true, fallback };
  } catch (err) {
    console.error(err);
    return { ok: false };
  }
}

function populateModels() {
  const available = new Set(webllm.prebuiltAppConfig.model_list.map((m) => m.model_id));
  const models = MODELS.filter((m) => {
    if (!available.has(m.id)) console.warn(`Model ${m.id} is not in this WebLLM version's model list; skipping.`);
    return available.has(m.id);
  });

  // Optional: ?model=<WebLLM model id> adds any other prebuilt model, for experimenting.
  const requested = new URLSearchParams(location.search).get("model");
  if (requested && !models.some((m) => m.id === requested) && available.has(requested)) {
    models.push({ id: requested, label: `${requested} (from link)`, downloadMB: null, defaultSystem: null });
  }

  els.modelSelect.innerHTML = "";
  for (const m of models) {
    const opt = document.createElement("option");
    opt.value = m.id;
    opt.textContent = m.downloadMB ? `${m.label}  (~${formatSize(m.downloadMB)})` : m.label;
    els.modelSelect.appendChild(opt);
  }
  const preferred = [requested, DEFAULT_MODEL_ID].find((id) => id && models.some((m) => m.id === id));
  if (preferred) els.modelSelect.value = preferred;
  availableModels = models;
}

function modelInfo(id) {
  return availableModels.find((m) => m.id === id) || { id, label: id, downloadMB: null, defaultSystem: null };
}

function refreshSystemPlaceholder() {
  const m = modelInfo(loadedModelId || els.modelSelect.value);
  els.systemInput.placeholder = m.defaultSystem
    ? `Empty = this model's built-in system prompt: "${m.defaultSystem}"`
    : "Empty = the model's built-in system prompt, if it has one.";
}

async function refreshModelNote() {
  refreshSystemPlaceholder();
  const m = modelInfo(els.modelSelect.value);
  const sizeText = m.downloadMB ? `Download: about ${formatSize(m.downloadMB)}.` : "Download size: unknown.";
  els.modelNote.textContent = `${sizeText} It downloads only once; after that it's cached in this browser.`;
  try {
    const cached = await webllm.hasModelInCache(m.id);
    if (cached && els.modelSelect.value === m.id) {
      els.modelNote.textContent = "Already downloaded on this computer: it will load from the cache (no download).";
    }
  } catch {
    /* cache check is best-effort */
  }
}

function formatSize(mb) {
  return mb >= 1000 ? `${(mb / 1000).toFixed(1)} GB` : `${Math.round(mb)} MB`;
}

// ---------------------------------------------------------------------------
// Events

function wireEvents() {
  els.loadBtn.addEventListener("click", loadModel);
  els.modelSelect.addEventListener("change", () => {
    refreshModelNote();
    refreshButtons();
  });

  els.revealBtn.addEventListener("click", () => {
    const show = els.answerBox.hidden;
    els.answerBox.hidden = !show;
    els.revealBtn.textContent = show ? "Hide correct answer" : "Reveal correct answer";
    els.revealBtn.setAttribute("aria-expanded", String(show));
  });

  for (const btn of document.querySelectorAll("button.preset")) {
    btn.addEventListener("click", () => {
      els.promptInput.value = PRESETS[btn.dataset.preset];
      els.promptInput.focus();
    });
  }

  for (const sel of document.querySelectorAll("select.compare-preset")) {
    sel.addEventListener("change", () => {
      if (sel.value) $(sel.dataset.target).value = PRESETS[sel.value];
      sel.value = "";
    });
  }

  els.sendBtn.addEventListener("click", send);
  els.promptInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      if (!els.sendBtn.disabled) send();
    }
  });
  els.stopBtn.addEventListener("click", stopGenerating);
  els.compareStopBtn.addEventListener("click", stopGenerating);

  els.historyToggle.addEventListener("change", () => {
    if (els.historyToggle.checked) {
      // Continue from what is currently on screen.
      chatHistory = lastExchange ? [...lastExchange] : [];
    } else {
      chatHistory = [];
    }
    els.clearBtn.hidden = !els.historyToggle.checked;
  });
  els.clearBtn.addEventListener("click", () => {
    chatHistory = [];
    lastExchange = null;
    resetResponseArea();
  });

  els.compareBtn.addEventListener("click", runCompare);
}

// ---------------------------------------------------------------------------
// Loading

async function loadModel() {
  if (busy || !webllm) return;
  const modelId = els.modelSelect.value;
  busy = true;
  setState("loading");
  refreshButtons();
  els.progressWrap.hidden = false;
  setProgress(0, "Starting…");

  try {
    if (!engine) {
      engine = new webllm.MLCEngine({
        initProgressCallback: (report) => setProgress(report.progress, report.text),
      });
    }
    await engine.reload(modelId);
    loadedModelId = modelId;
    chatHistory = [];
    lastExchange = null;
    setProgress(1, `Ready: ${modelInfo(modelId).label}. It is now cached in this browser.`);
    setStatus("ok", `Model loaded: <strong>${escapeHtml(modelInfo(modelId).label)}</strong>. Scroll down to try a prompt.`);
    setState("loaded");
  } catch (err) {
    console.error(err);
    loadedModelId = null;
    setStatus(
      "error",
      `The model failed to load: ${escapeHtml(errorMessage(err))}<br>` +
        "Try a smaller model, close other tabs, or reload the page. Backup plan: " +
        '<a href="https://duck.ai" target="_blank" rel="noopener">https://duck.ai</a> with the Mistral Small model.'
    );
    setState("error");
  } finally {
    busy = false;
    refreshButtons();
    refreshModelNote();
  }
}

function setProgress(fraction, text) {
  const pct = Math.max(0, Math.min(100, Math.round((fraction || 0) * 100)));
  els.progress.value = pct;
  els.percent.textContent = `${pct}%`;
  if (text) els.loadText.textContent = text;
}

// ---------------------------------------------------------------------------
// Generation

/** Streams one chat completion into `textEl`. Returns {text, usage, finishReason}. */
async function generate(messages, textEl) {
  const stream = await engine.chat.completions.create({
    messages,
    stream: true,
    stream_options: { include_usage: true },
    ...requestOptions(modelInfo(loadedModelId)),
  });

  let text = "";
  let usage = null;
  let finishReason = null;
  let renderPending = false;
  textEl.classList.remove("waiting");
  textEl.textContent = "";
  for await (const chunk of stream) {
    const choice = chunk.choices && chunk.choices[0];
    const delta = choice && choice.delta && choice.delta.content;
    if (delta) {
      text += delta;
      if (!renderPending) {
        // Re-render at most once per frame while the answer streams in.
        renderPending = true;
        requestAnimationFrame(() => {
          renderPending = false;
          renderAnswer(textEl, withoutEmptyThinkBlock(text));
          keepScrolledToBottom(textEl.closest(".response-area"));
        });
      }
    }
    if (choice && choice.finish_reason) finishReason = choice.finish_reason;
    if (chunk.usage) usage = chunk.usage;
  }
  const finalText = withoutEmptyThinkBlock(text);
  renderAnswer(textEl, finalText);
  return { text: finalText, usage, finishReason };
}

// With thinking turned off, Qwen3 answers start with an empty "<think></think>" block. Hide it.
function withoutEmptyThinkBlock(text) {
  if ("<think>\n\n</think>\n\n".startsWith(text)) return ""; // block still arriving
  return text.replace(/^\s*<think>\s*<\/think>\s*/, "");
}

// ---------------------------------------------------------------------------
// Answer formatting (Markdown + math)

async function loadFormatter() {
  try {
    const [markedModule, katexModule] = await Promise.all([import(MARKED_URL), import(KATEX_URL)]);
    const md = new markedModule.Marked({ gfm: true, breaks: true });
    // Never turn model output into live HTML: raw HTML, links and images are shown as text.
    md.use({
      renderer: {
        html: ({ text }) => escapeHtml(text),
        link({ tokens }) {
          return this.parser.parseInline(tokens);
        },
        image: ({ text }) => escapeHtml(text),
      },
    });
    formatter = { md, katex: katexModule.default };
  } catch (err) {
    console.warn("Answer formatting unavailable; showing plain text.", err);
  }
}

// $$…$$ and \[…\] are display math; \(…\) and $…$ are inline math.
const MATH_RE = /\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)|\$([^\n$]+?)\$/g;

/** Shows `text` in `el`, formatted if the libraries loaded, as plain text otherwise. */
function renderAnswer(el, text) {
  if (!formatter) {
    el.classList.remove("formatted");
    el.textContent = text;
    return;
  }
  try {
    el.innerHTML = formatAnswer(text);
    el.classList.add("formatted");
  } catch (err) {
    console.warn(err);
    el.classList.remove("formatted");
    el.textContent = text;
  }
}

function formatAnswer(text) {
  // Take the math out first so the Markdown parser can't change it, then put it back rendered.
  const math = [];
  const withPlaceholders = text.replace(MATH_RE, (match, display1, display2, inline1, inline2) => {
    const display = display1 !== undefined || display2 !== undefined;
    const tex = display1 ?? display2 ?? inline1 ?? inline2;
    math.push(formatter.katex.renderToString(tex.trim(), { displayMode: display, throwOnError: false }));
    return `@@MATH${math.length - 1}@@`;
  });
  const html = formatter.md.parse(withPlaceholders);
  return html.replace(/@@MATH(\d+)@@/g, (match, i) => math[Number(i)]);
}

function buildMessages(userText, withHistory) {
  const messages = [];
  const system = els.systemInput.value.trim();
  if (system) messages.push({ role: "system", content: system });
  if (withHistory) messages.push(...chatHistory);
  messages.push({ role: "user", content: userText });
  return messages;
}

async function send() {
  const userText = els.promptInput.value.trim();
  if (!userText || busy || !engine || !loadedModelId) return;
  const keepHistory = els.historyToggle.checked;

  busy = true;
  stopRequested = false;
  setState("busy");
  refreshButtons();

  if (!keepHistory) {
    resetResponseArea();
    chatHistory = [];
  } else {
    const placeholder = els.responseArea.querySelector(".placeholder");
    if (placeholder) placeholder.remove();
  }

  const turn = appendTurn(els.responseArea, userText);
  try {
    // A fresh conversation for every send (unless history is on), so each test is independent.
    if (!keepHistory) await engine.resetChat();
    const messages = buildMessages(userText, keepHistory);
    const result = await generate(messages, turn.modelText);
    finishTurn(turn, result);
    lastExchange = [
      { role: "user", content: userText },
      { role: "assistant", content: result.text },
    ];
    if (keepHistory) chatHistory.push(...lastExchange);
  } catch (err) {
    console.error(err);
    turn.modelText.classList.remove("waiting");
    showTurnError(turn, err);
  } finally {
    busy = false;
    setState("loaded");
    refreshButtons();
  }
}

async function runCompare() {
  if (busy || !engine || !loadedModelId) return;
  const jobs = [
    { text: els.compareA.value.trim(), out: els.compareOutA },
    { text: els.compareB.value.trim(), out: els.compareOutB },
  ];
  for (const job of jobs) job.out.innerHTML = "";

  busy = true;
  stopRequested = false;
  setState("busy");
  refreshButtons();

  try {
    // One after the other (not at the same time) to keep memory use low.
    for (const job of jobs) {
      if (!job.text) {
        job.out.innerHTML = '<p class="placeholder">(empty prompt)</p>';
        continue;
      }
      if (stopRequested) {
        job.out.innerHTML = '<p class="placeholder">(stopped)</p>';
        continue;
      }
      const turn = appendTurn(job.out, null);
      try {
        await engine.resetChat();
        const result = await generate(buildMessages(job.text, false), turn.modelText);
        finishTurn(turn, result);
      } catch (err) {
        console.error(err);
        turn.modelText.classList.remove("waiting");
        showTurnError(turn, err);
        break;
      }
    }
  } finally {
    busy = false;
    setState("loaded");
    refreshButtons();
  }
}

async function stopGenerating() {
  stopRequested = true;
  if (engine) {
    try {
      await engine.interruptGenerate();
    } catch (err) {
      console.error(err);
    }
  }
}

// ---------------------------------------------------------------------------
// Rendering helpers

function resetResponseArea() {
  els.responseArea.innerHTML = '<p class="placeholder">The model\'s answer will appear here.</p>';
}

/** Adds a turn (optional user prompt + model answer) to a response container. */
function appendTurn(container, userText) {
  const placeholder = container.querySelector(".placeholder");
  if (placeholder) placeholder.remove();

  const turn = document.createElement("div");
  turn.className = "turn";

  if (userText !== null) {
    const user = document.createElement("div");
    user.className = "turn-user";
    user.innerHTML = '<span class="turn-label">You</span>';
    const p = document.createElement("p");
    p.className = "turn-text";
    p.textContent = userText;
    user.appendChild(p);
    turn.appendChild(user);
  }

  const model = document.createElement("div");
  model.className = "turn-model";
  const label = document.createElement("span");
  label.className = "turn-label";
  label.textContent = `Model (${modelInfo(loadedModelId).label})`;
  const modelText = document.createElement("p");
  modelText.className = "turn-text waiting";
  modelText.textContent = "Generating…";
  model.append(label, modelText);
  turn.appendChild(model);

  container.appendChild(turn);
  keepScrolledToBottom(container, true);
  return { el: turn, modelText };
}

function finishTurn(turn, { text, usage, finishReason }) {
  if (!text) turn.modelText.textContent = "(no answer)";
  turn.modelText.dataset.done = "true";
  turn.modelText.dataset.finishReason = finishReason || "";

  const parts = [];
  if (usage) {
    parts.push(`${usage.completion_tokens} tokens`);
    const speed = usage.extra && usage.extra.decode_tokens_per_s;
    if (speed) parts.push(`${speed.toFixed(1)} tokens/s`);
  }
  if (finishReason === "length") {
    const hitMaxTokens = !usage || usage.completion_tokens >= GEN_SETTINGS.max_tokens;
    parts.push(
      hitMaxTokens
        ? `stopped at the ${GEN_SETTINGS.max_tokens}-token limit`
        : "stopped: the conversation is too long for the model (start a new conversation)"
    );
  }
  if (finishReason === "abort") parts.push("stopped");
  if (parts.length) {
    const stats = document.createElement("p");
    stats.className = "turn-stats";
    stats.textContent = parts.join(" · ");
    turn.el.appendChild(stats);
  }
}

function showTurnError(turn, err) {
  turn.modelText.dataset.done = "true";
  turn.modelText.dataset.finishReason = "error";
  const p = document.createElement("p");
  p.className = "turn-stats turn-error";
  p.textContent =
    `Error: ${errorMessage(err)}. If this keeps happening, reload the page and load the model again ` +
    "(it will come from the cache).";
  turn.el.appendChild(p);
}

function keepScrolledToBottom(container, force = false) {
  if (!container) return;
  const nearBottom = container.scrollHeight - container.scrollTop - container.clientHeight < 80;
  if (force || nearBottom) container.scrollTop = container.scrollHeight;
}

function refreshButtons() {
  const ready = Boolean(engine && loadedModelId);
  const selectedLoaded = loadedModelId === els.modelSelect.value;

  els.loadBtn.disabled = busy || !webllm || selectedLoaded;
  els.loadBtn.textContent = selectedLoaded ? "Loaded ✓" : loadedModelId ? "Switch to this model" : "Load model";
  els.modelSelect.disabled = busy;

  const generating = busy && document.body.dataset.state === "busy";
  els.sendBtn.disabled = busy || !ready;
  els.compareBtn.disabled = busy || !ready;
  els.stopBtn.hidden = !generating;
  els.compareStopBtn.hidden = !generating;

  if (!ready) {
    els.sendHint.textContent =
      document.body.dataset.state === "no-webgpu"
        ? "This browser can't run the model (see the message at the top)."
        : "Load the model first (section 1).";
  } else if (!selectedLoaded) {
    els.sendHint.textContent = `Answers come from ${modelInfo(loadedModelId).label}. Click "Switch to this model" to use the one selected above.`;
  } else {
    els.sendHint.textContent = "Tip: Ctrl+Enter (⌘+Enter on Mac) also sends.";
  }
}

// `html` is always a fixed string from this file or contains only escaped values.
function setStatus(kind, html) {
  els.gpuStatus.className = `status ${kind}`;
  els.gpuStatus.innerHTML = html;
}

function setState(state) {
  document.body.dataset.state = state;
}

function errorMessage(err) {
  if (!err) return "unknown error";
  return String(err.message || err).slice(0, 400);
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

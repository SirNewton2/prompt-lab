// Runs the page's preset prompts through WebLLM outside the browser, using Deno's WebGPU.
// It uses the same WebLLM version, model files, messages and generation settings as app.js
// (the prompts and settings are read from app.js itself). Used to produce TESTING.md when no
// real GPU was available: Deno's WebGPU can run on Mesa's software Vulkan driver (lavapipe),
// which is much faster than Chrome's software fallback.
//
// Usage (Deno 2):
//   deno run --unstable-webgpu --unsafe-proto -A --location http://localhost/ tests/run-deno.ts --model Qwen2.5-1.5B-Instruct-q4f32_1-MLC \
//     --prompts plain:5,think:3,fewshot:3 [--custom prompts.json] [--out results.jsonl]
// Without a GPU on Linux: install mesa-vulkan-drivers and set
//   VK_ICD_FILENAMES=/usr/share/vulkan/icd.d/lvp_icd.json

import { parseArgs } from "node:util";

const { values: args } = parseArgs({
  options: {
    model: { type: "string" },
    prompts: { type: "string", default: "plain:5,think:3,fewshot:3" },
    custom: { type: "string" },
    "custom-runs": { type: "string", default: "1" },
    system: { type: "string", default: "" },
    out: { type: "string", default: "tests/results.jsonl" },
    webllm: { type: "string" },
  },
});

const appSource = await Deno.readTextFile(new URL("../app.js", import.meta.url));
const pick = (start: string, end: string) => {
  const i = appSource.indexOf(start);
  const j = appSource.indexOf(end, i);
  if (i < 0 || j < 0) throw new Error(`Could not find ${start} in app.js`);
  return appSource.slice(i, j + end.length);
};
const { WEBLLM_URL, GEN_SETTINGS, PRESETS, MODELS, requestOptions } = new Function(
  [
    pick("const WEBLLM_URL", ";"),
    pick("const MODELS = [", "\n];"),
    pick("const GEN_SETTINGS", ";"),
    pick("function requestOptions(", "\n}"),
    pick("const PROBLEM =", ";"),
    pick("const PRESETS = {", "\n};"),
    "return { WEBLLM_URL, GEN_SETTINGS, PRESETS, MODELS, requestOptions };",
  ].join("\n"),
)();

// Deno's Cache API has put() but not add(), which WebLLM uses to cache model files.
const CacheProto = (globalThis as any).Cache?.prototype;
if (CacheProto && !CacheProto.add) {
  CacheProto.add = async function (request: RequestInfo) {
    const response = await fetch(request);
    if (!response.ok) throw new TypeError(`fetch failed: ${response.status} ${response.url}`);
    await this.put(request, response);
  };
}

const webllm = await import(args.webllm ?? WEBLLM_URL);
const modelId = args.model ?? "Qwen2.5-1.5B-Instruct-q4f32_1-MLC";
const options = requestOptions(MODELS.find((m: { id: string }) => m.id === modelId) ?? { id: modelId });
console.log(`WebLLM ${args.webllm ?? WEBLLM_URL}\nmodel ${modelId}\nrequest options ${JSON.stringify(options)}`);

const adapter = await navigator.gpu.requestAdapter();
console.log(`adapter: ${JSON.stringify(adapter?.info ?? null)}`);

const t0 = performance.now();
const engine = new webllm.MLCEngine({
  initProgressCallback: (r: { progress: number; text: string }) => {
    if (r.progress === 1 || Math.random() < 0.05) console.log(`  load ${Math.round(r.progress * 100)}% ${r.text.slice(0, 80)}`);
  },
});
await engine.reload(modelId);
console.log(`loaded in ${((performance.now() - t0) / 1000).toFixed(0)}s`);

type Job = { name: string; runs: number; text: string };
const jobs: Job[] = [];
for (const spec of args.prompts.split(",").filter(Boolean)) {
  const [name, n] = spec.split(":");
  if (!(name in PRESETS)) throw new Error(`unknown preset ${name}`);
  jobs.push({ name, runs: Number(n ?? 1), text: PRESETS[name] });
}
if (args.custom) {
  const custom = JSON.parse(await Deno.readTextFile(args.custom));
  for (const [name, text] of Object.entries(custom)) jobs.push({ name, runs: Number(args["custom-runs"]), text: String(text) });
}

for (const job of jobs) {
  for (let run = 1; run <= job.runs; run++) {
    // Same as app.js send() with "Keep conversation history" off: reset, then one user message.
    await engine.resetChat();
    const messages = [];
    if (args.system.trim()) messages.push({ role: "system", content: args.system.trim() });
    messages.push({ role: "user", content: job.text });
    const g0 = performance.now();
    const stream = await engine.chat.completions.create({
      messages,
      stream: true,
      stream_options: { include_usage: true },
      ...options,
    });
    let answer = "";
    let finish = "";
    let usage = null;
    let chunks = 0;
    for await (const chunk of stream) {
      const c = chunk.choices?.[0];
      if (c?.delta?.content) answer += c.delta.content;
      if (++chunks % 50 === 0) console.log(`  … ${chunks} tokens, ${((performance.now() - g0) / 1000).toFixed(0)}s`);
      if (c?.finish_reason) finish = c.finish_reason;
      if (chunk.usage) usage = chunk.usage;
    }
    const record = {
      model: modelId,
      prompt_name: job.name,
      run,
      seconds: Math.round((performance.now() - g0) / 1000),
      tokens: usage?.completion_tokens,
      finish,
      answer,
      system: args.system,
      prompt: job.text,
      runner: "deno-webgpu",
      adapter: adapter?.info?.description || adapter?.info?.device || "",
    };
    await Deno.writeTextFile(args.out, JSON.stringify(record) + "\n", { append: true });
    console.log(`[${job.name} #${run}] ${record.seconds}s ${record.tokens} tok ${finish} … ${answer.replace(/\s+/g, " ").slice(-200)}`);
  }
}
await engine.unload();
Deno.exit(0);

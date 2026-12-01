// Drives index.html in Chromium and records the model's answers to preset prompts.
// Used to produce TESTING.md. Not needed to run the site.
//
// Requires Node 18+ and Playwright with Chromium (npm i playwright && npx playwright install chromium).
// Usage:
//   node tests/run-prompts.js --models Qwen2.5-1.5B-Instruct-q4f32_1-MLC --prompts plain:5,think:3,fewshot:3
//   node tests/run-prompts.js --models ... --custom prompts.json   (JSON: {"name": "prompt text", ...})
// Options: --out results.jsonl  --headed  --profile .test-profile (model cache lives here between runs)
//
// On a machine without a GPU, Chromium's software WebGPU (SwiftShader) is used. It is slow but works
// for the q4f32_1 models.

const http = require("http");
const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright");

const ROOT = path.resolve(__dirname, "..");
const args = parseArgs(process.argv.slice(2));
const models = (args.models || "Qwen2.5-1.5B-Instruct-q4f32_1-MLC").split(",");
const presetRuns = (args.prompts || "plain:5,think:3,fewshot:3").split(",").filter(Boolean).map((p) => {
  const [name, n] = p.split(":");
  return { name, runs: Number(n || 1) };
});
const custom = args.custom ? JSON.parse(fs.readFileSync(args.custom, "utf8")) : {};
const customRuns = Number(args["custom-runs"] || 1);
const outFile = args.out || path.join(ROOT, "tests", "results.jsonl");
const profileDir = path.resolve(args.profile || path.join(ROOT, ".test-profile"));
const GEN_TIMEOUT = 45 * 60 * 1000;

function parseArgs(list) {
  const out = {};
  for (let i = 0; i < list.length; i++) {
    if (!list[i].startsWith("--")) continue;
    const key = list[i].slice(2);
    const next = list[i + 1];
    if (next === undefined || next.startsWith("--")) out[key] = true;
    else out[key] = list[++i];
  }
  return out;
}

function serve() {
  const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".md": "text/plain" };
  const server = http.createServer((req, res) => {
    const urlPath = decodeURIComponent(new URL(req.url, "http://x").pathname);
    let file = path.join(ROOT, urlPath === "/" ? "index.html" : urlPath);
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.writeHead(404).end("not found");
      return;
    }
    res.writeHead(200, { "content-type": types[path.extname(file)] || "application/octet-stream" });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server)));
}

async function main() {
  const server = await serve();
  const port = server.address().port;
  const context = await chromium.launchPersistentContext(profileDir, {
    headless: !args.headed,
    // --disable-gpu-watchdog: software WebGPU can keep the GPU thread busy for a long time,
    // which otherwise makes Chrome kill the GPU process.
    args: ["--enable-unsafe-webgpu", "--ignore-gpu-blocklist", "--disable-gpu-watchdog"],
    viewport: { width: 1280, height: 900 },
  });
  const page = context.pages()[0] || (await context.newPage());
  page.on("console", (msg) => {
    if (msg.type() === "error" || msg.type() === "warning") console.log(`[page ${msg.type()}]`, msg.text());
  });

  // Track every network request made while the model is generating (should be none).
  let generating = false;
  const requestsDuringGeneration = [];
  page.on("request", (req) => {
    if (generating) requestsDuringGeneration.push(req.url());
  });

  for (const modelId of models) {
    console.log(`\n=== ${modelId}`);
    await page.goto(`http://127.0.0.1:${port}/?model=${encodeURIComponent(modelId)}`);
    await page.waitForFunction(() => ["ready", "no-webgpu", "error"].includes(document.body.dataset.state), null, {
      timeout: 120000,
    });
    const state = await page.evaluate(() => document.body.dataset.state);
    if (state !== "ready") throw new Error(`Page state ${state}: ${await page.textContent("#gpu-status")}`);
    const selected = await page.inputValue("#model-select");
    if (selected !== modelId) throw new Error(`Model ${modelId} not selectable (got ${selected})`);

    const t0 = Date.now();
    const ticker = setInterval(async () => {
      try {
        const info = await page.evaluate(() => {
          const t = document.querySelector("#response-area .turn-model .turn-text");
          return `${document.body.dataset.state} | ${document.querySelector("#load-text").textContent.slice(0, 90)} | answer chars: ${t ? t.textContent.length : 0}`;
        });
        console.log(`  … ${((Date.now() - t0) / 1000).toFixed(0)}s ${info}`);
      } catch {}
    }, Number(args.tick || 60) * 1000);
    await page.click("#load-btn");
    await page.waitForFunction(() => ["loaded", "error"].includes(document.body.dataset.state), null, {
      timeout: 60 * 60 * 1000,
    });
    if ((await page.evaluate(() => document.body.dataset.state)) === "error") {
      throw new Error(`Load failed: ${await page.textContent("#gpu-status")}`);
    }
    console.log(`loaded in ${((Date.now() - t0) / 1000).toFixed(0)}s`);

    const jobs = [];
    for (const { name, runs } of presetRuns) jobs.push({ name, runs, preset: name });
    for (const [name, text] of Object.entries(custom)) jobs.push({ name, runs: customRuns, text });

    for (const job of jobs) {
      for (let run = 1; run <= job.runs; run++) {
        if (job.preset) await page.click(`button.preset[data-preset="${job.preset}"]`);
        else await page.fill("#prompt-input", job.text);
        const prompt = await page.inputValue("#prompt-input");
        const g0 = Date.now();
        generating = true;
        await page.click("#send-btn");
        await page.waitForSelector("#response-area .turn-model .turn-text[data-done]", { timeout: GEN_TIMEOUT });
        generating = false;
        const result = await page.evaluate(() => {
          const t = document.querySelector("#response-area .turn-model .turn-text");
          const stats = document.querySelector("#response-area .turn-stats");
          return { answer: t.textContent, finish: t.dataset.finishReason, stats: stats ? stats.textContent : "" };
        });
        const record = {
          model: modelId,
          prompt_name: job.name,
          run,
          seconds: Math.round((Date.now() - g0) / 1000),
          ...result,
          prompt,
        };
        fs.appendFileSync(outFile, JSON.stringify(record) + "\n");
        const tail = result.answer.replace(/\s+/g, " ").slice(-160);
        console.log(`[${job.name} #${run}] ${record.seconds}s ${result.stats} … ${tail}`);
      }
    }
    clearInterval(ticker);
  }

  console.log(`\nNetwork requests made while generating: ${requestsDuringGeneration.length}`);
  for (const u of requestsDuringGeneration) console.log("  ", u);
  await context.close();
  server.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

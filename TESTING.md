# Testing: choosing the default model and prompt wording

_Status: in progress. Results tables are filled in below as runs finish._

## Goal

- The **plain prompt** should get the problem wrong (anything that isn't ≈ 47.37 days).
- At least one **better prompt** should get it right (≈ 47.37) or clearly closer (sets up 3^(t−48) = 1/2, or t = 48 − log₃2).

Correct answer: 48 − log₃2 = 48 − ln2/ln3 ≈ 47.37 days.

## How the tests were run

There is no GPU in the environment where this page was built, so the tests could not run in a normal Chrome window. Two ways were tried:

1. **Chrome with its software WebGPU (SwiftShader)**, driving the real page with `tests/run-prompts.js`. The page loaded the model correctly, but generation was far too slow (no output after 15+ minutes for one answer), so this was abandoned.
2. **WebLLM under Deno, with Mesa's software Vulkan driver (lavapipe)**, using `tests/run-deno.ts`. This runs the **same WebLLM version (0.2.89), the same model files, the same messages and the same settings** as the page (the script reads the preset prompts and the settings straight out of `app.js`). It is slow (about 0.7 tokens per second for a 1.5B model), but it is the real WebLLM code path. **All results in the tables come from this method.**

A third tool, llama.cpp with Q4_0 GGUF versions of the same models, was used only to screen prompt wordings quickly. Its answers often differed from WebLLM's, so none of its results are reported as test results.

Settings for every run (same as the page): `temperature 0`, `top_p 1`, `seed 42`, `max_tokens 512`, a fresh conversation per run, no system prompt typed (so each model's built-in system prompt applies). WebLLM also applies each model's built-in `repetition_penalty` (1.1 for Qwen2.5 general models, 1.0 for Qwen2.5-Math and Llama 3.2).

**Important caveat:** at temperature 0 a given computer gives the same answer every time, but different GPUs round numbers slightly differently, so a different computer can produce a different answer to the same prompt. The software driver used here is "a different computer" too. **Check the results on the laptop you will present from** (checklist at the end).

## Results

_(Filled in when the runs finish.)_

## Checklist: re-run the tests in Chrome on your laptop

Do this on the laptop you'll present from, in Chrome or Edge, a day or two before class.

1. Open the page (your GitHub Pages URL, or `index.html` through any local web server).
2. Leave the default model selected and click **Load model**. Wait for 100%.
3. Click **Plain prompt**, then **Send**. Wait for the answer to finish. Write down the final answer.
4. Click **Send** 4 more times (5 total). Check that the answer is identical each time.
5. Click **Better prompt: think it through**, then **Send** 3 times. Write down the final answer each time.
6. Click **Better prompt: worked example (few-shot)**, then **Send** 3 times. Write down the final answer each time.
7. Optional: pick each other model in the dropdown, click **Switch to this model**, and repeat steps 3–6.
8. Paste the results back in this format (one line per run), or just paste the final answers:

```
model | prompt | run # | final answer | correct?
Qwen2.5 Math 1.5B | plain | 1 | 47 | no
```

If the plain prompt is correct on your laptop, or no better prompt works, send me the full answer text and I'll adjust the prompt wording.

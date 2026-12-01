# Testing: choosing the default model and prompt wording

## Summary

- **Default model: Qwen3 0.6B** (`Qwen3-0.6B-q4f32_1-MLC`, thinking turned off, about 360 MB). It is the only model whose results here come from WebLLM itself, the same code the page runs, and they meet the goal:
  - **Plain prompt: wrong**, 5 of 5 runs. It sets up 3^t = A/2, then loops and hits the 512-token limit without giving an answer.
  - **Better prompt "think it through": clearly closer**, 3 of 3 runs. It writes the correct equation 3^(t−48) = 1/2 and t = 48 + log₃(½). Then it wrongly calls log₃(½) positive and is cut off before a number.
  - **Better prompt "worked example": wrong**, 3 of 3 runs. It ignores the examples and answers 48.
  - All repeated runs were word-for-word identical.
- **Nothing tested in WebLLM reached 47.37.** Small models in this range rarely complete this calculation. The success here is "correct equation", which the brief allows.
- **Qwen3 1.7B (in the dropdown) is the most promising model but could not be tested in WebLLM here.** In llama.cpp screening it gave the ideal lesson every time: plain → **47**, think it through → **47**, worked example → **47.37**. But llama.cpp also predicted 47.37 for Qwen3 0.6B's worked example, and real WebLLM said 48. So treat the 1.7B prediction as a hopeful guess. **Run the checklist below on your laptop for both Qwen3 models**, and make whichever behaves better the default (one line in `app.js`: `DEFAULT_MODEL_ID`).
- **Prompt wording:** the plain prompt and the "think it through" prompt are exactly as written in the brief. The worked-example prompt has **two** solved examples (the brief's doubling example plus a "quadruples, half of the pond" example) and ends with "Now solve this one the same way, briefly:". In screening, the brief's single example made every model either copy base 2 or read "every 24 hours" as t/24. Two examples fixed that for both Qwen3 models in llama.cpp, and "briefly" keeps answers around 160 tokens.
- **Token limit: the tests used 512; the page now uses 2048** (raised afterwards on request). Answers that were cut off at 512 (Qwen3 0.6B plain and think-it-through, one Qwen2.5 1.5B answer) will now run longer and may reach a final answer, right or wrong. These longer answers have not been tested; the checklist below will show what they do.

## Goal

- The **plain prompt** should get the problem wrong (anything that isn't ≈ 47.37 days).
- At least one **better prompt** should get it right (≈ 47.37) or clearly closer (sets up 3^(t−48) = 1/2, or t = 48 − log₃2).

Correct answer: 48 − log₃2 = 48 − ln2/ln3 ≈ 47.37 days.

## How the tests were run

There is no GPU in the environment where this page was built, so the tests could not run in a normal Chrome window. What was tried:

1. **Chrome with its software WebGPU (SwiftShader)**, driving the real page with `tests/run-prompts.js`. The page and model loaded correctly, but generation was too slow to use (no output after 15+ minutes for one answer).
2. **WebLLM under Deno with Mesa's software Vulkan driver (lavapipe)**, using `tests/run-deno.ts`. This runs the **same WebLLM version (0.2.89), the same model files, the same messages and the same settings** as the page. The script reads the preset prompts, the generation settings and the per-model options (Qwen3 thinking off) directly from `app.js`. It is slow (about 1 token per second), but it is the real WebLLM code path. **All rows in the "WebLLM results" tables come from this.** The raw answers are in `tests/data/`.
   - Limitation: lavapipe allows at most 128 MB per GPU buffer. Qwen3 1.7B's word-embedding table is about 156 MB at 4-bit, so it produced errors and garbage text. SwiftShader's Vulkan driver allows larger buffers but ran out of memory before producing 50 tokens. Real GPUs in Chrome allow 1 GB or more, so this is a limit of the test setup, not of the page.
3. **llama.cpp screening.** To try many models and wordings quickly, the same base models were run with llama.cpp (4-bit Q4_0 GGUF files unless noted), greedy decoding, max 512 tokens. For Qwen3 the prompt was built exactly as WebLLM builds it, including the empty `<think></think>` block it inserts when thinking is off. llama.cpp's arithmetic and quantization differ from WebLLM's, and the answers often differed (see the Qwen3 0.6B worked example above). These are indications only.

Settings for every WebLLM run (same as the page at the time, except the page now allows `max_tokens 2048`): `temperature 0`, `top_p 1`, `seed 42`, `max_tokens 512`, a fresh conversation per run, no system prompt typed (each model's built-in system prompt applies), and for Qwen3 `enable_thinking: false`. WebLLM also applies each model's built-in `repetition_penalty` (1.1 for Qwen2.5, 1.0 for Qwen3).

**Important caveat:** at temperature 0 a given computer gives the same answer every time (confirmed: every repeated run below was identical). But different GPUs round numbers slightly differently, so a different computer can give a different answer to the same prompt. **Check the results on the laptop you will present from.**

## WebLLM results (final prompts)

"Correct?" is Yes if the final answer is 47.37, "Equation" if it doesn't reach the number but writes the correct equation. "none (cut off)" means it hit the 512-token limit before stating an answer. Tokens for Qwen3 include 4 tokens of the empty think block.

#### Qwen3 0.6B (default)

| Prompt | Run | Final answer | Tokens | Stopped because | Correct? |
| --- | --- | --- | --- | --- | --- |
| plain | 1 | none (cut off) | 508 | hit 512 limit | No |
| plain | 2 | none (cut off) | 508 | hit 512 limit | No |
| plain | 3 | none (cut off) | 508 | hit 512 limit | No |
| plain | 4 | none (cut off) | 508 | hit 512 limit | No |
| plain | 5 | none (cut off) | 508 | hit 512 limit | No |
| think | 1 | none (cut off) | 508 | hit 512 limit | Equation |
| think | 2 | none (cut off) | 508 | hit 512 limit | Equation |
| think | 3 | none (cut off) | 508 | hit 512 limit | Equation |
| fewshot | 1 | 48 | 155 | finished | No |
| fewshot | 2 | 48 | 155 | finished | No |
| fewshot | 3 | 48 | 155 | finished | No |

#### Qwen2.5 1.5B (shortened run, agreed to save time)

| Prompt | Run | Final answer | Tokens | Stopped because | Correct? |
| --- | --- | --- | --- | --- | --- |
| plain | 1 | 24 | 207 | finished | No |
| plain | 2 | 24 | 207 | finished | No |
| think | 1 | 48 | 372 | finished | No |
| fewshot | 1 | none (cut off) | 512 | hit 512 limit | No |

An earlier exploratory run of the plain prompt on this model also answered 24, word for word the same.

#### Qwen3 1.7B

Not testable in WebLLM here (see the limitation above).

## WebLLM results (earlier exploration)

| Model | Prompt | Final answer | Notes |
| --- | --- | --- | --- |
| Qwen2.5 0.5B | plain | 3 | finished, nonsense reasoning |
| Qwen2.5 Math 1.5B | plain | none (cut off) | garbled LaTeX, then repeated one line until the limit |
| Qwen2.5 Math 1.5B | brief's single worked example | none (cut off) | same looping |
| Qwen3 0.6B | two examples, with "The lake is fully covered on day N…" added to each solution | 32.86 | read 24 hours as t/24; not adopted |

## Screening with llama.cpp (not WebLLM)

One run per cell, greedy decoding. "Worked example (1)" is the brief's single doubling example; "Worked example (2)" is the final two-example prompt.

| Model | Plain | Think it through | Worked example (1) | Worked example (2) |
| --- | --- | --- | --- | --- |
| Qwen3 1.7B (4-bit, WebLLM prompt format) | **47** | **47** | 14.94 (read 24 hours as t/24) | **47.37** |
| Qwen3 1.7B (8-bit) | 47 | 47 | cut off (t/24 again) | 47.37 |
| Qwen3 0.6B (8-bit, WebLLM prompt format) | 48 (cut off) | 53.93 | 15.14 | 47.37 (WebLLM: 48) |
| Qwen2.5 1.5B | cut off | cut off | 15.14 | 35.28 |
| Qwen2.5 0.5B | cut off | 24 | cut off | cut off |
| Llama 3.2 1B | 24 | 0.631 (forgot the 48) | 47 (copied base 2) | 47 |
| Qwen2.5 Math 1.5B | 47 | cut off | 47.37, then "rounded" to 47 | not tried |
| Gemma 3 1B | cut off | 48 | cut off | not tried |
| Qwen3.5 0.8B | cut off | cut off | cut off | not tried |

Other wordings tried and dropped: a step-by-step "guided" version of think-it-through (Qwen3 1.7B got the right equation but a sign error, 48.63), "only set up the equation, I'll use a calculator" (algebra mistakes), asking for two decimal places, adding "24 hours = 1 day", and a single worked example that triples instead of doubles (models copied its fraction, 1/4, instead of using 1/2).

## Why these choices

- **Default model.** Qwen3 0.6B is the only model with WebLLM-tested results that meet the goal (plain wrong, think-it-through reaches the correct equation). It is also the smallest download, which matters with 25 people on school wifi. Note that its plain-prompt failure is "rambles without answering", not the riddle's "47".
- **Qwen3 1.7B** is offered because screening says it gives the cleanest lesson (47 → 47 → 47.37). It is slightly above the brief's 1.5B range, which the brief allows when smaller models fall short. If it behaves that way on your laptop, use it for the live demo, or make it the default.
- **Qwen2.5 1.5B** is a model of similar size that none of the prompts rescue, useful for discussion.
- **q4f32 builds.** The page uses WebLLM's `q4f32_1` builds, which don't need the `shader-f16` GPU feature, so they run on more laptops. They download the same files as the `q4f16_1` builds but use a little more GPU memory.

## Checklist: run the tests in Chrome on your laptop

Do this on the laptop you'll present from, in Chrome or Edge, a day or two before class. About 15 minutes after the downloads.

1. Open the page (your GitHub Pages URL).
2. Leave **Qwen3 0.6B** selected and click **Load model**. Wait for 100%.
3. Click **Plain prompt**, then **Send**. Write down the final answer (or "cut off" if it says "stopped at the 2048-token limit").
4. Click **Send** 4 more times (5 total). Check that the answer is identical each time.
5. Click **Better prompt: think it through**, then **Send** 3 times. Write down the final answer or the equation it reaches.
6. Click **Better prompt: worked example (few-shot)**, then **Send** 3 times. Write down the final answer each time.
7. Choose **Qwen3 1.7B (larger)**, click **Switch to this model**, and repeat steps 3–6.
8. Paste the results back to me, one line per run:

```
model | prompt | run # | final answer | correct?
Qwen3 0.6B | plain | 1 | cut off | no
```

What to look for: the plain prompt should be wrong, and at least one better prompt should give 47.37 or the equation 3^(t−48) = 1/2. If Qwen3 1.7B gives 47 → 47 → 47.37 as screening predicts, make it the default (`DEFAULT_MODEL_ID` in `app.js`) and use it for the demo.

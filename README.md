# Prompt Engineering Lab: AI and Math

A one-page website where a small open-weight language model runs **entirely in the visitor's browser** (WebGPU, via [WebLLM](https://github.com/mlc-ai/web-llm)). No sign-in, no API keys, no server. It is built for a class presentation on AI in mathematical research, with prompt engineering as the main topic.

The page has one math problem with a trap:

> A patch of lily pads on a lake grows steadily, tripling its area every 24 hours. It covers the entire lake after exactly 48 days. After how many days did it cover half of the lake?

The correct answer is 48 − log₃2 ≈ **47.37 days**. Small models tend to answer **47**, copying the famous "doubling" version of the riddle. The page lets you show that failure, then show how a better prompt changes the answer.

## What's on the page

1. **Load the model**: a WebGPU check, a model dropdown (3 models), a "Load model" button with download size and a progress bar. Nothing downloads until someone clicks the button. After the first download the model is cached in the browser.
2. **The problem**, with a "Reveal correct answer" button (hidden until clicked).
3. **Try a prompt**: three preset buttons (they fill the box, they don't send), an optional system prompt, a Send button, and the streamed answer in large text. Every Send is a fresh conversation unless "Keep conversation history" is ticked.
4. **Compare two prompts side by side**: two boxes and a "Run both" button. They run one after the other, not at the same time.

The generation settings are fixed and shown on the page: temperature 0, top_p 1, seed 42, max 512 tokens. At temperature 0 the same prompt gives the same answer every time on the same computer.

## How to use it in class

### Live demo (about 5 minutes)

1. Open the page on the presenting laptop and make sure the model is already loaded (see "Before class").
2. Click **Plain prompt**, then **Send**. The model will most likely answer 47 days (see `TESTING.md` for what it said in testing). Ask the class whether they agree before revealing anything.
3. Click **Better prompt: think it through** (or **worked example**), then **Send**. Point out what changed in the prompt: it asks the model to write the equation first and warns it about the trap.
4. Click **Reveal correct answer**.
5. Optional: open section 4, put the plain prompt in A and a better prompt in B, click **Run both** to show the two answers next to each other.
6. Optional: open "System prompt" and add something like "You are a careful math tutor. Show each step." to show what a system prompt does.

Point out the line "Temperature 0: same prompt gives the same answer every time": if you click Send again with the same prompt you get the same answer, so any difference comes from the prompt, not luck.

### Class activity (10 minutes or so)

1. Everyone opens the link and clicks **Load model** (ideally done before class).
2. Each person tries to write a prompt that gets the model to 47.37 days, or to the right equation 3^(t−48) = 1/2.
3. Ask a few people to read out their best prompt. Compare: what did the prompts that worked have in common?
4. Ideas to try: ask for the equation first, give a worked example, tell it to check its answer by plugging it back in, ask it to only set up the equation and leave the arithmetic to a calculator, add a system prompt.

## Before class

- **Ask classmates to open the link and click "Load model" the night before, or at the very start of class**, so the download is cached. The default model is several hundred MB; 25 people downloading at once on school wifi is slow.
- **Test on the exact laptop you will present from**, in the browser you will use, with the projector resolution if possible. Run the plain prompt and the better prompts once and check the answers match `TESTING.md`.
- **Backup plan** if a computer can't run it: open [duck.ai](https://duck.ai), choose the Mistral Small model, and paste the same prompts (copy them from the page). That model is larger, so it may get the plain prompt right; that is also a useful talking point.
- Keep the page open in a tab during the talk so you don't depend on the network at the moment you present.

### Which computers work

- Chrome or Edge, recent version (113 or later), on Windows, macOS or ChromeOS. Most laptops from the last ~5 years work, including ones with built-in graphics.
- Chrome on Linux and Firefox/Safari may or may not have WebGPU turned on. The page checks on load and shows a clear message if it can't run.
- The default model needs roughly 2 GB of free memory while running. If loading fails, close other tabs or pick the smallest model.

## Deploy to GitHub Pages

The site is four static files with relative paths (`style.css`, `app.js`), so it works at any sub-path such as `https://<username>.github.io/<repo-name>/`.

1. **Create the repository.** Go to <https://github.com/new>.
   - Repository name: e.g. `prompt-lab`
   - Visibility: **Public** (free GitHub Pages needs a public repository)
   - Leave "Add a README", ".gitignore" and "license" **unticked** (this folder already has them).
   - Click **Create repository**.
2. **Push this folder.** In a terminal, in this folder (it is already a git repository with commits on `main`):

   ```bash
   git remote add origin https://github.com/<username>/prompt-lab.git
   ```

   ```bash
   git push -u origin main
   ```

   (If you'd rather not use a terminal: on the empty repository page click "uploading an existing file", drag in `index.html`, `style.css`, `app.js`, `README.md`, `TESTING.md` and the `tests` folder, then "Commit changes".)
3. **Turn on Pages.** In the repository: **Settings** → **Pages** (left sidebar, under "Code and automation") → **Build and deployment** → Source: **Deploy from a branch** → Branch: **`main`**, folder: **`/ (root)`** → **Save**.
4. Wait 1–2 minutes, then refresh the Pages settings screen. It shows "Your site is live at `https://<username>.github.io/prompt-lab/`". The URL format is always `https://<username>.github.io/<repo-name>/`.
5. Open that URL in Chrome and do a full test (load the model, run the presets).

To update the site later, commit and push to `main` again; Pages redeploys automatically in a minute or two.

## Privacy

- The page has no analytics, trackers, cookies, accounts or API keys.
- When you click "Load model", the browser downloads the WebLLM library from `cdn.jsdelivr.net`, the model weights from `huggingface.co`, and a small compiled GPU program from `raw.githubusercontent.com`. Those are plain file downloads; nothing you type is included in them.
- Prompts and answers never leave the computer. This was checked by recording every network request the page made while generating answers during testing (there were none; see `TESTING.md`).

## Troubleshooting

| Problem | What to do |
| --- | --- |
| "This computer/browser can't run the model" | Use a recent Chrome or Edge. If it's already Chrome, check `chrome://gpu` for "WebGPU: Hardware accelerated". Otherwise use duck.ai with Mistral Small. |
| "Couldn't load the WebLLM library" | The network is blocking `cdn.jsdelivr.net`. Try another network or a phone hotspot. |
| Download stalls or fails | The network may block `huggingface.co` or its download hosts (`*.hf.co`). Try another network. Reloading the page resumes from the files already cached. |
| "The model failed to load" (memory / device lost) | Close other tabs and apps, reload, and try again, or pick the smallest model. |
| Answers are slow | Normal on older laptops without a dedicated GPU. Use the smaller model, or rely on the presenting laptop and the projector. |
| Different answer on another computer | Temperature 0 makes answers repeatable on one computer. Different GPUs can round numbers slightly differently, so a different laptop can occasionally give a different answer. |

## Files

| File | What it is |
| --- | --- |
| `index.html` | The page |
| `style.css` | Styling |
| `app.js` | WebGPU check, model loading, chat, presets, compare |
| `TESTING.md` | Test results: which model and prompts were chosen and why |
| `tests/run-prompts.js` | Optional script that drives the page in Chromium to reproduce the tests (not needed for the site) |

Advanced: adding `?model=<WebLLM model id>` to the URL adds any other model from WebLLM's prebuilt list to the dropdown, for experimenting. Example: `?model=Qwen3-0.6B-q4f32_1-MLC`.

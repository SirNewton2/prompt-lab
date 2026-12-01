"""Turns tests/results.jsonl (from run-deno.ts or run-prompts.js) into Markdown tables for TESTING.md.

Usage: python3 tests/summarize.py tests/results.jsonl > /tmp/tables.md

"Final answer" is the last \\boxed{...} value if there is one, otherwise the last number followed by
"days". An answer that hit the token limit before stating a final answer is shown as "none (cut off)". "Correct?" is Yes when the final answer is within 0.01 of 47.37, "Equation" when the answer
does not reach a correct number but writes the correct equation or exact expression, otherwise No.
Every row should still be read by a person; the full answers are in the JSONL file.
"""
import json
import re
import sys
from collections import OrderedDict

CORRECT = 47.369  # 48 - ln2/ln3


def final_answer(text):
    boxed = re.findall(r"\\boxed\{([^{}]*(?:\{[^{}]*\}[^{}]*)*)\}", text)
    if boxed:
        return boxed[-1].strip()
    days = re.findall(r"(-?\d+(?:\.\d+)?)\s*(?:\\text\{\s*)?days?", text)
    if days:
        return days[-1]
    nums = re.findall(r"-?\d+(?:\.\d+)?", text)
    return nums[-1] if nums else "(none)"


def as_number(s):
    m = re.search(r"-?\d+(?:\.\d+)?", s.replace(",", ""))
    return float(m.group()) if m else None


EQUATION_PATTERNS = [
    r"3\^\{?\(?t\s*[-−]\s*48\)?\}?\s*=\s*(\\frac\{1\}\{2\}|1/2|0\.5)",
    r"48\s*[-−]\s*\\?log_?\{?3\}?\s*\(?\{?2",
    r"48\s*[-−]\s*\\frac\{\\?(ln|log)\s*\(?2\)?\}\{\\?(ln|log)\s*\(?3\)?\}",
]


def verdict(text, answer):
    n = as_number(answer)
    if n is not None and abs(n - CORRECT) < 0.011:
        return "Yes"
    flat = text.replace(" ", "")
    if any(re.search(p.replace(r"\s*", ""), flat) for p in EQUATION_PATTERNS):
        return "Equation"
    return "No"


def main(path):
    rows = [json.loads(line) for line in open(path) if line.strip()]
    by_model = OrderedDict()
    for r in rows:
        by_model.setdefault(r["model"], []).append(r)
    for model, items in by_model.items():
        print(f"\n#### {model}\n")
        print("| Prompt | Run | Final answer | Tokens | Stopped because | Correct? |")
        print("| --- | --- | --- | --- | --- | --- |")
        for r in items:
            text = re.sub(r"^\s*<think>\s*</think>\s*", "", r["answer"])
            if r.get("finish") == "length" and "\\boxed" not in text and not re.search(r"(?i)final answer", text):
                ans = "none (cut off)"
            else:
                ans = final_answer(text)
            finish = {"stop": "finished", "length": "hit 512 limit"}.get(r.get("finish"), r.get("finish"))
            tokens = r.get("tokens") or ""
            print(f"| {r['prompt_name']} | {r['run']} | {ans.replace('|', '/')} | {tokens} | {finish} | {verdict(text, ans)} |")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "tests/results.jsonl")

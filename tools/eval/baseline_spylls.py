#!/usr/bin/env python3
"""Reference baseline: dict-mn coverage measured with spylls (pure-Python Hunspell).

Writes eval-data/baseline_spylls.json with per-set acceptance rates and the
rejected words, so the WASM engine can be diff-tested against it later.

Usage: python tools/eval/baseline_spylls.py [dict_base_path]
"""
from __future__ import annotations

import json
import re
import sys
import time
from pathlib import Path

from spylls.hunspell import Dictionary

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / "eval-data"
DEFAULT_DICT = ROOT / "dictionaries" / "mn_MN" / "mn_MN"
CYR = "а-яёөүА-ЯЁӨҮ"
TOKEN_RE = re.compile(rf"[{CYR}]+(?:['’\-][{CYR}]+)*")


def ok(d: Dictionary, w: str) -> bool:
    return bool(d.lookup(w) or d.lookup(w.lower()))


def rate(d, words):
    rejected = [w for w in words if not ok(d, w)]
    n = len(words)
    return {"total": n, "accepted": n - len(rejected),
            "rate": round((n - len(rejected)) / n, 4) if n else None,
            "rejected": rejected}


def main() -> int:
    sys.stdout.reconfigure(encoding="utf-8")
    base = sys.argv[1] if len(sys.argv) > 1 else str(DEFAULT_DICT)
    t0 = time.perf_counter()
    d = Dictionary.from_files(base)
    load_s = time.perf_counter() - t0

    heads = [json.loads(l) for l in (DATA / "headwords.jsonl").read_text(encoding="utf-8").splitlines() if l]
    sets = {
        "headwords_nonverb": [h["headword"] for h in heads if not h["verb_stem"] and " " not in h["headword"]],
        "headwords_verbstem": [h["headword"] for h in heads if h["verb_stem"] and " " not in h["headword"]],
    }
    for name in ("loanword_paradigms", "inflection_examples", "place_names", "country_names"):
        sets[name] = (DATA / f"{name}.txt").read_text(encoding="utf-8").split()
    for name in ("prose_front", "prose_rules"):
        text = (DATA / f"{name}.txt").read_text(encoding="utf-8")
        sets[name] = [m.group(0) for m in TOKEN_RE.finditer(text)]

    report = {"engine": "spylls", "dict": base, "load_seconds": round(load_s, 2), "sets": {}}
    t1 = time.perf_counter()
    nlook = 0
    for name, words in sets.items():
        r = rate(d, words)
        nlook += len(words)
        report["sets"][name] = r
        print(f"{name:22s} {r['accepted']:6d}/{r['total']:6d}  {r['rate']}")
    look_s = time.perf_counter() - t1
    report["lookup_ms_avg"] = round(1000 * look_s / max(nlook, 1), 3)

    # suggestion latency on a sample of rejected words
    sample = report["sets"]["headwords_nonverb"]["rejected"][:20]
    t2 = time.perf_counter()
    sugg = {w: list(d.suggest(w))[:5] for w in sample}
    report["suggest_ms_avg"] = round(1000 * (time.perf_counter() - t2) / max(len(sample), 1), 1)
    report["suggest_sample"] = sugg
    print(f"load {load_s:.1f}s, lookup avg {report['lookup_ms_avg']} ms, suggest avg {report['suggest_ms_avg']} ms")

    (DATA / "baseline_spylls.json").write_text(json.dumps(report, ensure_ascii=False, indent=1), encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

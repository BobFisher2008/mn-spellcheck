#!/usr/bin/env python3
"""Extract structured data from the 2018 orthographic dictionary PDF.

Source: «Монгол хэлний зөв бичих дүрмийн журамласан толь» (2018,
ISBN 978-99978-3-172-9), the PDF in the project root.

Outputs (eval-data/, git-ignored, local use only — redistribution terms unknown):
  headwords.jsonl          one object per entry: headword, verb_stem, paradigm, pos, freq, domain, page, definition
  loanword_entries.jsonl   loanword appendix: headword, paradigm, forms[]   (pp. 485–509 of the book)
  inflection_entries.jsonl inflection tables: paradigm, headword, forms[]   (pp. 510–520)
  attested.tsv             every Cyrillic token written in 2018 spelling (foreword examples and bibliography excluded)
  marked_wrong.jsonl       spellings the book marks as wrong with "×", with page and context
  definitions.txt          definition texts, one per line (2018-standard prose, for false-positive tests)
  loanword_paradigms.txt, inflection_examples.txt, place_names.txt, country_names.txt,
  prose_front.txt, prose_rules.txt   flat word lists / texts used by eval_engine.ts

Usage:  python tools/eval/extract_pdf_corpus.py [path/to/pdf] [out_dir]
Requires: pymupdf
"""
from __future__ import annotations

import collections
import json
import re
import sys
from pathlib import Path

import pymupdf

ROOT = Path(__file__).resolve().parents[2]
DEFAULT_PDF = ROOT / "Complete Grammar dictionary of Mongolian Language.pdf"
DEFAULT_OUT = ROOT / "eval-data"

CYR = "а-яёөүА-ЯЁӨҮ"
WORD_RE = re.compile(rf"[{CYR}]+(?:-[{CYR}]+)*")
RUNNING_HEADER = "МОНГОЛ ХЭЛНИЙ ЗӨВ БИЧИХ ДҮРМИЙН ЖУРАМЛАСАН ТОЛЬ"
CODE = r"I{1,2}\.\d+\.\d+"

# Entry start: headword (verb stems end in "-"), optional paradigm code, frequency
# marks, optional (domain.), optional [pos]. Whitespace may include line breaks.
ENTRY_RE = re.compile(
    rf"(?m)^(?P<hw>[{CYR}][{CYR}\-]*(?: [{CYR}][{CYR}\-]*)?)[ \t]*\n?[ \t]*"
    rf"(?:(?P<par>{CODE})\s+)?(?P<freq>[●○]{{3}})\s*"
    rf"(?:\((?P<dom>[^)\n]{{1,20}})\)\s*)?(?:\[(?P<pos>[^\]\n]{{1,12}})\])?"
)

SECTIONS = {  # 0-based PDF page ranges, determined by inspecting the layout
    "prose_front": range(2, 17),
    "headwords": range(18, 502),
    "loanword_paradigms": range(502, 527),
    "inflection_examples": range(527, 538),
    "place_names": range(538, 541),
    "country_names": range(541, 545),
    "prose_rules": range(545, 557),
}


def page_lines(doc, i: int) -> list[str]:
    out = []
    for raw in doc[i].get_text().splitlines():
        line = raw.strip().replace("­", "")
        if not line or line == RUNNING_HEADER:
            continue
        if re.fullmatch(r"[ivxlc]+|\d+|[А-ЯЁӨҮ]", line):  # page numbers, section letters
            continue
        out.append(line)
    return out


def section_text(doc, name: str) -> str:
    return "\n".join(l for i in SECTIONS[name] for l in page_lines(doc, i))


def words_in(text: str) -> list[str]:
    return [m.group(0) for m in WORD_RE.finditer(text)]


def split_forms(chunk: str) -> list[str]:
    forms = []
    for piece in re.split(r"[,;]", chunk):
        for w in words_in(piece):
            if len(w) > 1:
                forms.append(w)
    return forms


def main() -> int:
    sys.stdout.reconfigure(encoding="utf-8")
    pdf = Path(sys.argv[1]) if len(sys.argv) > 1 else DEFAULT_PDF
    out = Path(sys.argv[2]) if len(sys.argv) > 2 else DEFAULT_OUT
    out.mkdir(parents=True, exist_ok=True)
    doc = pymupdf.open(str(pdf))

    # ---------------- main body: entries + definitions
    entries = []
    for i in SECTIONS["headwords"]:
        text = "\n".join(page_lines(doc, i))
        ms = list(ENTRY_RE.finditer(text))
        for k, m in enumerate(ms):
            end = ms[k + 1].start() if k + 1 < len(ms) else len(text)
            hw = m.group("hw")
            entries.append({
                "headword": hw.rstrip("-"),
                "verb_stem": hw.endswith("-"),
                "paradigm": m.group("par"),
                "pos": m.group("pos"),
                "freq": m.group("freq").count("●"),
                "domain": m.group("dom"),
                "page": i,
                "definition": " ".join(text[m.end():end].split()),
            })
    with open(out / "headwords.jsonl", "w", encoding="utf-8") as f:
        for e in entries:
            f.write(json.dumps(e, ensure_ascii=False) + "\n")
    with open(out / "definitions.txt", "w", encoding="utf-8") as f:
        for e in entries:
            if e["definition"]:
                f.write(e["definition"] + "\n")

    # ---------------- loanword appendix: "абажур, I.5.1 абажурын, абажурт, ..."
    loan_text = section_text(doc, "loanword_paradigms")
    loan_re = re.compile(rf"(?P<hw>[{CYR}][{CYR}\-]*(?: [{CYR}][{CYR}\-]*)?),\s*(?P<par>{CODE})")
    ms = list(loan_re.finditer(loan_text))
    loans = []
    for k, m in enumerate(ms):
        end = ms[k + 1].start() if k + 1 < len(ms) else len(loan_text)
        loans.append({"headword": m.group("hw"), "paradigm": m.group("par"),
                      "forms": split_forms(loan_text[m.end():end])})
    with open(out / "loanword_entries.jsonl", "w", encoding="utf-8") as f:
        for e in loans:
            f.write(json.dumps(e, ensure_ascii=False) + "\n")

    # ---------------- inflection tables: "I.1.1 дуртгал, дуртгалууд, ..."
    infl_text = section_text(doc, "inflection_examples")
    ms = list(re.finditer(rf"(?m)(?:^|\s)(?P<par>{CODE})\s", infl_text))
    infl = []
    for k, m in enumerate(ms):
        end = ms[k + 1].start() if k + 1 < len(ms) else len(infl_text)
        forms = split_forms(infl_text[m.end():end])
        if forms:
            infl.append({"paradigm": m.group("par"), "headword": forms[0], "forms": forms})
    with open(out / "inflection_entries.jsonl", "w", encoding="utf-8") as f:
        for e in infl:
            f.write(json.dumps(e, ensure_ascii=False) + "\n")

    # ---------------- every token written in 2018 spelling
    # Excluded: the foreword (PDF pages 8-16) quotes superseded and
    # Mongolian-script spellings as examples, and the bibliography (557+) cites
    # old titles. Everything else (prefaces, entries, definitions, appendices,
    # rule tables) is written to the 2018 standard.
    # Usage notes mark wrong spellings with "×" (e.g. "× товъёг"): those are
    # collected separately and kept out of the attested list.
    counts = collections.Counter()
    marked = []
    mark_re = re.compile(rf"×\s*([{CYR}][{CYR}\-]*)")
    for i in [*range(2, 8), *range(17, 557)]:
        text = "\n".join(page_lines(doc, i))
        flat = " ".join(text.split())
        for m in mark_re.finditer(flat):
            marked.append({"word": m.group(1), "page": i,
                           "context": flat[max(0, m.start() - 160):m.end() + 60]})
        counts.update(words_in(mark_re.sub(" ", text)))
    with open(out / "marked_wrong.jsonl", "w", encoding="utf-8") as f:
        for e in marked:
            f.write(json.dumps(e, ensure_ascii=False) + "\n")
    with open(out / "attested.tsv", "w", encoding="utf-8") as f:
        for w, c in counts.most_common():
            f.write(f"{w}\t{c}\n")

    # ---------------- flat lists kept for eval_engine.ts
    for name in ("loanword_paradigms", "inflection_examples", "place_names", "country_names"):
        ws = list(dict.fromkeys(w for w in words_in(section_text(doc, name)) if len(w) > 1))
        (out / f"{name}.txt").write_text("\n".join(ws) + "\n", encoding="utf-8")
    for name in ("prose_front", "prose_rules"):
        (out / f"{name}.txt").write_text(section_text(doc, name).replace("\n", " ") + "\n", encoding="utf-8")

    uniq = {e["headword"] for e in entries}
    print(json.dumps({
        "entries": len(entries), "unique_headwords": len(uniq),
        "with_paradigm": sum(1 for e in entries if e["paradigm"]),
        "with_pos": sum(1 for e in entries if e["pos"]),
        "loanword_entries": len(loans), "loan_forms": sum(len(e["forms"]) for e in loans),
        "inflection_entries": len(infl), "attested_types": len(counts),
        "marked_wrong": len(marked), "marked_wrong_unique": len({e["word"] for e in marked}),
        "definition_chars": sum(len(e["definition"]) for e in entries),
    }, ensure_ascii=False, indent=1))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

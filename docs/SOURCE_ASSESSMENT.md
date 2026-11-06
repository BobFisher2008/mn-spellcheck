# Source assessment

Date: 2026-11-06. All numbers below were measured in this repository; how to
reproduce them is in [TEST_REPORT.md](TEST_REPORT.md).

## 1. What "the current source" turned out to be

The project folder contained **one file and no code**:

| Item | What it is | Reusable? |
|------|------------|-----------|
| `Complete Grammar dictionary of Mongolian Language.pdf` (560 pp., 17.8 MB, InDesign 2018; a plain-text export `Mongol_zov_bichih_toli.txt` appeared during the session) | «Монгол хэлний зөв бичих дүрмийн журамласан толь», ISBN 978-99978-3-172-9 — the standardized orthographic dictionary issued by the Presidential National Council on Language Policy (2018), World Bank-funded print. ~38 000 entries with paradigm codes (I.22.1, II.10.1), frequency marks, inflection tables, loanword paradigms, place/country names, rules. Text is extractable. | **As test data only.** Redistribution terms are unknown; nothing derived from it is shipped. |

The reusable **code and dictionary** were found outside the folder, in the
installed Claude Code skill `~/.claude/skills/mongolian-spellcheck/`:

| Item | What it is | Reused how |
|------|------------|-----------|
| `mn_MN.aff` / `mn_MN.dic` — **dict-mn 2026.09.21** | Hunspell dictionary by Batmunkh Dorjgotov, based on Damdinsüren & Osor (1983). 621 090 stems, ~2.5 billion derived forms. **MPL-2.0** (versions ≤ 2026.09.07 were LPPL 1.3c). | Shipped **unmodified** in both products (`dictionaries/mn_MN/`). |
| `check_mn.py` | CLI checker using spylls (pure-Python Hunspell). | Its tokenizer rules (Cyrillic word regex, hyphen-attached suffixes) were ported to `src/core/tokenizer.ts`; spylls became the **reference oracle** for differential testing. |
| `SKILL.md`, `README_mn_MN.txt`, `LICENSE` | Usage notes, licence. | Licence shipped with the dictionary. |

Upstream (verified by research, not by me running them): dict-mn already
publishes a **Firefox dictionary add-on** (AMO "dict-mn", v2.49.0), a
Thunderbird add-on, a LibreOffice extension, editor integrations, and an
offline web app (aldaa.bichig.dev). It has **no Chrome/Edge extension and no
Word/Outlook add-in** — the gap this project fills.

## 2. Dictionary format — what an engine must support

`mn_MN.aff` uses: `FLAG long`, ~12 000 `SFX` lines in 203 classes with
continuation classes (no PFX), `FULLSTRIP`, `NOSUGGEST`, `FORBIDDENWORD`,
`ONLYINCOMPOUND`, `COMPOUNDFLAG`, `COMPOUNDMIN 1`, `CHECKCOMPOUNDCASE`,
8 `COMPOUNDRULE`s, `BREAK 0`, `IGNORE` (soft hyphen), 4 199 `REP`, 18 `MAP`,
`KEY`, `TRY`, `WORDCHARS -1234567890%.`.

Consequences for engine choice (source-verified by research, see ARCHITECTURE.md):

- **nspell / Typo.js / zspell expand every form at load** → impossible with
  ~2.5 billion forms (nspell issue #49 reports exactly this dictionary failing).
- **Nuspell and Spellbook reject the .aff** (they throw on the COMPOUNDRULE syntax below).
- **Real Hunspell ≥ 1.7.3** loads it; 1.7.3 fixed CHECKCOMPOUNDCASE treating
  digits as upper case (hunspell#715), which matters for numeral compounds.

### Finding for upstream: non-standard COMPOUNDRULE syntax

```
COMPOUNDRULE (nn)*[a0,a1,a2,a3]
COMPOUNDRULE (nn)*%?
COMPOUNDRULE (nn)*.(nn)*%?
```

The `[a0,a1,…]` alternation, bare `%` and `.` are **not Hunspell syntax in any
version up to 1.7.6** (man page: "With long and numerical flag types, use only
parenthesized flags"; `parse_defcpdtable` decodes each character outside
parentheses as a one-character flag, which yields nothing under `FLAG long`).
Every Hunspell-based engine therefore treats these rules as `(nn)*`.

Numeral agreement still largely works because each digit entry carries its own
suffix classes (`5/nna0…` → `5-ын` ✓, `5-ийн` ✗; `2024-нд`, `1990-ээс` ✓).
Suggested upstream fix: expand each bracket into separate rules, e.g.
`(nn)*(a0)`, `(nn)*(a1)`, … — this needs the author's confirmation of intent.

## 3. Coverage against the 2018 dictionary (Hunspell 1.7.3 WASM + supplement)

| Set (extracted from the PDF) | Accepted | Rate |
|---|---:|---:|
| Headwords, non-verbs | 19 096 / 19 676 | 97.1 % |
| Headwords, verb stems (imperative form) | 9 596 / 9 882 | 97.1 % |
| Inflection-table forms (pp. 527–537) | 3 301 / 3 573 | 92.4 % |
| Loanword paradigms (pp. 502–526) | 5 188 / 7 033 | **73.8 %** |
| Place names | 299 / 302 | 99.0 % |
| Country / capital names | 379 / 457 | 82.9 % |

Observations:

1. **Loanwords are the main gap.** Common words like `аванс`, `абажур`,
   `автовокзал`, `ралли` are absent from dict-mn, so all their inflections fail.
2. **Two orthographic standards disagree on some words.** dict-mn follows the
   1983 Damdinsüren dictionary; the PDF is the 2018 official standard. Confirmed
   example: 2018 «авлига» vs dict-mn «авилга» (`авилга/B00B` is in the .dic;
   `авлига` is not). Edit-distance heuristics were too noisy to count these
   reliably — a linguist should review `eval-data/gap_analysis.json`.
3. **`руу` / `рүү` (directional postposition) are missing** from dict-mn
   (`луу`/`лүү` exist, flagged NOSUGGEST). They appear in nearly every e-mail,
   so they were added in a separate, documented `supplement.dic` (merged at
   runtime; upstream files untouched). See `dictionaries/mn_MN/SUPPLEMENT.md`.
4. **Hyphenated pairs** (`сайн-сайхан`) are rejected because of `BREAK 0`; the
   session layer accepts them when every part is correct.

## 4. Licensing

| Component | Licence | Obligation met |
|---|---|---|
| Project code & docs | **MIT** (owner decision 2026-11-06) | LICENSE included in every build and in the installer payload. |
| dict-mn | MPL-2.0 | Shipped unmodified with LICENSE; additions live in a separate file. |
| Hunspell 1.7.3 | MPL 1.1 / GPL 2 / LGPL 2.1 | Unmodified; used under MPL 1.1; source link in THIRD_PARTY_NOTICES.md. |
| @farscrl/hunspell-wasm 1.0.1 | MIT | Licence copied into builds. Package has npm provenance attestation (verified). |
| 2018 dictionary PDF | Unknown (state publication, likely copyrighted) | **Not redistributed**; used only for local evaluation; `*.pdf` and `eval-data/` are git-ignored. |

## 5. Missing information / decisions that belong to the project owner

1. ~~Which orthographic standard is authoritative~~ — **decided 2026-11-06: the
   2018 «журамласан толь».** Implemented as a generated dictionary
   (`dictionaries/mn_MN_2018`, see its README): all 31 090 headwords of the
   book accepted, 96 % of its loanword forms (was 74 %), superseded spellings
   rejected only where the book marks them with **×** or a numbered principle of
   its foreword applies; 170 weaker look-alike pairs await a linguist in
   `REVIEW-2018.tsv`. The 2018 foreword states it keeps Damdinsüren's rules and
   standardizes individual words, which is why most of dict-mn carries over.
   Open point: redistribution rights for the 2018-derived additions.
2. **Traditional Mongolian script** is out of scope: dict-mn is Cyrillic only.
3. **A corpus of ordinary modern text** (e-mails, news, office documents) is
   needed to measure the real false-positive rate; the PDF prose is a grammar
   text full of suffix fragments and contrasted variants.
4. **Whether to report** the COMPOUNDRULE finding and missing words upstream.
5. **Distribution**: Chrome Web Store / Edge Add-ons listing, Microsoft
   Marketplace or central (admin) deployment, and where the add-in is hosted.

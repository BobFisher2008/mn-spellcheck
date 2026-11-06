# Test report

Date: 2026-11-06 · Machine: Windows 11 Home 10.0.26200 · Node 24.20.0 ·
Google Chrome 156.0.8078.80 (new headless, throwaway profile) ·
Hunspell 1.7.3 (WASM, `@farscrl/hunspell-wasm` 1.0.1) · dict-mn 2026.09.21 + `supplement.dic`.

## Summary

Updated 2026-11-06 (second pass): the shipped dictionary is now the 2018-standard
build (`dictionaries/mn_MN_2018`), and a Windows installer was added.

| Suite | Command | Result |
|---|---|---|
| Unit (tokenizer, session, Office helper) | `npm test` | **16 / 16 pass** |
| Engine integration, 2018 dictionary (shipped) | `npm run test:engine` | **13 / 13 pass** |
| Engine integration, upstream dict-mn | `DICT=mn_MN npm run test:engine` | **10 / 10 pass** |
| Browser extension e2e (real Chrome, 2018 dictionary) | `npm run test:e2e` | **7 / 7 pass** |
| Office task panes e2e (real Chrome, *scripted* Office.js) | `npm run test:e2e` | **4 / 4 pass** |
| Windows installer (silent mode, redirected registry/folder) | `npm run test:installer` | **7 / 7 pass** |
| Type check | `npm run typecheck` | clean |
| Edge e2e | `BROWSER=edge npm run test:e2e` | **not run** — Edge's DevTools connection closes at launch on this PC (also with no extension), so Edge is *untested* |
| Real Word / Outlook | — | **not run** — needs sideloading with a trusted dev certificate (owner's consent pending) |

## 1. Spelling accuracy

### 2018-standard dictionary vs upstream dict-mn (`npm run eval:compare`)

| Measured on the 2018 «журамласан толь» | dict-mn | 2018 build (shipped) |
|---|---:|---:|
| Headwords accepted (30 227) | 97.03 % | **100 %** |
| Loanword appendix forms (7 029) | 73.75 % | **96.32 %** |
| Inflection-table forms (3 565) | 92.37 % | **97.81 %** |
| Flagged tokens in 130 k words of 2018-standard definitions | 1.21 % | **0.79 %** |
| Spellings the book marks wrong (×) that are rejected | 53 / 93 | **77 / 93** (other 16 are valid words in another sense) |

Superseded spellings suggest the 2018 form: `авилга → авлига`, `товъёг → товьёг`,
`эрвээхий → эрвээхэй`, `будлиан → будилаан`, `палхагна → палхгана`,
`пижгэнэгд → пижигнэгд`. Common words that a naive look-alike rule would have
broken stay valid (`өөрсөд`, `будуулах`, `гранит`, `болгох`, `монополи`); these are
regression tests. Caveat: the definitions were also used by the build — only to
*protect* spellings from being forbidden — so their flag rate is not inflated by
the build but is not fully held-out either.

### Coverage on the 2018 orthographic dictionary — first pass (upstream dict-mn)

Run: `python tools/eval/extract_pdf_corpus.py && python tools/eval/baseline_spylls.py && npm run eval`

| Set | Hunspell WASM (+supplement) | spylls reference |
|---|---:|---:|
| Headwords, non-verbs (19 676) | 97.05 % | 97.05 % |
| Verb stems (9 882) | 97.11 % | 97.11 % |
| Inflection tables (3 573) | 92.39 % | 92.33 % |
| Loanword paradigms (7 033) | 73.77 % | 73.74 % |
| Place names (302) | 99.01 % | 99.01 % |
| Country names (457) | 82.93 % | 82.93 % |

Without the supplement the two engines disagree on **1 word in ~47 000**
(`усны`); the WASM build is a faithful Hunspell. Rejections are dictionary gaps
or orthographic-standard differences, analysed in SOURCE_ASSESSMENT.md.

### Running text

The only prose available is the PDF's own introduction and rule tables (a
grammar text). With the production tokenizer: **109 flags in ~3 300 tokens
(3.3 %)**, dominated by quoted suffix fragments (`ын`, `ууд`, `жигна`),
historical forms under discussion, and contrasted variants (`станция` vs
`станц`, `эрвээхэй`). This is an upper bound, **not** a false-positive rate for
ordinary writing — that needs a corpus of real e-mails/documents (not available).

### Suggestions

183 synthetic typos (deletion, transposition, о/ө and у/ү confusion,
duplication) generated from correct words of the PDF foreword:
**correct word ranked 1st in 65 %, in top 5 in 80 %.**
Examples: `Могнол→Монгол`, `аэулгүй→аюулгүй`, `улмажлал→уламжлал`,
`өгуулбэр→өгүүлбэр`, `монгл→монгол`. Weak cases are vowel deletions in short
words (`трийн` → `идрийн, …` instead of `төрийн`).

### Mongolian-specific behaviour (engine tests)

- Numeral agreement: `5-ын` ✓, `5-ийн` ✗, `4-т` ✓, `4-д` ✗, `24-т`, `25-ын`,
  `1990-ээд`, `2024-нд`, `100-д` ✓. (spylls wrongly rejects all multi-digit forms.)
- Latin look-alike inside Cyrillic (`мoнгол`, Latin o) → flagged, suggests `монгол`.
- Proper nouns: `Улаанбаатар` ✓, `улаанбаатар` ✗.
- Hyphenated pairs: `сайн-сайхан` accepted via per-part check (dict-mn has `BREAK 0`).
- `руу`/`рүү` accepted via `supplement.dic`.

## 2. Responsiveness

| Measurement | Value |
|---|---|
| Dictionary load (Node, WASM) | 188 ms, +83 MB RSS |
| Lookup | 18 µs average |
| Suggestion | p50 36 ms, p90 137 ms |
| Check 23.7 k-char text (tokenize + lookup) | 13 ms |
| Chrome: first underline after typing starts (cold: offscreen doc + dictionary load) | ≈ 650 ms |
| Chrome: underline update after a keystroke (warm) | ≈ 370 ms (350 ms debounce) |
| Chrome: 400-paragraph, 38 480-char rich document, focus → all 8 underlines | ≈ 30 ms |
| Office pane (Chrome, local HTTP, gzip): page load → first results | ≈ 760 ms |

## 3. Formatting, caret, undo (Chrome, extension e2e)

| Check | Result |
|---|---|
| Word inside `<b>` corrected → still bold; other paragraph (`<i>`) byte-identical | ✅ |
| Caret inside the word → after correction sits at end of new word, inside `<b>` | ✅ |
| Caret elsewhere in a textarea (a selection on a later word) → preserved, shifted | ✅ |
| Page editor receives a **trusted** `input` event (`insertText`) | ✅ |
| Ctrl+Z restores the original word (rich editor and textarea) | ✅ |
| Mirror underline lies within textarea bounds over the word | ✅ |
| No DOM nodes added to the page's editor for highlighting | ✅ (Highlight API) |

## 4. Privacy

| Check | Result |
|---|---|
| `type=password`, `autocomplete=one-time-code`, `spellcheck=false` editor: typed typo → no overlay, no highlight | ✅ e2e |
| No network access: manifest has no host permissions; engine code audited (no `fetch` except package-local files, no `eval`) | ✅ review |
| Personal dictionary persisted only in `chrome.storage.local`; "ignore" not persisted | ✅ e2e |
| Outlook: never writes unless the current selection equals the flagged word | ✅ simulated |

## 5. Office task panes (simulated — scripted Office.js in real Chrome)

| Check | Result |
|---|---|
| Engine worker loads dict-mn over HTTP inside a task pane | ✅ |
| Word: critique annotations with correct `start`/`length` per paragraph, ≤ 3 suggestions, manifest resource IDs | ✅ |
| Word: replacing the 2nd of two substring occurrences edits exactly that one; selection untouched | ✅ |
| Word: re-check re-annotates only the changed paragraph | ✅ |
| Word pop-up "Accept" applies once (idempotent if Word already applied it) | ✅ |
| Word without WordApi 1.7: list-only, no annotation calls | ✅ |
| Outlook: quoted thread excluded, subject checked, `bodyMode: HostConfig` requested | ✅ |
| Outlook: writes via `setSelectedDataAsync`, keeps selection whitespace; refuses mismatched selection | ✅ |

These prove our logic is self-consistent against the documented API shapes;
they do **not** prove real Word/Outlook behaviour.

## 5b. Windows installer (`npm run test:installer`)

Runs the real `MongolianSpellcheckSetup.exe` with `/silent /nobrowser`, files redirected to a
temp folder and registry to `HKCU\Software\MnSpellTest` (deleted afterwards).

| Check | Result |
|---|---|
| Default build (browser parked, no host): installs nothing, exit code 3, writes nothing | ✅ |
| Office pilot build: `WEF\Developer\{add-in id}` = installed manifest; Outlook manifest points at the host; MIT LICENSE + notices shipped; no extension files | ✅ |
| Marketplace build writes Word `AutoInstallAddins\Word` `AssetIds` (and no dev key) | ✅ |
| Un-parked browser build: extension files (no source maps), Chrome external-extension `update_url` | ✅ |
| `/uninstall` removes every journaled value/key and the folder | ✅ |
| Re-install restores our files and keeps files it did not create | ✅ |
| **Collision regression:** foreign program in the folder, foreign values next to ours and a foreign value where ours goes — all intact after install + uninstall; the replaced value is restored | ✅ |
| **Collision regression:** refuses to install when another program owns the uninstall entry (exit 2, nothing written) | ✅ |
| GUI renders (offscreen capture, Mongolian text) | ✅ |
| Not tested: clicking through the GUI; Chrome's enable prompt; Word picking up the keys; SmartScreen on a downloaded copy | — |

## 6. Defects found by testing and fixed

1. E-mail addresses with Cyrillic local parts were not skipped (ASCII-only `\w`) — fixed with Unicode classes.
2. Hunspell `add_dic` re-reads the `.aff`; it was unmounted too early ("cannot open") — fixed ordering; regression test added.
3. Clicking a button on the suggestion card re-triggered caret detection and could reopen the card on a stale issue — fixed.
4. Caret at the first character of a word stayed before the corrected word in textareas but not in rich editors — unified.
5. 2018 build: a heuristic look-alike forbid would have rejected common words (`өөрсөд`, `будуулах`, `гранит`); replaced by evidence-only forbids (book × marks, numbered principles) with a review list.
6. 2018 build: a comment line inside the `REP` table shifted Hunspell's table parsing — removed; test asserts no table errors.
7. Installer: `&` in a label was swallowed as a mnemonic; form showed min/max buttons — fixed.
8. **Installer name collision (real incident, 2026-11-06).** The first installer builds used the
   name "MnSpell" for their folder, uninstall entry and settings key. On the owner's PC an
   unrelated program "MnSpell 1.0.2" already used all three. Running that build (twice) put its
   files into the other program's folder, deleted the other program's `HKCU\Software\MnSpell`
   key (losing its `AutostartConfigured` flag) and replaced its "Apps & features" entry with one
   whose uninstall would have deleted the whole folder. No files of the other program were lost.
   *Repair (with the owner's consent):* registry exported to `repair-backup-2026-11-06/`, the four
   installer items moved there, the journal key removed, and the other program's uninstall entry
   restored (name taken from its own executable, `"MnSpell.exe" --uninstall`, InstallDate and
   EstimatedSize from values read before the second run). *Fix:* distinct names, refuse a foreign
   uninstall entry, journal and restore replaced values, delete only recorded files; two
   regression tests reproduce the collision.

## 7. Not verified / known limitations

- **Real Gmail and Outlook on the web** compose editors (need signed-in manual test).
- **Edge** (automation blocked on this PC), macOS/Linux browsers.
- **Real Word/Outlook**: whether `insertText("Replace")` keeps run formatting in every case,
  whether Word applies the pop-up suggestion itself, critique offsets in paragraphs
  with fields/content controls/hidden text, Outlook HTML normalisation, classic Outlook timing.
- Word on perpetual licences shows no squiggles (Microsoft limitation, undetectable).
- Outlook cannot underline in the message body (no API); fixing requires selecting the word.
- Words split by inline elements inside a word (`Мон<b>гол</b>`) are checked as one word;
  replacement inherits the formatting of the first part.
- Single-letter words and ALL-CAPS abbreviations are not checked (by design, configurable).
- Keyboard-only access to the suggestion card (no shortcut yet).
- Memory: ~80 MB for the engine per browser profile and per open Office task pane.
- Firefox/Safari ports, Outlook warn-on-send (Smart Alerts) are planned, not built.
- 2018 dictionary: inflections of 2018 words follow dict-mn's suffix rules for an
  analogous word; 1.15 н-stem genitives (`суулганы`, `уурганы`) are still the most
  frequent remaining flags in 2018 prose. 170 look-alike pairs await linguist review.
- Installer: unsigned (SmartScreen warning); pilot mode needs the user to enable
  Developer mode; store/Marketplace modes need published IDs before they can be tried.

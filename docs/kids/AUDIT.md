# Repository audit, December 2026

Baseline before the change (commit 1b89c12): type check clean, 124 tests and 7 kids' browser tests passing.

**Found**: one repository with five products sharing one spelling core (Office add-ins, browser extension,
desktop app, Android app, kids' game). The shared core, engine and dictionaries are well separated. An
unused-code scan (knip) found almost nothing dead.

| Finding | Done |
|---|---|
| The kids' game was one 455-line script tied to global ids, with 115 lines of CSS inside its page | Now a module, `mountSpelling()`, with its template, styles and page apart |
| Its own copies of shuffle, tones, reduced-motion check | Removed; shared `ui/` and `core/` |
| Folder named `src/games`, tests and tools named after it | `src/kids`, `test/kids`, `tools/kids`, one folder per concern |
| Dark theme only in the game, emoji owl as mascot | One daylight look and one mascot across the app |
| README said the same thing twice about ANDROID.md | Fixed |
| Offline worker answered part-requests with whole files, which stops sound in Safari | Answers with parts (206) |

**Left alone on purpose**

- `tools/eval/analyze_gaps.ts` is called by nothing, but it is a documented tool run by hand.
- `supplement.dic`, `LICENSE`, `README_mn_MN.txt` exist twice, once per dictionary: each ships separately.
- No dependency was unused. None was added: the app needs no framework, and drawing, dragging and
  repetition took about 1,500 lines of our own.
- Script names (`build:games`, `test:games`), the output folder `dist/games` and both storage keys: other scripts,
  the published site and children's saved progress depend on them.
- Office, extension, desktop and installer code: not part of this work.

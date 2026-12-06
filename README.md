# Монгол үг шалгагч — Mongolian Spellcheck

Mongolian (Cyrillic) spellchecking for **Chrome/Edge (incl. Gmail and Outlook
on the web)** and **Microsoft Word / Outlook** add-ins, built on the
[dict-mn](https://github.com/bataak/dict-mn) Hunspell dictionary and real
Hunspell compiled to WebAssembly. Everything runs locally — no text leaves the device.

| Deliverable | Where |
|---|---|
| Source assessment | [docs/SOURCE_ASSESSMENT.md](docs/SOURCE_ASSESSMENT.md) |
| Architecture & local-vs-backend decision | [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) |
| Compatibility matrix | [docs/COMPATIBILITY.md](docs/COMPATIBILITY.md) |
| Installation | [docs/INSTALL.md](docs/INSTALL.md) |
| Test report & limitations | [docs/TEST_REPORT.md](docs/TEST_REPORT.md) |

## Status

- **Spelling standard:** the 2018 «Монгол хэлний зөв бичих дүрмийн журамласан толь»
  (`dictionaries/mn_MN_2018`, generated from dict-mn + the 2018 book; 100 % of its headwords).
- **Word / Outlook add-in (current focus):** built; logic tested in Chrome against a
  scripted Office.js; not yet run inside real Word/Outlook (needs an HTTPS host).
- **Windows installer** `MongolianSpellcheckSetup.exe` (`npm run build:installer`): per-user, no admin.
  Installs the Word/Outlook add-in once `addin_base_url` is set in `installer/installer.ini`
  (see [docs/INSTALL.md](docs/INSTALL.md)).
- **Browser extension (Chrome/Edge): parked** by the owner on 2026-11-06. Code and its 7
  end-to-end tests are kept and still pass; the installer leaves it out
  (`include_browser_extension=false`).

## Quick start

```powershell
npm install
npm run build          # dist/extension, dist/office
npm test; npm run test:engine; npm run test:e2e
npm run test:games     # spelling games agree with the checker
```

Load `dist/extension` via `chrome://extensions` → Developer mode → Load unpacked.
Office sideloading: see [docs/INSTALL.md](docs/INSTALL.md).

## Layout

```
src/core/        tokenizer, session (personal dict / ignore / cache), RPC protocol
src/engine/      Hunspell WASM adapter + browser loader
src/extension/   MV3: background (storage), offscreen (engine), content script, options
src/office/      engine worker, Word task pane, Outlook task pane, XML manifests
dictionaries/    dict-mn (unmodified, MPL-2.0) + supplement.dic (documented additions)
tools/eval/      PDF corpus extraction, spylls baseline, engine evaluation (local data only)
test/            unit, engine integration, real-browser e2e, games backtest
```

## Licences

Project code and docs: **MIT** ([LICENSE](LICENSE)). Dictionary files
(`dictionaries/`, dict-mn and the derived 2018 build): MPL-2.0 — required because
they are dict-mn files. Hunspell: MPL 1.1/GPL 2/LGPL 2.1; `@farscrl/hunspell-wasm`: MIT.
See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). The 2018 dictionary PDF is
not redistributed; words derived from it are (see that file).

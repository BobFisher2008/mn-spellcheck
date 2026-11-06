# Architecture

## Overview

```
                 ┌──────────────────── shared core (src/core, src/engine) ────────────────────┐
                 │ tokenizer.ts  Mongolian word/numeral tokens with UTF-16 offsets             │
                 │ session.ts    personal dictionary, ignore list, LRU cache, hyphen fallback  │
                 │ protocol.ts   typed RPC (check, checkMany, suggest, addWord, ignore, …)     │
                 │ engine/       Hunspell 1.7.3 → WebAssembly  +  dict-mn  +  supplement.dic    │
                 └──────────────▲───────────────────────────────▲──────────────────────────────┘
                                │ chrome.runtime messages        │ Worker postMessage
   Browser extension (MV3)      │                                │      Office add-in (task panes)
 ┌──────────────────────────────┴───────┐        ┌───────────────┴──────────────────────────────┐
 │ offscreen.html  hosts engine (1/profile)│      │ engine/worker.js  hosts engine (1/pane)       │
 │ background.js   settings, personal dict │      │ word/taskpane     list + Word annotations     │
 │ content.js      per page:               │      │ outlook/taskpane  list + selection-based fix  │
 │   rich editors → CSS Custom Highlights  │      └───────────────────────────────────────────────┘
 │   textarea/input → mirror overlay       │
 │   suggestion card → execCommand insert  │
 └─────────────────────────────────────────┘
```

Everything in the shared core is host-agnostic TypeScript with no DOM or
extension APIs; it is unit-tested in Node and reused unchanged by both hosts.

## Engine choice

| Option | Verdict |
|---|---|
| **Hunspell 1.7.3 compiled to WASM** (`@farscrl/hunspell-wasm`) | **Chosen.** Same engine as LibreOffice/Firefox/Thunderbird, so behaviour matches dict-mn's other integrations. Loads dict-mn in ~190 ms, ~80 MB RAM, 18 µs/lookup. MIT wrapper, WASM embedded in JS (no fetch, no eval), npm provenance verified. |
| nspell / Typo.js / zspell | Expand all forms at load — infeasible (~2.5 billion forms). |
| Nuspell / Spellbook | Throw on dict-mn's COMPOUNDRULE syntax. |
| spylls (Python) | Correct but 4.4 s load, ~1 s per suggestion; needs a Python backend. Kept as the test oracle. |
| Own Emscripten build of Hunspell 1.7.6 | Better long-term (latest release, lower load memory). Not done: installing the Emscripten toolchain was blocked in this session. Recommended follow-up; the `SpellEngine` interface makes it a drop-in swap. |

Differential test: on ~47 000 words from the 2018 dictionary, the WASM engine
and spylls disagree on exactly one word, so the coverage figures describe the
dictionary, not an engine quirk.

## Local vs backend processing

**Decision: local only.** No component sends text anywhere.

| | Local (chosen) | Backend service |
|---|---|---|
| Privacy | Text never leaves the device; no consent flow needed; easier Web Store / admin approval | E-mail and document text leaves the device: needs explicit consent, a privacy policy, data-processing terms, TLS, retention rules |
| Latency | 18 µs lookup; underline ≈ debounce (350 ms) | + network round trip per check |
| Offline | Works | Fails |
| Cost / ops | None after download | Hosting, scaling, monitoring, security patching |
| Download | 18 MB dictionary in the extension package; 1.75 MB gzipped for the add-in (cached) | Small client |
| Updating the dictionary | Ship a new extension/add-in build | Instant server-side |
| Memory | ~80 MB once per browser profile / per open task pane | Minimal on client |

A backend would only pay off for features Hunspell cannot provide (context-aware
grammar, ML ranking). If one is ever added, it must be opt-in with an explicit
consent screen and off by default; the protocol layer already isolates the
engine so that could be added as a separate method without touching hosts.

## Browser extension (Chrome/Edge, Manifest V3)

- **Where the engine lives.** MV3 service workers are stopped after ~30 s idle,
  which would reload the dictionary repeatedly. The engine therefore runs in an
  **offscreen document** (reason `WORKERS`; no lifetime limit; one per profile).
  The service worker only owns storage and creates the offscreen document on demand.
- **Highlighting.**
  - `contenteditable` (Gmail, Outlook on the web, CMS editors): **CSS Custom
    Highlight API** — ranges are registered, the page DOM is never modified, so
    formatting, the editor's internal model, and the caret are untouched.
    Verified: highlights registered from the content script's isolated world
    render on the page.
  - `<textarea>` / `<input type=text|search>`: Highlight API cannot reach form
    controls, so a transparent **mirror overlay** (in the extension's shadow
    root, `pointer-events:none`) reproduces the control's layout and underlines.
- **Correction.** Only from the suggestion card. The word is selected and
  replaced with `document.execCommand("insertText")`, which makes the page's
  editor receive a trusted `beforeinput`/`input` (so Gmail-like editors update
  their model) and keeps native undo. Formatting of the word is inherited.
  Caret rule: if the caret was inside/touching the word it ends after the new
  word; otherwise it is restored, shifted by the length change.
- **What is never read.** `type=password/email/url/tel/number/…`, fields with
  `autocomplete` of passwords/OTP/cards/usernames, names like `password/otp/pin/
  card/cvv`, `aria-hidden`, `spellcheck="false"` (except on known mail hosts that
  disable the browser checker), `data-mn-spell="off"`, code/pre blocks, quoted
  replies (`blockquote`, `.gmail_quote`, Outlook reply markers).
- **Permissions.** `storage`, `offscreen`, `scripting`; content scripts only on
  Gmail and Outlook on the web. "All websites" is an **optional** host
  permission requested from the options page with the browser's own prompt.
  No `host_permissions`, no network access, no remote code.
- **Stored data.** Settings and the personal word list in `chrome.storage.local`
  (this device). "Ignore" lists live only in page memory.

## Office add-in (Word, Outlook)

- One static web app (`dist/office`) + two XML manifests. XML ("add-in only")
  manifests were chosen because the unified manifest is not supported by
  Outlook on Mac or perpetual Office.
- The engine runs in a **Web Worker** inside the task pane; dictionary files are
  fetched from the add-in's own origin (1.75 MB gzipped, HTTP-cached).
- **Word** (progressive, detected at runtime):
  WordApi 1.3 list + replace from the pane → 1.6 auto re-check on paragraph
  events → 1.7 native squiggles via critique annotations (not saved in the
  file, no content/formatting change) → 1.8 suggestions in Word's own pop-up
  card (≤ 3 shown). On perpetual licences Word accepts annotation calls but draws
  nothing and this is undetectable — the pane list is the fallback.
  Replacement locates the exact occurrence (`paragraph.search` + occurrence
  index) and uses `range.insertText(…, "Replace")`; the selection is not moved.
- **Outlook** (compose): Outlook offers no in-body proofing API, so issues are
  listed in the pane. Body is read as HTML into an inert `DOMParser` document,
  quoted thread removed (`#appendonsend`, `#divRplyFwdMsg`, `bodyMode:
  HostConfig` on Mailbox 1.14). **Fixes are written only into the user's own
  selection** (`setSelectedDataAsync`) after re-confirming the selection equals
  the flagged word. `body.setAsync` is deliberately not used: it rewrites the
  whole body, moves the cursor and cannot be undone on classic Windows/Mac.
  Permission is `ReadWriteItem` (current item only).

## Dictionary variants

| Variant | Standard | Used when |
|---|---|---|
| `dictionaries/mn_MN_2018` (generated) | 2018 «журамласан толь» | **default** in every build |
| `dictionaries/mn_MN` (upstream dict-mn, unmodified) | Damdinsüren & Osor 1983 | `DICT=mn_MN npm run build` |

`tools/dict/build-2018.ts` regenerates the 2018 variant from upstream + data
extracted from the 2018 PDF, verifies it with the real engine (every headword
accepted, every printed inflection generated, every forbidden spelling
rejected) and writes `CHANGES.tsv` (one line per change, with its evidence).
The `.aff` keeps upstream rules and gains `REP` entries so a superseded
spelling suggests its 2018 form first.

## Windows installer

`installer/MnSpellSetup.cs` (C# 5, compiled with the `csc.exe` that ships with
Windows, so no toolchain to install) → `MongolianSpellcheckSetup.exe` with the Office
manifests (and, if un-parked, the extension) embedded. Per-user, no admin: files in
`%LOCALAPPDATA%\Programs\MongolianSpellcheck`, an "Apps & features" entry, and only the
registry values Chrome/Office document or honour for unmanaged users (Word
`AutoInstallAddins` for Marketplace IDs or the developer sideload key for pilots; Chrome
external-extension key for store IDs).

Safety rules (added after an early build used the name "MnSpell", collided with an
unrelated program of the same name and overwrote its uninstall entry and settings key):

- distinct names (`MongolianSpellcheck` folder, uninstall key and settings key);
- refuses to install if another program owns the uninstall entry;
- every registry write is journaled under `HKCU\Software\MongolianSpellcheck\Setup`
  **with the value it replaced**; `/uninstall` restores that value instead of deleting it,
  and removes only keys it created once they are empty;
- only files it extracted are deleted; it never overwrites a file it did not create
  and never removes a folder that still contains anything else.

## Maintenance

- Dictionary update: copy a new upstream `mn_MN.aff/.dic` into
  `dictionaries/mn_MN/`, run `npm run test:engine` and `npm run eval`, rebuild.
- Engine update: swap `src/engine/hunspell.ts` (single file) — e.g. for an own
  Hunspell 1.7.6 build; re-run the differential evaluation.
- Project additions to the word list: `supplement.dic` + a row in
  `SUPPLEMENT.md` with evidence, and report upstream.

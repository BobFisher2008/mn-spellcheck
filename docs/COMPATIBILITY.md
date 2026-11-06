# Application compatibility matrix

Status legend

| Mark | Meaning |
|---|---|
| ✅ **Tested** | Automated test passed in this session (see TEST_REPORT.md) |
| 🧪 **Simulated** | Our code tested in real Chrome against a scripted stand-in of the host API — *not* in the real host |
| 🔨 **Built, untested** | Code and manifest exist and are expected to work per official docs; not run in that host |
| 📋 **Planned** | Not implemented |
| ⛔ **Unsupported** | Platform does not allow it |

## Browser extension (`dist/extension`, Manifest V3) — parked 2026-11-06

Parked by the owner: not developed further and not shipped by the installer. The
code and its automated tests are kept and still pass; statuses below are as tested.

| Environment | Detect as you type | Underline | Suggestions / ignore / personal dict | Status | Notes |
|---|---|---|---|---|---|
| Chrome 156, Windows 11 — contenteditable (Gmail-like) | yes | CSS Highlight API | card | ✅ Tested | Formatting, caret, native undo, trusted input event verified |
| Chrome 156, Windows 11 — `<textarea>`, `<input type=text>` | yes | mirror overlay | card | ✅ Tested | Overlay alignment, caret, undo verified |
| **Gmail** (mail.google.com) in Chrome | yes | Highlight API | card | 🔨 Built, untested | Tests use a Gmail-like editor served at a mail.google.com URL; real Gmail compose needs a signed-in manual test |
| **Outlook on the web** (outlook.office.com / live.com / cloud.microsoft) in Chrome/Edge | yes | Highlight API | card | 🔨 Built, untested | We override `spellcheck="false"` on these hosts; editor internals unverified |
| Microsoft Edge 156, Windows | yes | same as Chrome | card | 🔨 Built, untested | Automation could not attach to Edge on this PC (DevTools transport closes, even with no extension). Edge supports `offscreen` (Microsoft docs) |
| Chrome / Edge on macOS, Linux | yes | same | card | 🔨 Built, untested | Same code paths |
| Other websites | yes | same | card | 🔨 Built, untested | Opt-in via options page ("Enable on all websites") |
| Firefox (desktop) | — | — | — | 📋 Planned | This extension needs a port (no `offscreen`; use an event page). **Today:** install the official dict-mn Firefox dictionary add-on, which plugs into Firefox's native spellchecker (red squiggles everywhere, incl. Gmail). Note `::highlight` text-decoration needs Firefox ≥ 146 |
| Safari (macOS/iOS) | — | — | — | 📋 Planned | Requires Safari Web Extension conversion; Highlight API needs Safari ≥ 17.2 |
| Chrome / Edge on Android, iOS | — | — | — | ⛔ Unsupported | No extension support for this use |
| Gmail / Outlook **mobile apps** | — | — | — | ⛔ Unsupported | No extension or compose add-in hooks |
| Content inside closed shadow DOM, cross-origin iframes without the content script | — | — | — | ⛔ Not covered | `all_frames` covers same-extension-matched frames only |

## Office add-in (`dist/office`, XML manifests)

| Host | Min. version for feature | Detect | In-document marking | Suggestions & correction | Status |
|---|---|---|---|---|---|
| Word, Microsoft 365 on Windows | WordApi 1.3 (list); 1.6 (auto re-check, Version 2308); 1.7 (squiggles, 2311); 1.8 (pop-up suggestions, 2405) | on demand + on paragraph change | native critique squiggles | pane list + Word pop-up (≤ 3) | 🧪 Simulated |
| Word on Mac (16.85+ for all tiers) | as above | same | same | same | 🔨 Built, untested |
| Word on the web | as above | same | same | same | 🔨 Built, untested |
| Word on iPad (16.85+) | as above | same | same | same | 🔨 Built, untested |
| Word 2019 / 2021 / 2024 perpetual | WordApi 1.3+ | on demand (+1.6 where available) | **none** (Microsoft: annotations need a Microsoft 365 subscription; calls succeed but draw nothing, undetectable) | pane list | 🔨 Built, untested |
| **Any Outlook with a POP3/IMAP account** (e.g. the owner's asiapharma.mn mailbox on mail.mn) | — | — | — | — | ⛔ Unsupported: Outlook web add-ins need a Microsoft 365, Outlook.com or Exchange mailbox |
| Outlook on the web, new Outlook for Windows | Mailbox 1.3 (1.14 to exclude quoted thread) | on demand / "Check again" | ⛔ no in-body API | pane list; fix via user's selection | 🧪 Simulated |
| Classic Outlook on Windows (Microsoft 365) | Mailbox 1.3 | same | ⛔ | same | 🔨 Built, untested |
| Outlook on Mac | Mailbox 1.3 | same | ⛔ | same | 🔨 Built, untested |
| Outlook iOS / Android | — | — | — | — | ⛔ Unsupported (compose add-ins don't activate on mobile) |
| Outlook warn-on-send (Smart Alerts, Mailbox 1.12) | — | — | — | — | 📋 Planned (classic Windows runs handlers in a JS-only runtime; WebAssembly support there is unverified) |

Office on Windows renders task panes in **Edge WebView2**; Mac/iPad use
**WKWebView**. Both support ES-module workers and WebAssembly (the Chromium
engine was exercised in our tests; WKWebView was not).

## Text and language support

| Item | Status |
|---|---|
| Mongolian Cyrillic (`mn-MN`), dict-mn 2026.09.21 | ✅ |
| Numeral + suffix agreement (`5-ын` ✓ / `5-ийн` ✗, `2024-нд`) | ✅ (via dict-mn suffix classes; bracket COMPOUNDRULEs are ignored by every Hunspell — see SOURCE_ASSESSMENT.md) |
| Latin look-alike letters inside Cyrillic words (`мoнгол` with Latin o) | ✅ flagged, Cyrillic suggestion offered |
| English / Latin-only words | skipped (not checked) |
| ALL-CAPS abbreviations | skipped by default (setting) |
| Traditional Mongolian script | ⛔ Out of scope (dictionary is Cyrillic only) |
| 2018 official orthography («журамласан толь») | ✅ default dictionary; superseded spellings flagged with the 2018 form suggested (book-marked × and numbered principles); 170 weaker pairs pending linguist review |

## Windows installer (`MongolianSpellcheckSetup.exe`)

| Item | Status |
|---|---|
| Per-user install / uninstall, no admin, "Apps & features" entry | ✅ Tested (silent mode, redirected registry & folder) |
| Word: pilot sideload key / Marketplace AutoInstallAddins | ✅ keys written & removed; 🔨 Word's reaction untested (needs an HTTPS host / Marketplace ID) |
| Outlook guided "Add from file" | 🔨 Built, untested |
| No host configured | ✅ installer explains and installs nothing (exit code 3 when silent) |
| Browser extension (parked; `include_browser_extension=true`) | ✅ still tested: files, Chrome store key, uninstall |
| GUI (Mongolian) | ✅ renders (offscreen screenshot); click-through not automated |
| Code signing | 📋 unsigned → SmartScreen warning until signed |
| Windows 10 / 11 | ✅ Windows 11 25H2 tested; needs .NET Framework 4.8 (built into both) |

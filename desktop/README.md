# Desktop add-in for Word and classic Outlook (Windows) — trial

A COM add-in that **Word and classic Outlook load at every start** (no per-session activation),
with a «Монгол → Үг шалгах» ribbon button and a side panel listing misspelled words with
suggestions. It exists because, on this office's setup:

- the Office **web** add-in's button disappears after every Word restart unless it is installed
  through Microsoft Marketplace or admin deployment, and
- Outlook web add-ins **never** load for POP3/IMAP mailboxes (the office mail is POP3 on mail.mn).

A COM add-in has neither limit. Windows only, desktop Word and classic Outlook only.

## Build

Needs Visual Studio 2022 Build Tools with the C++ workload (MSVC) — already on the dev PC.

```powershell
npm run build:desktop     # -> dist\desktop\  (≈10 s; Hunspell is rebuilt only when its sources change)
npm run test:desktop      # parity with the TypeScript/WASM engine (desktop\tests\parity-cases.txt)
```

| Output | What |
|---|---|
| `MongolianSpellcheck.Desktop.dll` | the add-in (.NET Framework 4.8, AnyCPU, late-bound Office COM — no interop assemblies) |
| `x64\libhunspell.dll`, `x86\libhunspell.dll` | Hunspell **1.7.3**, same commit as the WASM engine, static CRT (no VC++ redistributable) |
| `MongolianSpellcheckDesktopSetup.exe` | per-user installer / uninstaller |
| `dict\`, `icons\`, `licenses\` | 2018 dictionary, ribbon icon, licence texts |
| `tests\Parity-x64.exe`, `Parity-x86.exe` | engine parity checkers (not installed) |

## Install / remove (per user, no administrator)

Run `MongolianSpellcheckDesktopSetup.exe` (or `/silent`). It copies the files to
`%LOCALAPPDATA%\Programs\MongolianSpellcheckDesktop` and registers. Restart Word/Outlook if they
were open. Remove from **Settings → Apps → «Монгол үг шалгагч (Word, Outlook)»**, or run
`MongolianSpellcheckDesktopSetup.exe /uninstall [/silent]`. Exit codes: 0 ok, 1 error,
2 files in use (close Word/Outlook), 3 cancelled, 4 refused because a key or folder it would
write belongs to another program (nothing changed).

Safety rules (after the earlier MnSpell name collision): our keys carry the value
`MnSpellDesktopOwner=MongolianSpellcheckDesktop`; install refuses if any target key/folder is
owned by something else; uninstall deletes only keys it can prove are ours and only the files
listed in `installed-files.txt`, then removes folders only if empty (never `rmdir /s`).
Tested 2026-11-06: foreign key → install exit 4, key untouched, uninstall skips it; a user file
in the install folder survives uninstall.

Registry layout (all HKCU), for folding this into the main installer:

| Key | Values |
|---|---|
| `Software\Classes\MongolianSpellcheck.Desktop\CLSID` | `{48488801-8FF1-40E2-B8F7-1AA1D49DB487}` |
| `Software\Classes\MongolianSpellcheck.Pane\CLSID` | `{E6CEB5DE-08BD-4E18-9D37-9EACE9A1A94B}` |
| `Software\Classes\CLSID\{guid}\InprocServer32` (+ `\0.1.0.0`) | `mscoree.dll`, ThreadingModel=Both, Class, Assembly, RuntimeVersion=v4.0.30319, CodeBase=file:///…dll |
| same under the **32-bit view** (`Software\Classes\WOW6432Node\CLSID\…`) | for 32-bit Office |
| `Software\Microsoft\Office\Word\Addins\MongolianSpellcheck.Desktop` | FriendlyName, Description, LoadBehavior=3 (DWORD) |
| `Software\Microsoft\Office\Outlook\Addins\MongolianSpellcheck.Desktop` | same |
| `Software\Microsoft\Windows\CurrentVersion\Uninstall\MongolianSpellcheckDesktop` | Apps entry |

## How it works

- `src/Connect.cs` — IDTExtensibility2 + ribbon (`GetCustomUI`: Word `TabHome`, Outlook compose
  `TabNewMailMessage`, Outlook main window `TabMail` for inline replies) + custom task panes.
- `src/EngineHost.cs` — loads the dictionary on a background thread after the host starts
  (≈300 ms), so Office's add-in startup timer is unaffected. Personal words:
  `%APPDATA%\MongolianSpellcheck\personal-words.txt`. Log: `%LOCALAPPDATA%\MongolianSpellcheck\desktop.log`.
- `src/Tokenizer.cs`, `src/SpellSession.cs` — line-by-line ports of `src/core/tokenizer.ts` and
  `src/core/session.ts`; `npm run test:desktop` fails on any difference.
- `src/Harmony.cs` (port of `src/core/harmony.ts`) — better suggestions for vowel-harmony slips:
  dictionary-validated candidates (о↔ө, у↔ү, whole-word harmony class, one dropped vowel), ranked by
  a harmony-weighted distance and merged with Hunspell's list (`одор` → **өдөр** first,
  `хүүхэдаар` → **хүүхдээр**). Benchmark (`node tools/eval/suggest_bench.ts`, 600 typos per type):
  right word 1st for о/ө·у/ү slips 63.0 % → **94.7 %**, suffix-harmony slips 79.5 % → **92.0 %**,
  ordinary typos 72.7 % → 72.2 %.
- `src/Rules.cs` (port of `src/core/rules.ts`) — context rules, owner-reviewed 2026-11-06, each with
  must-flag / must-not-flag cases in `test/rules/cases.tsv`: question particle уу/үү/юу/юү (error),
  бэ/вэ (error; undecided after л and ф), repeated function word (hint), spacing around punctuation and
  sentence-initial capital (suggestions). On 148 k words of correct 2018 text: 0 particle / 0 бэ-вэ
  false alarms, ~0.3 spacing/capital hits per 1000 words (mostly real slips or dictionary notation).
- `src/DocChecker.cs` — checks the document paragraph by paragraph; replaces only the
  misspelled word's characters (formatting kept), one undo step («Монгол үг засах»), a caret
  inside the word ends up after the correction. Outlook: checks the subject, and stops at the
  `_MailOriginal` bookmark so the quoted earlier e-mail in replies/forwards is not checked.
- `src/PaneControl.cs` — WinForms side panel (Office hosts it as an ActiveX control).
- Nothing is sent anywhere; no document text is stored.

## Tested (2026-11-06, Windows 11, Microsoft 365 Current Channel 16.0.20527, x64)

| Test | Result |
|---|---|
| Parity vs WASM engine, 23 tricky lines + 5,000 lines of real text, x64 and x86 | flagged words **identical**; suggestions identical except 2–3 of 148 long words where Hunspell's built-in time limit cuts the list shorter (varies run to run) |
| Word: add-in loads at start (3 separate starts) | ✅ every time, dictionary ready in ≈300 ms |
| Word: click ribbon «Үг шалгах» → panel «2 алдаа олдлоо» → click «алдаатай» | ✅ only the word changed, bold kept, italic word and second error untouched, caret after the word, panel → «1 алдаа олдлоо»; Undo/Redo ✅ |
| Classic Outlook, **POP3 mail.mn account**, new e-mail: ribbon button on Message tab | ✅ |
| Outlook: click button → subject + body errors listed → click suggestion | ✅ body word fixed, bold kept, caret after, subject untouched; Undo ✅ |
| Outlook: quoted original (`_MailOriginal`) not checked | ✅ (simulated reply body) |
| Uninstall removes all files and keys; reinstall | ✅ |
| Rules + new suggestions in Word (ribbon click, panel click on «уу», then all other fixes) | ✅ «Сайн байна уу? Чи хэн бэ?», «Би энэ номыг…», «Маргааш», «хотод, бас»; `одор` → **өдөр** first, bold kept; Undo ✅ |
| Rules + new suggestions in classic Outlook (POP3), panel clicks | ✅ particle and `одор` → өдөр fixed, bold kept, caret after; status «1 үгийн алдаа, 1 дүрмийн санал» |
| Parity with the TypeScript rules/suggestions (rule cases, tricky cases, 5,000 real lines), x64 + x86 | ✅ identical rule findings; suggestions identical except the known time-limit cases |

Test e-mails were discarded, never sent or saved.

## Known limits (trial)

- **No red underlines in the text**: Office does not let COM add-ins draw proofing marks. Errors
  are listed in the panel; click a word to jump to it. Re-check with «Дахин шалгах» (no live
  checking while typing yet).
- Checks the main text only (not headers/footers, footnotes, text boxes, comments).
- Not for the **new Outlook** (olk.exe), Outlook/Word on the web, or Mac — they don't run COM add-ins.
- Not yet run inside **32-bit** Office (x86 engine built and parity-tested only).
- Outlook inline replies in the reading pane (button on the Home tab) are implemented but not tested.
- The DLL and setup are unsigned: fine unless Trust Center requires signed add-ins (not set here);
  a downloaded setup shows SmartScreen until signed.

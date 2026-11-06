# Installation

## For non-developer users: `MongolianSpellcheckSetup.exe`

Double-click `MongolianSpellcheckSetup.exe`. It installs **for the current user only, without
administrator rights**, and can be removed from *Settings → Apps → Installed apps*
(«Монгол үг шалгагч»). What it installs depends on `installer/installer.ini`:

| Component | Setting | What the installer does |
|---|---|---|
| Word | `addin_base_url` (HTTPS host of `dist/office`) | pilot: registers the add-in for Word on this PC (Office's developer sideload key). **In every Word session** the user picks *Home → Add-ins → Developer Add-ins → Mongolian Spellcheck*, which opens the pane and adds *Mongolian → Check Mongolian* until Word closes. Verified in real Word 16.0.20527: the key alone adds no button, and neither this route nor a starter document persists across a restart. A persistent button needs the Marketplace route below or admin deployment. |
| Word | `word_marketplace_asset_id` (after Marketplace listing) | Microsoft's supported per-user auto-install; Word asks the user to approve |
| Outlook | `addin_base_url` | opens «Add-ins for Outlook» and tells the user which manifest file to add (Outlook has no other per-user route) |
| Chrome / Edge | `include_browser_extension=true` | **parked** (default `false`): not shown, not shipped |

With no `addin_base_url`, the installer opens but has nothing to install and says so.
For a whole organization, deploying the two manifests from the Microsoft 365 admin
center (Integrated apps) needs no installer at all.

Windows SmartScreen will show **"Windows protected your PC"** for this unsigned exe
(→ *More info → Run anyway*). Signing it with an OV code-signing certificate shows
the publisher name; the warning only disappears after the certificate builds
reputation (Microsoft: weeks / hundreds of installs). Azure Artifact Signing is not
available to Mongolian organizations.

### Release checklist

1. Host `dist/office` on an HTTPS site you control (build it with
   `ADDIN_BASE_URL=https://… npm run build:office`) and put the same URL in `addin_base_url`.
2. Optional: publish the Word add-in to Microsoft Marketplace → `word_marketplace_asset_id`.
3. Optional but recommended: sign `MongolianSpellcheckSetup.exe` (`signtool sign /fd sha256 /tr <timestamp-url> …`).
4. `npm run build:installer` → `dist/installer/MongolianSpellcheckSetup.exe`.
5. (Parked) Browser extension: publish to the Chrome Web Store / Edge Add-ons, put the
   IDs in the .ini and set `include_browser_extension=true`.

IT departments can install silently: `MongolianSpellcheckSetup.exe /silent` (and `/uninstall /silent`).

## 0. Build from source

Requirements: Node.js ≥ 22.18 (tested with 24.20), npm.

```powershell
cd SpellCheck
npm install
npm run build            # -> dist/extension and dist/office
npm test                 # unit tests
npm run test:engine      # Hunspell + dict-mn integration tests
npm run test:e2e         # real-Chrome tests (needs Google Chrome installed)
```

npm 12 blocks esbuild's postinstall script; that is fine — esbuild runs from its
platform package. If `npx esbuild --version` fails, run `npm install-scripts approve esbuild`.

## 1. Browser extension — Chrome / Edge (desktop) — *parked, kept for later*

1. Open `chrome://extensions` (Edge: `edge://extensions`).
2. Turn on **Developer mode**.
3. **Load unpacked** → select the `dist/extension` folder.
4. Open Gmail or Outlook on the web and start typing Mongolian. Misspelled words
   get a red wavy underline; click a word for suggestions, «Алгасах» (ignore on
   this page) or «Толинд нэмэх» (add to personal dictionary).
5. Optional: toolbar icon → «Бүх сайтад зөвшөөрөх» to enable on all websites
   (the browser asks for permission). Per-site off switch and the personal
   dictionary are on the same page.

The first check after the browser starts takes ~0.6 s while the dictionary
loads; after that underlines follow typing with a 350 ms pause.

For a store release, zip the *contents* of `dist/extension` and upload to the
Chrome Web Store / Edge Add-ons dashboard. The Chrome Web Store requires a
privacy policy and data-handling disclosure even for local processing
(the extension reads page text locally, stores only user-added words, transmits nothing).

## 2. Firefox

Install the official dictionary add-on from the dict-mn project:
https://addons.mozilla.org/firefox/addon/dict-mn/ — then right-click any text
field → Languages → Mongolian. Firefox's built-in spellchecker then underlines
Mongolian everywhere, including Gmail. (A port of this extension to Firefox is
planned, see COMPATIBILITY.md.)

## 3. Office add-in — local testing (sideloading)

Office requires the add-in to be served over **trusted HTTPS**.

```powershell
npx office-addin-dev-certs install   # creates and TRUSTS a developer root CA (valid 30 days)
npm run build:office
npm run serve:office                 # https://localhost:3000
```

> `office-addin-dev-certs install` adds a certificate authority to your
> Windows trust store. Remove it when done: `npx office-addin-dev-certs uninstall`.

### Word on Windows (desktop)

Either:
- `npx office-addin-debugging start dist/office/manifests/manifest-word.xml desktop --app word`
  (registers the manifest for sideloading and opens Word; undo with `... stop ...`), or
- Shared-folder catalog: share a folder containing `manifest-word.xml`, add its
  `\\machine\share` path under Word → File → Options → Trust Center → Trust
  Center Settings → Trusted Add-in Catalogs (tick "Show in Menu"), restart Word,
  then Home → Add-ins → Advanced → Shared Folder.

Then, **in each Word session**: **Home → Add-ins → Developer Add-ins → Mongolian Spellcheck**.
This opens the pane and adds **Home → Mongolian → Check Mongolian** until Word is closed
(sideloaded add-ins do not keep their ribbon button across restarts — verified 2026-11-06).

### Word on the web

Open a document → Home → Add-ins → More Settings → **Upload My Add-in** →
`dist/office/manifests/manifest-word.xml`. (The browser must trust the localhost
certificate.)

### Outlook (new Outlook for Windows, Outlook on the web, classic Outlook, Mac)

1. Go to https://aka.ms/olksideload (opens Outlook on the web's add-in dialog).
2. **My add-ins → Custom Addins → Add a custom add-in → Add from File** →
   `dist/office/manifests/manifest-outlook.xml`.
3. Compose a new message → **Check Mongolian** in the ribbon / "…" menu.
4. To fix a word: double-click it in the message, then click a suggestion in the pane.

Classic Outlook on Windows can take a while to show a newly sideloaded add-in.
Outlook mobile does not run compose add-ins.

## 4. Office add-in — production deployment

1. Host `dist/office` on any static HTTPS origin your users can reach
   (company web server, Azure Static Web Apps, GitHub Pages, …):
   ```powershell
   $env:ADDIN_BASE_URL = "https://spell.example.mn/addin"; npm run build:office
   ```
   Only static files are served; document/e-mail text never reaches the host.
   Serve `.dic`/`.aff` with gzip (1.75 MB instead of 18 MB) and long caching.
2. Deploy the two manifests from `dist/office/manifests/` through the
   **Microsoft 365 admin center → Integrated apps** (centralized deployment),
   or publish to Microsoft Marketplace.

## 5. Dictionary: 2018 standard (default) and updates

Builds ship `dictionaries/mn_MN_2018` (dict-mn aligned to the 2018
«журамласан толь»; see its README). `DICT=mn_MN npm run build` ships upstream
dict-mn instead.

To take a new upstream dict-mn release: copy its `mn_MN.aff`/`mn_MN.dic` into
`dictionaries/mn_MN/`, then (with the 2018 PDF in the project root)
`python tools/eval/extract_pdf_corpus.py && npm run dict:2018 && npm run test:engine && npm run eval:compare && npm run build`.

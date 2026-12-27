# Android app: «Зөв бичье!» (letters and spelling for first graders)

An offline Android app made from the kids' app (`src/kids`): Letter Learning, small games and the
spelling game. One WebView shows the page bundled in the APK. The app has **no INTERNET permission**, network loads are blocked, and only
the app's own pages can be opened. Progress (level, stars) is kept on the device only.

## The spelling game

Letter Learning is described in [kids/CURRICULUM.md](kids/CURRICULUM.md). The spelling game has 10 levels, from letters to spelling rules. Questions and answers come from the checker
(`tools/kids/build-bank.ts`: Hunspell with the 2018 dictionary, plus `src/core/rules.ts`):

| Level | Game | Rule / skill |
|---|---|---|
| 1 Эхний үсэг | first letter of the pictured word (2 options) | letters |
| 2 Зураг, үг | word for the picture (2 options) | reading a word |
| 3 Үг угсар | spell a 2–3 letter word from tiles | spelling out |
| 4 Үсэг нөх | missing vowel (wrong vowels are rejected by the dictionary) | vowels |
| 5 Урт үг угсар | spell a 4–5 letter word from tiles | spelling out |
| 6 Урт эгшиг | long or short vowel (муур / мур) | long vowels |
| 7 Зөв бичлэг | right spelling among vowel-harmony slips | vowel harmony |
| 8 уу, үү | question particle уу/үү/юу/юү | `question-particle` rule |
| 9 бэ, вэ | бэ after в, м, н; otherwise вэ | `be-ve` rule |
| 10 Том үсэг | a sentence starts with a capital letter | `sentence-capital` rule |

- **Placement test** (no age asked; method, sources and simulation: [PLACEMENT.md](PLACEMENT.md)):
  starts at level 3; each level is a pass/fail decision by a sequential probability ratio test that
  allows for lucky guesses (2–6 questions); failed levels move the test down, passed ones up, and it
  stops at two failed levels in a row. "Алгасах" (or the back button) skips it: start at level 1.
- **Levels up and down:** a round has 5 questions; only first-try answers count. 5 right = 3 stars,
  4 = 2, 3 = 1. 4 or 5 right opens the next level and gives a sticker; 2 or fewer in two rounds in a
  row moves the child back one level (the harder one stays open).
- Pictures are emoji; sounds are short tones made on the device (can be muted). There is no spoken
  word until a person has recorded the voice ([kids/VOICE.md](kids/VOICE.md)).
- Only everyday words from `src/kids/spelling/words.ts`; `npm run test:games` fails if any word in the
  game or its texts is unknown to the dictionary or breaks a rule.

## Build

Needs Node 22.18+, a JDK 17+ and the Android SDK (Android Studio provides both; the script finds
them, or set `JAVA_HOME` / `ANDROID_HOME`). Gradle is downloaded by the wrapper on first build.

```powershell
npm run build:android            # -> dist/android/zov-biche-debug.apk
npm run build:android:release    # -> dist/android/zov-biche-release(-unsigned).apk
npm run release:android          # publish the signed APK to the public download page (below)
```

The debug build is a separate test app («Зөв бичье! тест»): it installs beside the released one and has its
own progress. Install on a phone: `adb install -r dist/android/zov-biche-debug.apk`, or copy the APK to the phone
and open it (allow "install unknown apps").

**Signed release** (for Google Play or sharing): create a keystore once, then add
`android/keystore.properties` (gitignored):

```
storeFile=zov-biche.jks
storePassword=...
keyAlias=zov-biche
keyPassword=...
```

```powershell
keytool -genkeypair -v -keystore android/zov-biche.jks -alias zov-biche -keyalg RSA -keysize 2048 -validity 10000
```

`storeFile` is relative to `android/`. **Keep a backup of `android/zov-biche.jks` and
`android/keystore.properties` outside this repository** (both are gitignored). Phones only install an
update signed with the same key. If the key is lost, users must uninstall the app, and lose their
progress, before they can install a new version.

## Download link (public)

This repository is private, so the APK is published in the public repository
[BobFisher2008/zov-biche-app](https://github.com/BobFisher2008/zov-biche-app), which holds only a
download page and the releases:

- Page: https://bobfisher2008.github.io/zov-biche-app/
- Direct link (always the latest version):
  https://github.com/BobFisher2008/zov-biche-app/releases/latest/download/zov-biche.apk

To publish a new version, raise `versionCode` and `versionName` in `android/app/build.gradle.kts`,
say what is new in `android/whats-new.json` (Mongolian, shown on the release page), then:

```powershell
npm run release:android   # signed release build -> GitHub release v<versionName> with zov-biche.apk
```

The script (`build/publish-android.mjs`) refuses to publish without the keystore or with a version
that is already released. It uses the `gh` CLI, which must be logged in.

## Web app: save from a link (no APK)

The same game page is also a web app (like an installable "Pandas drills"-style page): a manifest,
icons (`src/kids/pwa/`) and a service worker that keeps an offline copy of every file. Open
https://bobfisher2008.github.io/zov-biche-app/app/ once with internet, then save it:

- Android (Chrome): ⋮ menu → "Add to Home screen" / "Install app" (the game also shows a 📲 button
  when Chrome offers to install it).
- iPhone (Safari): Share → "Add to Home Screen".

After that it opens from the home screen and plays with no internet. Progress stays in that browser
on that phone (separate from the Android app's).

```powershell
npm run publish:web       # build the page, copy it to app/ of the public repository, push
```

`build/build.mjs games` writes `sw.js` with a hash of the built files as its version, so phones replace
their copy the next time the game is opened online; nothing to bump by hand. In the Android app
(file://) neither the manifest nor the service worker is used.

## Versions

| Version | Code | What is new |
|---|---|---|
| 2.0.1 | 4 | 17 letters redrawn to match printed type ([kids/CONTENT-REVIEW.md](kids/CONTENT-REVIEW.md), «Letter shapes»); all texts in Mongolian |
| 2.0.0 | 3 | Letter Learning (35 letters), four small games, stickers, page for parents and teachers. Silent for now |
| 1.1.0 | 2 | Spelling game, 10 levels |

Progress in the spelling game is kept when 1.1.0 is updated to 2.0.0 (same app id, same storage).

## Tests

```powershell
npm run test:games        # every question agrees with the checker; page texts pass the checker
npm run test:games:e2e    # in Chrome from file://: letters, games, voice, placement, every spelling level
```

## Layout

```
android/                       Gradle project (AGP 9.5, Gradle 9.9 wrapper), Java, no libraries
  app/src/main/java/.../MainActivity.java   WebView, offline settings, back button -> window.mnKidsBack()
build/build-android.mjs        builds the page into dist/android-assets/games, runs Gradle, copies the APK
src/kids/                      the kids' app (see its README)
  spelling/levels.ts           the 10 levels and the texts children see
  spelling/spelling.ts         the game: placement, rounds, stars, stickers, sounds
```

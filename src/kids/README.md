# Kids' app

Plain TypeScript, SVG and CSS; no framework and no runtime dependencies. It runs from `file://` in the
Android app and as an installable web page, so nothing is fetched: data comes in classic scripts, sound
through one `<audio>` element.

```
app/        home.ts (screens), main.ts (which screen, back button), lesson.ts (runs a lesson),
            state.ts (the child's progress in memory), kids.css, index.html, review.html (voice check)
core/       rules with no page in them: mastery.ts, lesson.ts, store.ts          ← tested without a browser
content/    what is taught: alphabet.ts, words.ts, strokes.ts, speech.ts          ← a teacher's review starts here
letters/    activities: meet, trace, quiz (find, listen, review), build, games
spelling/   «Зөв бичье!», a standalone module: mountSpelling(element, options)
adults/     parents' and teachers' page
ui/         dom.ts (buttons, dragging), sound.ts, stage.ts (frame and feedback of every activity), glyph.ts
art/        drawings, the mascot, scenery: all inline SVG drawn for this app
audio/      generated/ (computer voice), recorded/ (a person's voice, wins over generated)
fonts/ pwa/
```

`core` and `content` never import from `ui`, `app` or `letters`. `spelling` uses only `ui`, `art` and
`shuffle` from `core`, so it can be shipped alone (`spelling.html`).

## Conventions

- **Content is data.** A new word is a line in `content/`, a drawing in `art/pictures.ts` and a recording;
  tests fail until all three exist and the word is in the dictionary.
- **The page does not decide what is correct.** Spelling answers come from the checker's bank.
- **Every activity** is an async function `(stage, letter) => Promise<void>`. It asks with `stage.ask`,
  records only first tries with `stage.count`, and answers with `stage.yes` / `stage.no`. If the child
  leaves, the promise it waits for never settles and the activity ends there.
- **Buttons** are made with `button()`: it acts when the finger lifts, because browsers drop the click of
  a child's hurried or sliding tap. Anything draggable can also be tapped.
- **No clocks, lives, red crosses, streaks or lost rewards.** A wrong answer names what was picked and
  lets the child try again; after two misses the answer glows.
- **Nothing depends on reading.** Every instruction is spoken; the ear button repeats it.
- **Saved data**: `mn-kids-letters-v1` (letters) and `mn-spellcheck-kids-v2` (spelling). Never rename
  them or change their meaning; add fields with defaults in `load()`. No names, ages or photos.
- Sizes on the stage are shares of `--s` (the largest square that fits), so one layout serves all screens.
- TypeScript that Node can run as it is (erasable syntax, `.ts` in imports). Comments say why.
- **Mongolian only.** No page carries English, the adults' pages included; a test checks it.
- Mongolian screen text is checked against the dictionary by `test/kids/content.test.ts`.

## Commands

```
npm run build:games       # dist/games, released: silent until a person has recorded every line
npm run build:games:voice # dist/games-voice, computer voice: preview and tests only
npm run test:games        # content, mastery rules, spelling questions
npm run test:games:e2e    # in a real browser (BROWSER_PATH=… to choose it, SHOTS=folder for pictures)
```

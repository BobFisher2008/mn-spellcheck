# Voice

Browsers and phones have no Mongolian voice, so every line is a recording: `content/speech.ts` lists them.

**The recordings in `src/kids/audio/generated/` are a computer voice, for preview.** They come from OronTTS,
marked CC-BY-4.0 by its authors but built on F5-TTS, which may not be used commercially, and its voices were
learnt from volunteers who did not agree to be imitated. Before a public or paid release, use a person's voice.

## Two builds

- `npm run build:games` (`dist/games`, what `publish:web` and the Android build use) is **silent until every line
  has a person's recording**. The mascot's instructions appear in a speech bubble, listening exercises are left
  out, and "which letter does this picture begin with?" takes their place: the child says the word themselves.
  No recordings are in it. Once the last line is recorded, the same command makes the app with a voice.
- `npm run build:games:voice` (`dist/games-voice`) fills in with the computer voice: preview and tests only.

Letters learnt in the silent app keep their progress. When the voice arrives, listening is added to their reviews.

## Recording a person

1. `node tools/kids/voice-script.ts` writes `dist/voice-script/script.html`: print it. 14 pages, 225 lines, about
   an hour, with instructions in Mongolian and a permission form to sign. The doubtful letter sounds come first.
2. The speaker records each page as one file on a phone and names it with the page number (`1.m4a`, `2.m4a` …),
   leaving about two seconds of quiet after every line. After a mistake, that page is read again from the top.
3. `node tools/kids/import-voice.ts <folder>` (needs ffmpeg) cuts the pages into clips in
   `src/kids/audio/recorded/`. It uses a page only if exactly the right number of lines is found, and lists the
   pages to record again. Pages can come in over several days; the app stays silent until the last one.
4. `npm run build:games:voice`, then listen to everything in `review.html` (below). The tool counts lines; it cannot
   hear a wrong word.
5. When every page is in, delete `src/kids/audio/generated/`, its line in THIRD_PARTY_NOTICES.md, and the
   computer-voice sentence on the adults' page.

`docs/kids/voice-script.json` is the script the tool cuts by. If the app's words change later, a test asks for a
new script; import recordings made from the old one first. One clip can also be replaced by hand: save it as MP3 in
`recorded/` under its name from the JSON.

Keep the signed permission outside the repository: it holds a person's name.

## Choosing between two speakers

Before anyone records all 225 lines, children can choose. Two people read the same two pages (36 lines, about ten
minutes): page 1 of the script, and page 20, made for the test from sentences and words of the app. Page 1 holds
single sounds: good for checking pronunciation and the recording, useless for telling which voice a child likes.

1. `node tools/kids/voice-test/pack.ts sheets` writes what to print into `dist/voice-test/`: `speakers.html` (both
   speakers, with permission forms) and `guide.html` (how to run it, the parents' permission).
2. `node tools/kids/voice-test/pack.ts rehearsal` makes the test with the computer voice, for the adult to practise.
3. Put the recordings `А1`, `А20`, `Б1`, `Б20` in one folder outside the repository, then
   `node tools/kids/voice-test/pack.ts page <folder>` makes `dist/voice-test/test.html`: one file, works offline.

Each child plays two minutes with each voice, then chooses four times whom to play with. Which voice comes first, its
pictures, its scarf and its side change from child to child, so that every eight children they even out; a child who
always taps the same side ends level. No name, picture or voice of a child is recorded, and nothing is sent: the
answers stay on the device until the adult copies them.

The rule is fixed beforehand: a voice wins if so many children prefer it that chance alone would do so less than one
time in twenty (18 of 24; those who chose evenly are left out). Otherwise there is no clear difference, and the
speaker who can record everything is the right choice. The test finds big differences only.

## Checking

Open `review.html` of a build (add `/review.html` to its address), play each line, mark ✓ or ✗; the list at the
bottom names the files to redo.

## Making the computer voice again

`python tools/kids/record.py`, then `python tools/kids/sounds.py`; both explain themselves at the top.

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

## Checking

Open `review.html` of a build (add `/review.html` to its address), play each line, mark ✓ or ✗; the list at the
bottom names the files to redo.

## Making the computer voice again

`python tools/kids/record.py`, then `python tools/kids/sounds.py`; both explain themselves at the top.

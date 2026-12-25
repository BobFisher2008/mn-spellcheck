# Voice

Browsers and phones have no Mongolian voice, so every line is a recording: `content/speech.ts` lists them.

**The recordings in `src/kids/audio/generated/` are a computer voice, for preview.** They come from OronTTS,
marked CC-BY-4.0 by its authors but built on F5-TTS, which may not be used commercially, and its voices were
learnt from volunteers who did not agree to be imitated. Before a public or paid release, use a person's voice.

## Recording a person

1. `node tools/kids/clips.ts` prints the script: file name and text of each line (about 330, an hour or two).
2. Quiet room, a warm and unhurried voice, about half a second of silence at most around each line. Letter
   sounds short and pure: «м», not «эм» or «мэ».
3. Save as MP3, mono, with the file name from the list, in `src/kids/audio/recorded/`. That is all: a
   recording there replaces the computer's in the next build. Start with the `sound-…` files.

Written permission from the speaker belongs with the recordings.

## Checking

Open `review.html` of a build (add `/review.html` to its address), play each line, mark ✓ or ✗; the list at the
bottom names the files to redo.

## Making the computer voice again

`python tools/kids/record.py`, then `python tools/kids/sounds.py`; both explain themselves at the top.

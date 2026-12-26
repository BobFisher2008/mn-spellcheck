// The way a person's voice gets into the app: the printed script, and cutting page recordings into clips.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { allClips } from "../../src/kids/content/speech.ts";
import { findLines } from "../../tools/kids/import-voice.ts";
import { html, pages, type Page } from "../../tools/kids/voice-script.ts";
import { loadEngine } from "../../tools/kids/build-bank.ts";

const RATE = 24000;
/** A recording: numbers are seconds of speech (tone) or, when negative, of quiet; with room noise throughout. */
function tape(parts: number[], noise = 0.002): Float32Array {
  const out: number[] = [];
  let seed = 1;
  const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - 0.5; };
  for (const p of parts) for (let i = 0; i < Math.abs(p) * RATE; i++) out.push((p > 0 ? 0.2 * Math.sin(i / 12) : 0) + rand() * noise);
  return Float32Array.from(out);
}

test("the committed script holds every clip once, with today's text", () => {
  const saved = JSON.parse(readFileSync(new URL("../../docs/kids/voice-script.json", import.meta.url), "utf8")) as Page[];
  assert.deepEqual(saved, pages(), "run: node tools/kids/voice-script.ts");
  assert.deepEqual(saved.flatMap((p) => p.lines.map((l) => l.file)).sort(), allClips().map((c) => c.file).sort());
});

test("the printed script is spelled correctly", async () => {
  const engine = await loadEngine();
  const text = html([]).replace(/<style>[\s\S]*?<\/style>/, "") + html(pages()).match(/<p class="how">.*?<\/p>|<h2>.*?<\/h2>/g)!.join(" ");
  const bad = [...new Set(text.match(/[а-яёөү]{2,}/gi))].filter((w) => !["см", "эм", "Ботгод"].includes(w) && !engine.spell(w) && !engine.spell(w.toLowerCase()));
  engine.dispose();
  assert.deepEqual(bad, []);
});

test("lines are cut at the long pauses, not at the short ones inside a line", () => {
  const r = findLines(tape([-1, 0.6, -0.4, 0.5, -0.5, 0.7, -2, 0.08, -1.6, 0.5, -1]), 3);
  assert.ok("cuts" in r);
  const s = r.cuts.map((c) => [c.from / RATE, c.to / RATE]);
  for (const [i, [a, b]] of ([[1, 3.7], [5.7, 5.78], [7.38, 7.88]] as const).entries()) {
    assert.ok(s[i]![0]! <= a && s[i]![0]! > a - 0.15, `line ${i + 1} starts at ${s[i]![0]}`);
    assert.ok(s[i]![1]! >= b && s[i]![1]! < b + 0.2, `line ${i + 1} ends at ${s[i]![1]}`);
  }
});

test("a page with a missing, an extra or a run-together line is refused, never guessed", () => {
  const good = [-1, 0.5, -2, 0.5, -2, 0.5, -2, 0.5, -1];
  assert.ok("cuts" in findLines(tape(good), 4));
  assert.ok("problem" in findLines(tape(good), 5), "one line was skipped");
  assert.ok("problem" in findLines(tape(good), 3), "one line was read twice");
  assert.ok("problem" in findLines(tape([-1, 0.5, -0.2, 0.5, -2, 0.5, -1]), 3), "no pause between two lines");
  assert.ok("problem" in findLines(tape([-5]), 3), "silence");
  // A long breath between two sentences of one line must not stand in for the line that was skipped
  const breath = [-1, 0.6, -1.1, 0.5, -2.1, 0.5, -0.7, 0.6, -2, 0.5, -2.2, 0.4, -1];
  assert.ok("cuts" in findLines(tape(breath), 4));
  assert.ok("problem" in findLines(tape(breath), 5), "one line was skipped, and another holds a long pause");
  assert.ok("problem" in findLines(tape(good, 0.5), 4), "a noisy room");
});

// The narrator test: fair to both voices, honest about small numbers, and correctly spelled.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { allClips } from "../../src/kids/content/speech.ts";
import { picture } from "../../src/kids/art/pictures.ts";
import { lookalikes } from "../../src/kids/content/alphabet.ts";
import { loadEngine } from "../../tools/kids/build-bank.ts";
import { speakerOf } from "../../tools/kids/voice-test/pack.ts";
import { arrange, chance, csv, leftAt, needed, preferred, SETS, tally, TURNS, verdict, type Child, type Voice } from "../../tools/kids/voice-test/plan.ts";
import { guide, speakers, testPages } from "../../tools/kids/voice-test/sheets.ts";

const child = (picks: string, more: Partial<Child> = {}): Child => ({ ...arrange(0), n: 1, age: 4, sex: "", rounds: {}, picks: [...picks] as Voice[], ...more });

test("every line both speakers read is a line of the app", () => {
  const real = new Map(allClips().map((c) => [c.file, c.text]));
  const lines = testPages().flatMap((p) => p.lines);
  assert.equal(new Set(lines.map((l) => l.file)).size, lines.length);
  for (const p of testPages().slice(1)) for (const l of p.lines) assert.equal(real.get(l.file), l.text);
  const sounds = new Set(testPages()[0]!.lines.map((l) => l.text));
  for (const s of SETS) for (const l of s.letters) assert.ok(sounds.has(l), `the sound of ${l} is on page 1`);
});

test("every word shown has a drawing, and no word is in both sets", () => {
  const words = SETS.flatMap((s) => [...s.words]);
  for (const w of words) assert.ok(picture(w));
  assert.equal(new Set(words).size, words.length);
});

test("letters offered together do not look alike", () => {
  for (const s of SETS) for (const l of s.letters) for (const o of [...s.letters, "р", "с"]) if (o !== l) assert.ok(!lookalikes(l).includes(o), `${l} ${o}`);
  for (const l of TURNS) for (const o of ["р", "с", "а", "н"]) assert.ok(!lookalikes(l).includes(o), `${l} ${o}`);
});

test("over eight children neither voice has an advantage", () => {
  const eight = Array.from({ length: 8 }, (_, n) => arrange(n));
  for (const f of [(a) => a.first === "A", (a) => a.scarf === 0, (a) => a.left === "A", (a) => (a.first === "A") === (a.set === 0), (a) => a.first === a.left] as ((a: ReturnType<typeof arrange>) => boolean)[]) assert.equal(eight.filter(f).length, 4);
  assert.equal(new Set(eight.map((a) => JSON.stringify(a))).size, 8);
  for (const a of eight) assert.equal(TURNS.filter((_, t) => leftAt(a, t) === "A").length, 2);
});

test("a child who always takes the same side has no preference", () => {
  const a = arrange(3);
  assert.equal(preferred(child(TURNS.map((_, t) => leftAt(a, t)).join(""))), null);
  assert.equal(preferred(child("AABA")), "A");
  assert.equal(preferred(child("BBBB")), "B");
});

test("chance is counted exactly", () => {
  assert.equal(chance(5, 5), 1);
  assert.equal(chance(5, 0), 0.0625);
  assert.ok(Math.abs(chance(15, 5) - 0.04139) < 1e-5);
  assert.deepEqual([4, 6, 10, 12, 20, 24, 30].map(needed), [null, 6, 9, 10, 15, 18, 21]);
});

test("the result never claims more than the numbers show", () => {
  const some = (a: number, b: number) => [...Array.from({ length: a }, () => child("AAAB")), ...Array.from({ length: b }, () => child("BBBA"))];
  assert.equal(verdict(tally([])), "few");
  assert.equal(verdict(tally(some(4, 1))), "few");
  assert.equal(verdict(tally(some(14, 10))), "none");
  assert.equal(verdict(tally(some(18, 6))), "A");
  assert.equal(verdict(tally(some(5, 19))), "B");
  assert.deepEqual([tally([child("AA"), child("AABB"), child("AAAA")])].map((t) => [t.children, t.A, t.B, t.level]), [[2, 1, 0, 1]], "a child who stopped is not counted");
  assert.equal(csv([child("AABA")], true).split("\n")[1]!.split(",").length, csv([], true).split(",").length);
  assert.doesNotMatch(csv([child("AABB", { sex: "girl" })], true), /[a-z]/i, "the results are in Mongolian");
});

test("recordings are sorted by speaker, whichever keyboard named them", () => {
  assert.deepEqual(["А1.m4a", "A20.mp3", "а1.wav", "Б1.m4a", "B20.m4a", "б 20.ogg", "1.m4a"].map(speakerOf), ["A", "A", "A", "B", "B", "B", null]);
});

test("everything printed or shown is spelled correctly", async () => {
  const engine = await loadEngine();
  const screens = [...readFileSync(new URL("../../tools/kids/voice-test/page.ts", import.meta.url), "utf8").matchAll(/["`>«]([^"`<>]*[а-яёөү]{2}[^"`<>]*)/gi)].map((m) => m[1]).join(" ");
  const text = `${speakers()} ${guide()}`.replace(/<style>[\s\S]*?<\/style>/g, "").replace(/<td class="h">.*?<\/td>/g, "") + `${screens} ` + csv([child("AABB", { sex: "girl" }), child("A", { sex: "boy", scarf: 1 })], true);
  const known = ["см", "эм", "Ботго", "Ботготой", "Ботгыг", "ААББ"];
  const bad = [...new Set(text.match(/[а-яёөү]{2,}/gi))].filter((w) => !known.includes(w) && !engine.spell(w) && !engine.spell(w.toLowerCase()));
  engine.dispose();
  assert.deepEqual(bad, []);
});

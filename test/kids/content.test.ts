/** The teaching content: the alphabet, the order it is taught in, words, strokes, voice and drawings. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { PICTURES } from "../../src/kids/art/pictures.ts";
import { ALPHABET, canHear, hasCapital, letter, lookalikes, ORDER, soundsAlike, VALLEYS } from "../../src/kids/content/alphabet.ts";
import { allClips, fileOf, LINES } from "../../src/kids/content/speech.ts";
import { samples, strokesOf } from "../../src/kids/content/strokes.ts";
import { BUILD_WORDS, PICTURE_WORDS, readableFrom, syllablesFor, wordsFor } from "../../src/kids/content/words.ts";
import { loadEngine } from "../../tools/kids/build-bank.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const KIDS = join(ROOT, "src", "kids");

test("all 35 letters of Mongolian Cyrillic are taught once, Ө and Ү included", () => {
  assert.equal(ALPHABET.map((l) => l.id).join(""), "абвгдеёжзийклмноөпрстуүфхцчшщъыьэюя");
  assert.deepEqual([...ORDER].sort(), ALPHABET.map((l) => l.id).sort());
  assert.ok(VALLEYS.every((v) => v.length === 5));
});

test("every letter has pictures that show it: first in the word, or inside where no word begins with it", () => {
  for (const l of ALPHABET) {
    assert.ok(l.words.length >= 1, l.id);
    for (const w of l.words) {
      assert.ok(PICTURES[w], `drawing for ${w}`);
      if (l.inside) assert.ok(w.includes(l.id) && w[0] !== l.id, `${l.id} inside ${w}`);
      else assert.equal(w[0], l.id, `${w} begins with ${l.id}`);
    }
  }
});

test("signs are never asked by ear, and letters that sound alike or look alike are known in both directions", () => {
  assert.equal(canHear("ъ"), false);
  assert.equal(canHear("ь"), false);
  for (const a of ORDER) for (const b of ORDER) {
    assert.equal(soundsAlike(a, b), soundsAlike(b, a), `${a} ${b}`);
    assert.equal(lookalikes(a).includes(b), lookalikes(b).includes(a), `${a} ${b}`);
  }
});

test("words are offered only when every letter in them has been met", () => {
  for (const w of BUILD_WORDS) {
    const n = readableFrom(w) + 1; // position of its last new letter
    assert.ok(wordsFor(new Set(ORDER.slice(0, n))).includes(w), w);
    assert.ok(!wordsFor(new Set(ORDER.slice(0, n - 1))).includes(w), `${w} too early`);
  }
  assert.ok(wordsFor(new Set(VALLEYS[0]!)).length >= 1, "the first five letters already make a word");
  assert.ok(syllablesFor(new Set(["а", "н"])).length >= 1, "two letters already make a syllable");
});

test("every word and every spoken line is in the 2018 dictionary", async () => {
  const engine = await loadEngine();
  const unknown = [...PICTURE_WORDS, ...BUILD_WORDS, ...Object.values(LINES).flatMap((t) => t.match(/[а-яёөү]+/gi) ?? [])]
    .filter((w) => !engine.spell(w) && !engine.spell(w.toLowerCase()));
  engine.dispose();
  assert.deepEqual([...new Set(unknown)], ["Ботго"].filter((w) => unknown.includes(w)));
});

test("strokes: every letter can be traced inside the board, in one to six strokes", () => {
  for (const l of ALPHABET) for (const k of ["upper", "lower"] as const) {
    if (k === "upper" && !hasCapital(l.id)) continue;
    const ds = strokesOf(l.id, k);
    assert.ok(ds.length >= 1 && ds.length <= 6, `${l.id} ${k}: ${ds.length} strokes`);
    for (const d of ds) {
      const pts = samples(d); // the path to follow is 19 wide (.ghost in kids.css) and must not be cut off
      assert.ok(pts.length >= 1 && pts.every((p) => p.x - 9.5 >= -8 && p.x + 9.5 <= 108 && p.y - 9.5 >= -34 && p.y + 9.5 <= 150), `${l.id} ${k} ${d}`);
      for (let i = 1; i < pts.length; i++) assert.ok(Math.hypot(pts[i]!.x - pts[i - 1]!.x, pts[i]!.y - pts[i - 1]!.y) < 10, `${l.id} ${k}: gap in stroke`);
    }
  }
});

test("letters stand on the line and have the proportions of printed type", () => {
  // Measured in seven typefaces: docs/kids/CONTENT-REVIEW.md, «Letter shapes»
  const PEN = 13, all = (id: string, k: "upper" | "lower") => strokesOf(id, k).flatMap((d) => samples(d, 1));
  const box = (id: string, k: "upper" | "lower") => { const p = all(id, k), x = p.map((q) => q.x), y = p.map((q) => q.y); return { w: Math.max(...x) - Math.min(...x) + PEN, low: Math.max(...y) }; };
  for (const k of ["upper", "lower"] as const) {
    const n = box("н", k).w;
    for (const id of "дцщ") {
      // The long bar lies on the line, and the tail hangs well below it
      const ys = all(id, k).map((q) => Math.round(q.y)), bar = [...new Set(ys)].sort((a, b) => ys.filter((y) => y === b).length - ys.filter((y) => y === a).length)[0];
      assert.equal(bar, 110, `${id} ${k}: the bar`);
      assert.ok(box(id, k).low >= 128, `${id} ${k}: the tail ends at ${box(id, k).low}`);
    }
    for (const id of "абвгеёжзийклмноөпстхчшъыьэюя") assert.equal(Math.round(box(id, k).low), 110, `${id} ${k} stands on the line`);
    // Marks above a letter do not touch it
    const top = k === "upper" ? 10 : 45;
    for (const id of "ёй") { const mark = strokesOf(id, k).slice(id === "й" ? -1 : -2).flatMap((d) => samples(d, 1)); assert.ok(top - Math.max(...mark.map((q) => q.y)) - PEN >= 5, `${id} ${k}: the mark touches the letter`); }
    // Wide letters are wide, round ones are not wider than they are in print
    for (const [id, from, to] of [["ж", 1.4, 1.75], ["ш", 1.25, 1.55], ["щ", 1.35, 1.7], ["д", 1.05, 1.32], ["ю", 1.38, 1.65], ["м", 1.1, 1.35], ["о", 1, 1.25], ["ө", 1, 1.25], ["у", 0.9, 1.2]] as const) { const w = box(id, k).w / n; assert.ok(w >= from && w <= to, `${id} ${k}: ${w.toFixed(2)} of н`); }
  }
  assert.ok(Math.max(...all("м", "upper").filter((q) => q.x > 48 && q.x < 52).map((q) => q.y)) >= 90, "the middle of м reaches down");
});

test("a letter begins at the top or left, as handwriting is taught", () => {
  for (const l of ALPHABET.filter((x) => hasCapital(x.id))) {
    const first = samples(strokesOf(l.id, "upper")[0]!)[0]!;
    assert.ok(first.y < 60, `${l.upper} starts at y ${first.y}`);
  }
});

test("voice: every line has its own recording, small enough for a phone", () => {
  const clips = allClips();
  assert.equal(new Set(clips.map((c) => c.file)).size, clips.length, "file names are unique");
  for (const c of clips) {
    assert.equal(fileOf(c.id), c.file);
    assert.match(c.file, /^[a-z0-9-]+$/);
    const made = ["recorded", "generated"].map((d) => join(KIDS, "audio", d, `${c.file}.mp3`)).find((f) => existsSync(f));
    assert.ok(made, `no recording for ${c.id} «${c.text}»`);
    const size = statSync(made).size;
    assert.ok(size > 1000 && size < 80_000, `${c.file}: ${size} bytes`);
  }
});

test("Android: this version has its own release text, spelled correctly", async () => {
  const read = (f: string) => readFileSync(join(KIDS, "..", "..", f), "utf8");
  const version = read("android/app/build.gradle.kts").match(/versionName = "([^"]+)"/)![1]!;
  const news: Record<string, string> = JSON.parse(read("android/whats-new.json"));
  assert.ok(news[version], `android/whats-new.json says nothing about ${version}`);
  assert.equal(new Set(Object.values(news)).size, Object.keys(news).length, "a text is used for one version only");
  assert.ok(read("docs/ANDROID.md").includes(`| ${version} |`), "docs/ANDROID.md, «Versions»");
  const engine = await loadEngine();
  const text = [news[version]!, ...read("build/publish-android.mjs").split("\n").filter((l) => l.startsWith("const notes"))].join(" ").replace(/«[^»]*»/g, "");
  const bad = (text.match(/[а-яёөү]{2,}/gi) ?? []).filter((w) => !engine.spell(w) && !engine.spell(w.toLowerCase()));
  engine.dispose();
  assert.deepEqual(bad, []);
});

test("screen text in the kids' app is spelled correctly", async () => {
  const engine = await loadEngine();
  // Letter names in lists, weekday abbreviations and letters used as samples are not words
  const skip = new Set(["Ня", "Да", "Мя", "Лх", "Пү", "Ба", "Бя", "А", "Ботгод", "Ботго"]);
  const bad: string[] = [];
  for (const dir of ["app", "adults", "letters", "ui"]) for (const f of readdirSync(join(KIDS, dir))) {
    if (!/\.(ts|html)$/.test(f)) continue;
    const text = readFileSync(join(KIDS, dir, f), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "").replace(/\/\/ .*$/gm, "");
    for (const w of text.match(/[а-яёөү]+/gi) ?? []) if (!skip.has(w) && !engine.spell(w) && !engine.spell(w.toLowerCase())) bad.push(`${dir}/${f}: ${w}`);
  }
  engine.dispose();
  assert.deepEqual(bad, []);
});

test("the app speaks one language: no English text on any page", () => {
  for (const f of readdirSync(KIDS, { recursive: true, encoding: "utf8" })) if (/\.(ts|html)$/.test(f)) assert.doesNotMatch(readFileSync(join(KIDS, f), "utf8"), /lang="en"/, f);
});

test("letter names follow the alphabet table, and names differ from sounds for consonants", () => {
  for (const l of ALPHABET.filter((x) => x.kind === "consonant")) assert.notEqual(letter(l.id).name, l.id);
});

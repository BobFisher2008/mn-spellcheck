/**
 * The shipped kids' question bank (tools/kids/build-bank.ts over src/kids/spelling/words.ts) must agree
 * with the checker item by item, and the game page's own Mongolian text must pass the checker too.
 */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { HunspellEngine } from "../../../src/engine/hunspell.ts";
import { checkRules, expectedBeVe, expectedQuestionParticle } from "../../../src/core/rules.ts";
import { WORDS } from "../../../src/kids/spelling/words.ts";
import { buildBank, cap, capitalSentence, loadEngine, GAME_IDS, TILE_GAMES, type Bank } from "../../../tools/kids/build-bank.ts";
import { LEVELS } from "../../../src/kids/spelling/levels.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
let engine: HunspellEngine;
let bank: Bank;
before(async () => {
  engine = await loadEngine();
  bank = buildBank(engine);
});
after(() => engine?.dispose());

const fill = (prompt: string, value: string) => prompt.replace("___", value);
const all = () => Object.values(bank.games).flat();

test("every game word is in the dictionary, with one picture, and each word and picture appear once", () => {
  assert.deepEqual(WORDS.filter((w) => !engine.spell(w.word)).map((w) => w.word), []);
  for (const w of WORDS) assert.match(w.emoji, /\p{Extended_Pictographic}/u, `${w.word}: ${w.emoji}`);
  assert.equal(new Set(WORDS.map((w) => w.word)).size, WORDS.length);
  assert.equal(new Set(WORDS.map((w) => w.emoji)).size, WORDS.length);
});

test("each game has enough questions, every question has 2 or 3 options and exactly one answer", () => {
  assert.deepEqual(Object.keys(bank.games), [...GAME_IDS]);
  for (const [id, items] of Object.entries(bank.games)) {
    assert.ok(items.length >= (TILE_GAMES.includes(id as never) ? 20 : 50), `${id}: ${items.length}`);
    if (TILE_GAMES.includes(id as never)) continue;
    for (const i of items) {
      assert.ok(i.options.length >= 2 && i.options.length <= 3, `${id} ${i.word}: ${i.options}`);
      assert.equal(new Set(i.options).size, i.options.length, `${id} ${i.word}: duplicate options`);
      assert.equal(i.options.filter((o) => o === i.answer).length, 1);
    }
  }
});

test("picture game: the answer is the pictured word, the other option is another real word", () => {
  for (const i of bank.games.match) {
    assert.equal(i.answer, cap(i.word));
    for (const o of i.options) assert.ok(engine.spell(o));
    for (const o of i.options.slice(1)) assert.notEqual(o[0], i.answer[0], "the other words start with a different letter");
  }
});

test("spell-out games: the tiles are exactly the word's letters, short words first", () => {
  for (const i of bank.games.build) { assert.equal(i.answer, cap(i.word)); assert.deepEqual(i.options, [...i.answer]); assert.ok(i.options.length <= 3); }
  for (const i of bank.games.build2) { assert.equal(i.answer, cap(i.word)); assert.deepEqual(i.options, [...i.answer]); assert.ok(i.options.length >= 4 && i.options.length <= 5); }
});

test("capital letter: a word on its own starts with a capital letter, also when built from tiles", () => {
  const isCap = (w: string) => w[0] === w[0]!.toUpperCase() && w[0] !== w[0]!.toLowerCase() && w.slice(1) === w.slice(1).toLowerCase();
  for (const g of ["match", "build", "build2", "long", "spelling"] as const)
    for (const i of bank.games[g]) for (const o of g === "build" || g === "build2" ? [i.answer] : i.options) assert.ok(isCap(o), `${g}: ${o}`);
  for (const g of TILE_GAMES) for (const i of bank.games[g]) assert.ok(isCap(i.options[0]!) && i.options.slice(1).every((t) => t === t.toLowerCase()), i.options.join(""));
  for (const i of bank.games.missing) assert.ok(isCap(fill(i.prompt, i.answer)), i.prompt);
  for (const i of bank.games.letter) for (const o of i.options) assert.equal(o, o.toUpperCase());
  // Inside a sentence only its first word is capitalized
  for (const g of ["particle", "beve"] as const) for (const i of bank.games[g]) assert.deepEqual(checkRules(fill(i.prompt, i.answer)).filter((f) => f.rule === "sentence-capital"), [], i.prompt);
});

test("missing-vowel game: only the answer makes a dictionary word, and it is the pictured word", () => {
  for (const i of bank.games.missing) {
    assert.equal(fill(i.prompt, i.answer), cap(i.word));
    assert.equal(i.options.length, 3);
    for (const o of i.options) if (o !== i.answer) assert.equal(engine.spell(fill(i.prompt, o)), false, fill(i.prompt, o));
  }
});

test("long-vowel game: the answer is the word, the other option differs by one vowel length and is rejected", () => {
  for (const i of bank.games.long) {
    assert.equal(i.answer, cap(i.word));
    const others = i.options.filter((o) => o !== i.answer);
    for (const o of others) assert.equal(engine.spell(o), false, o);
    assert.equal(Math.abs(others[0]!.length - i.word.length), 1, String(others[0]));
  }
});

test("capital-letter game: the answer passes, the other is corrected to it by the checker", () => {
  for (const i of bank.games.capital) {
    assert.equal(i.answer, capitalSentence(i.word));
    assert.deepEqual(checkRules(i.answer), [], i.answer);
    const other = i.options.find((o) => o !== i.answer)!;
    const f = checkRules(other).find((x) => x.rule === "sentence-capital");
    assert.equal(f && other.slice(0, f.start) + f.replacements[0] + other.slice(f.end), i.answer, other);
  }
});

test("levels: every game is used once, easiest first, and each level has questions", () => {
  assert.deepEqual(LEVELS.map((l) => l.game), [...GAME_IDS]);
  for (const l of LEVELS) assert.ok(bank.games[l.game].length >= 20, l.name);
});

test("first-letter game: the answer is the word's first letter", () => {
  for (const i of bank.games.letter) assert.equal(i.answer, i.word[0]!.toUpperCase());
});

test("spelling game: exactly one option is a dictionary word, and it is the answer", () => {
  for (const i of bank.games.spelling) assert.deepEqual(i.options.filter((o) => engine.spell(o)), [i.answer], i.options.join("/"));
});

test("уу/үү: right answer passes, the other option is corrected to it", () => {
  for (const i of bank.games.particle) {
    assert.equal(i.answer, expectedQuestionParticle(i.word));
    assert.deepEqual(checkRules(fill(i.prompt, i.answer)).filter((f) => f.rule === "question-particle"), [], i.prompt);
    for (const other of i.options.filter((o) => o !== i.answer))
      assert.equal(checkRules(fill(i.prompt, other)).find((f) => f.rule === "question-particle")?.replacements[0], i.answer, fill(i.prompt, other));
  }
});

test("бэ/вэ: right answer passes, the other is corrected, undecided words are not asked", () => {
  for (const i of bank.games.beve) {
    assert.deepEqual(checkRules(fill(i.prompt, i.answer)).filter((f) => f.rule === "be-ve"), [], i.prompt);
    const other = i.options.find((o) => o !== i.answer)!;
    assert.equal(checkRules(fill(i.prompt, other)).find((f) => f.rule === "be-ve")?.replacements[0], i.answer);
  }
  for (const w of bank.skipped.beve ?? []) assert.equal(expectedBeVe(w), null, `${w} was skipped but is decided`);
});

test("parents see the checker's own rule texts", () => {
  assert.equal(bank.rules.particle, checkRules("Ширээ үү?")[0]!.message);
  assert.equal(bank.rules.beve, checkRules("Хэн вэ?")[0]!.message);
  assert.equal(bank.rules.capital, checkRules("энэ бол сайхан нохой.")[0]!.message);
  assert.ok(all().length > 0);
});

test("the game page's own Mongolian text passes the checker", () => {
  const html = readFileSync(join(ROOT, "src", "kids", "spelling", "template.ts"), "utf8").replace(/<style>[\s\S]*?<\/style>/, "");
  const ts = ["spelling.ts", "levels.ts"].map((f) => readFileSync(join(ROOT, "src", "kids", "spelling", f), "utf8")).join(" ");
  const texts = [
    ...html.replace(/<[^>]+>/g, "\n").split("\n"),
    ...Array.from(html.matchAll(/content="([^"]+)"/g), (m) => m[1]!),
    ...Array.from(ts.matchAll(/"([^"\n]*[а-яөү][^"\n]*)"/gi), (m) => m[1]!),
  ].map((t) => t.trim()).filter((t) => /[а-яёөү]/i.test(t));
  // Letters and endings quoted as examples («а, о, у»-тай, «бэ») are notation, not words
  const prose = (t: string) => t.replace(/«[^»]*»(-[а-яёөү]+)?/g, " ");
  const words = new Set(texts.flatMap((t) => prose(t).match(/[а-яёөүА-ЯЁӨҮ]+/g) ?? []));
  const unknown = [...words].filter((w) => !engine.spell(w) && !engine.spell(w.toLowerCase()));
  assert.deepEqual(unknown, [], "misspelt or unknown words in the page text");
  const errors = texts.flatMap((t) => checkRules(t).filter((f) => f.severity === "error").map((f) => `${t}: ${f.text} → ${f.replacements[0]}`));
  assert.deepEqual(errors, []);
});

/**
 * The shipped kids' question bank (tools/games/build-bank.ts over src/games/words.ts) must agree
 * with the checker item by item, and the game page's own Mongolian text must pass the checker too.
 */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { HunspellEngine } from "../../src/engine/hunspell.ts";
import { checkRules, expectedBeVe, expectedQuestionParticle } from "../../src/core/rules.ts";
import { WORDS } from "../../src/games/words.ts";
import { buildBank, loadEngine, type Bank } from "../../tools/games/build-bank.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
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
  for (const [id, items] of Object.entries(bank.games)) {
    assert.ok(items.length >= 40, `${id}: ${items.length}`);
    for (const i of items) {
      assert.ok(i.options.length >= 2 && i.options.length <= 3, `${id} ${i.word}: ${i.options}`);
      assert.equal(new Set(i.options).size, i.options.length, `${id} ${i.word}: duplicate options`);
      assert.equal(i.options.filter((o) => o === i.answer).length, 1);
    }
  }
});

test("picture game: the answer is the pictured word, the other option is another real word", () => {
  for (const i of bank.games.match) {
    assert.equal(i.answer, i.word);
    for (const o of i.options) assert.ok(engine.spell(o));
    assert.notEqual(i.options[1]![0], i.word[0], "the other word starts with a different letter");
  }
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
    const other = i.options.find((o) => o !== i.answer)!;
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
  assert.ok(all().length > 0);
});

test("the game page's own Mongolian text passes the checker", () => {
  const html = readFileSync(join(ROOT, "src", "games", "index.html"), "utf8").replace(/<style>[\s\S]*?<\/style>/, "");
  const ts = readFileSync(join(ROOT, "src", "games", "games.ts"), "utf8");
  const texts = [
    ...html.replace(/<[^>]+>/g, "\n").split("\n"),
    ...Array.from(html.matchAll(/content="([^"]+)"/g), (m) => m[1]!),
    ...Array.from(ts.matchAll(/"([^"\n]*[а-яөү][^"\n]*)"/gi), (m) => m[1]!),
  ].map((t) => t.trim()).filter((t) => /[а-яёөү]/i.test(t));
  const words = new Set(texts.flatMap((t) => t.match(/[а-яёөүА-ЯЁӨҮ]+/g) ?? []));
  const unknown = [...words].filter((w) => !engine.spell(w) && !engine.spell(w.toLowerCase()));
  assert.deepEqual(unknown, [], "misspelt or unknown words in the page text");
  const errors = texts.flatMap((t) => checkRules(t).filter((f) => f.severity === "error").map((f) => `${t}: ${f.text} → ${f.replacements[0]}`));
  assert.deepEqual(errors, []);
});

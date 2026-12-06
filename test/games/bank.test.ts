/**
 * The shipped question bank (tools/games/build-bank.ts over src/games/words.ts) must agree with
 * the checker item by item: the right answer raises no finding, every wrong option is flagged or
 * rejected by the dictionary, and no undecided word is asked.
 */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import type { HunspellEngine } from "../../src/engine/hunspell.ts";
import { checkRules, expectedBeVe, expectedQuestionParticle } from "../../src/core/rules.ts";
import { WORDS } from "../../src/games/words.ts";
import { buildBank, loadEngine, type Bank } from "../../tools/games/build-bank.ts";

let engine: HunspellEngine;
let bank: Bank;
before(async () => {
  engine = await loadEngine();
  bank = buildBank(engine);
});
after(() => engine?.dispose());

const fill = (prompt: string, value: string) => prompt.replace("___", value);
const wordOf = (prompt: string) => prompt.match(/([а-яёөү]+) ___/)![1]!;

test("every game word is in the dictionary and appears only once", () => {
  assert.deepEqual(WORDS.filter((w) => !engine.spell(w)), []);
  assert.equal(new Set(WORDS).size, WORDS.length);
});

test("each game has enough questions for several rounds", () => {
  for (const k of ["particle", "beve", "spelling"] as const) assert.ok(bank[k].length >= 50, `${k}: ${bank[k].length}`);
});

test("question particle: right answer passes, every wrong option is corrected to it", () => {
  for (const item of bank.particle) {
    assert.equal(item.answer, expectedQuestionParticle(wordOf(item.prompt)));
    assert.deepEqual(checkRules(fill(item.prompt, item.answer)).filter((f) => f.rule === "question-particle"), [], item.prompt);
    for (const o of item.options.filter((x) => x !== item.answer)) {
      const f = checkRules(fill(item.prompt, o)).find((x) => x.rule === "question-particle");
      assert.equal(f?.replacements[0], item.answer, `${fill(item.prompt, o)} must be corrected`);
    }
  }
});

test("бэ/вэ: right answer passes, the other is corrected, undecided words are not asked", () => {
  for (const item of bank.beve) {
    assert.ok(expectedBeVe(wordOf(item.prompt)) !== null);
    assert.deepEqual(checkRules(fill(item.prompt, item.answer)).filter((f) => f.rule === "be-ve"), [], item.prompt);
    const other = item.options.find((x) => x !== item.answer)!;
    assert.equal(checkRules(fill(item.prompt, other)).find((f) => f.rule === "be-ve")?.replacements[0], item.answer);
  }
  for (const w of bank.skipped.beve) assert.equal(expectedBeVe(w), null, `${w} was skipped but is decided`);
});

test("spelling: exactly one option is a dictionary word, and it is the answer", () => {
  for (const item of bank.spelling) {
    assert.ok(item.options.length >= 2 && item.options.includes(item.answer));
    assert.deepEqual(item.options.filter((o) => engine.spell(o)), [item.answer], item.options.join("/"));
  }
});

test("explanations are the checker's own messages", () => {
  const messages = new Set(checkRules("Ширээ үү? Хэн вэ?").map((f) => f.message));
  for (const item of [...bank.particle, ...bank.beve]) assert.ok(messages.has(item.why), item.why);
});

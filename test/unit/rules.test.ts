import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { checkRules } from "../../src/core/rules.ts";
import { harmonyCandidates } from "../../src/core/harmony.ts";
import { mergeSuggestions } from "../../src/core/session.ts";

const CASES = join(dirname(fileURLToPath(import.meta.url)), "..", "rules", "cases.tsv");
const cases = readFileSync(CASES, "utf8").split(/\r?\n/).filter((l) => l.trim() && !l.startsWith("#")).map((l) => {
  const [expect, rule, text, replacement] = l.split("\t");
  return { expect: expect!, rule: rule!, text: text!, replacement: replacement?.replaceAll("␠", " ") };
});

for (const c of cases) {
  test(`${c.expect} ${c.rule}: ${c.text}`, () => {
    const hits = checkRules(c.text).filter((f) => f.rule === c.rule);
    if (c.expect === "ok") {
      assert.deepEqual(hits.map((h) => `${h.text} → ${h.replacements[0]}`), [], "rule must not fire");
    } else {
      assert.ok(hits.length > 0, "rule must fire");
      if (c.replacement !== undefined) assert.equal(hits[0]!.replacements[0], c.replacement);
      for (const h of hits) assert.equal(c.text.slice(h.start, h.end), h.text, "span matches source text");
    }
  });
}

test("harmony candidates come only from the dictionary and keep the first letter's case", () => {
  const dict = new Set(["өдөр", "Өдөр", "хүүхдээр", "мөнгө", "хүмүүс"]);
  const isWord = (w: string) => dict.has(w);
  assert.deepEqual(harmonyCandidates("одор", isWord), ["өдөр"]);
  assert.deepEqual(harmonyCandidates("Одор", isWord), ["Өдөр"]);
  assert.deepEqual(harmonyCandidates("хүүхэдаар", isWord), ["хүүхдээр"]);
  assert.deepEqual(harmonyCandidates("монго", isWord), ["мөнгө"]);
  assert.deepEqual(harmonyCandidates("хумуус", isWord), ["хүмүүс"]);
  assert.deepEqual(harmonyCandidates("ном", isWord), [], "nothing invented when the dictionary has no candidate");
});

test("harmony candidates are ordered by harmony-weighted distance (real Word test: одор)", () => {
  const isWord = (w: string) => w === "адар" || w === "өдөр"; // both are real words
  assert.deepEqual(harmonyCandidates("одор", isWord), ["өдөр", "адар"], "о→ө (0.25 each) before о→а (0.5 each)");
  assert.deepEqual(mergeSuggestions("одор", ["оодор", "адар"], harmonyCandidates("одор", isWord)).slice(0, 2), ["өдөр", "адар"]);
});

test("merge: harmony candidate first unless Hunspell's best single-word suggestion is closer", () => {
  assert.deepEqual(mergeSuggestions("одор", ["оодор", "одоор"], ["өдөр"]), ["өдөр", "оодор", "одоор"]);
  assert.deepEqual(mergeSuggestions("хүүхэдаар", ["хүүхэд аар"], ["хүүхдээр"]), ["хүүхдээр", "хүүхэд аар"]);
  // a deleted letter: Hunspell's one-letter fix stays first, the harmony candidate is not cheaper
  assert.deepEqual(mergeSuggestions("зогсолоор", ["зогсоолоор"], ["зогслоор"]), ["зогсоолоор", "зогслоор"]);
  assert.deepEqual(mergeSuggestions("ном", ["нам"], []), ["нам"]);
});

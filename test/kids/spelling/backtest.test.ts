/**
 * Backtest for the spelling games: every game item must agree with the checker.
 *
 *   npm run test:games
 *
 * Games take their answers from the checker itself (expectedQuestionParticle, expectedBeVe,
 * checkRules, Hunspell + harmony suggestions), never from rules re-typed into the game. These
 * tests generate items the way a game would, from a seeded sample of the 2018 dictionary, and check:
 *  - a correct answer raises no finding, and every wrong option is flagged with the right fix;
 *  - words the reviewed rules leave undecided (бэ/вэ after л, mixed-harmony words, ...) are
 *    left out, because there is no single right answer to teach;
 *  - a "misspelling" is only used if the dictionary rejects it (some vowel swaps are real words);
 *  - the checker's suggestions lead back to the intended word, so answers can be graded.
 */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createHunspellEngine, type HunspellEngine } from "../../../src/engine/hunspell.ts";
import { checkRules, expectedQuestionParticle, expectedBeVe } from "../../../src/core/rules.ts";
import { harmonyCandidates } from "../../../src/core/harmony.ts";
import { mergeSuggestions } from "../../../src/core/session.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const DICTS = join(ROOT, "dictionaries");
const SAMPLE = Number(process.env.GAMES_SAMPLE ?? 1000);
const FIX_SAMPLE = Number(process.env.GAMES_FIX_SAMPLE ?? 400);

let engine: HunspellEngine;
let pool: string[];

// Seeded shuffle so every run tests the same words
function sample<T>(arr: T[], n: number, seed = 20261206): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
    const j = Math.floor((seed / 2 ** 32) * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a.slice(0, n);
}
const capitalize = (w: string) => w[0]!.toUpperCase() + w.slice(1);

before(async () => {
  engine = await createHunspellEngine({
    aff: readFileSync(join(DICTS, "mn_MN_2018", "mn_MN.aff")),
    dics: [readFileSync(join(DICTS, "mn_MN_2018", "mn_MN.dic")), readFileSync(join(DICTS, "mn_MN", "supplement.dic"))],
  });
  const headwords = readFileSync(join(DICTS, "mn_MN_2018", "mn_MN.dic"), "utf8").split(/\r?\n/).slice(1)
    .map((l) => l.split("/")[0]!.trim()).filter((w) => /^[а-яёөү]{3,12}$/.test(w));
  pool = sample([...new Set(headwords)], SAMPLE);
});
after(() => engine?.dispose());

test("question particle: decided items round-trip through checkRules, undecided ones are left out", () => {
  const PARTICLES = ["уу", "үү", "юу", "юү"];
  const bad: string[] = [];
  let decided = 0;
  for (const w of pool) {
    const key = expectedQuestionParticle(w);
    if (key === null) continue; // no single right answer: a game must not ask this
    decided++;
    const word = capitalize(w);
    if (checkRules(`${word} ${key}?`).some((f) => f.rule === "question-particle")) bad.push(`${word} ${key}? flagged`);
    for (const p of PARTICLES.filter((x) => x !== key)) {
      if (!checkRules(`${word} ${p}?`).some((f) => f.rule === "question-particle" && f.replacements[0] === key))
        bad.push(`${word} ${p}? not corrected to ${key}`);
    }
  }
  assert.deepEqual(bad.slice(0, 10), []);
  assert.ok(decided > SAMPLE * 0.9, `only ${decided} of ${SAMPLE} words decided`);
  assert.ok(decided < SAMPLE, "expected some undecided words (mixed harmony, iotated endings)");
});

test("бэ/вэ: decided items round-trip, words ending in л/ф/ь/ъ are left out", () => {
  const bad: string[] = [];
  let undecided = 0;
  for (const w of pool) {
    const key = expectedBeVe(w);
    if (key === null) {
      undecided++;
      assert.match(w, /[лфьъ]$/, `${w}: undecided for an unexpected reason`);
      continue;
    }
    const other = key === "бэ" ? "вэ" : "бэ";
    if (checkRules(`Энэ ${w} ${key}?`).some((f) => f.rule === "be-ve")) bad.push(`${w} ${key} flagged`);
    if (!checkRules(`Энэ ${w} ${other}?`).some((f) => f.rule === "be-ve" && f.replacements[0] === key))
      bad.push(`${w} ${other} not corrected to ${key}`);
  }
  assert.deepEqual(bad.slice(0, 10), []);
  assert.ok(undecided > 0, "expected words ending in л");
});

test("fix the word: misspellings the dictionary accepts are skipped, suggestions find the intended word", () => {
  const SWAP: Record<string, string> = { о: "ө", ө: "о", у: "ү", ү: "у", а: "э", э: "а" };
  let usable = 0, top1 = 0;
  const notInTop3: string[] = [];
  for (const [n, w] of pool.filter((x) => engine.spell(x)).slice(0, FIX_SAMPLE).entries()) {
    const idx = [...w].flatMap((c, i) => (c in SWAP ? [i] : []));
    if (!idx.length) continue;
    const i = idx[n % idx.length]!;
    const misspelt = w.slice(0, i) + SWAP[w[i]!] + w.slice(i + 1);
    if (engine.spell(misspelt)) continue; // a real word: not a misspelling, a game must not use it
    usable++;
    const sugg = mergeSuggestions(misspelt, engine.suggest(misspelt), harmonyCandidates(misspelt, (x) => engine.spell(x)));
    if (sugg[0] === w) top1++;
    if (!sugg.slice(0, 3).includes(w)) notInTop3.push(`${misspelt} (want ${w}) → ${sugg.slice(0, 3).join(", ")}`);
  }
  assert.ok(usable > FIX_SAMPLE * 0.8, `only ${usable} usable items`);
  assert.deepEqual(notInTop3, [], "intended word must be among the top 3 suggestions");
  assert.ok(top1 / usable >= 0.95, `top-1 suggestion right for only ${((100 * top1) / usable).toFixed(1)}%`);
});

test("owner-reviewed rule cases can serve as a question bank", () => {
  const rows = readFileSync(join(ROOT, "test", "rules", "cases.tsv"), "utf8").split(/\r?\n/)
    .filter((l) => l.trim() && !l.startsWith("#")).map((l) => l.split("\t"));
  const disagree = rows.filter(([expect, rule, text, repl]) => {
    const f = checkRules(text!).filter((x) => x.rule === rule);
    return expect === "ok" ? f.length > 0 : !(f.length > 0 && (!repl || f[0]!.replacements[0] === repl.replaceAll("␠", " ")));
  });
  assert.deepEqual(disagree, []);

  // A correct sentence shown in a game must not get a spelling underline. Known exceptions:
  // single letters cited as examples, and гуалиг (in the reviewed cases, missing from the
  // dictionary: to be decided by the owner). A new word here needs a decision too.
  const KNOWN = new Set(["а", "ж", "ш", "х", "гуалиг"]);
  const words = new Set(rows.filter((r) => r[0] === "ok").flatMap((r) => r[2]!.match(/[а-яёөүА-ЯЁӨҮ]+/g) ?? []));
  assert.deepEqual([...words].filter((w) => !engine.spell(w) && !KNOWN.has(w)), []);
});

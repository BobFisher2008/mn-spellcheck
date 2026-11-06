/**
 * Classify headwords of the 2018 dictionary that dict-mn rejects:
 *  - "variant": the top suggestion is within edit distance 1-2 (likely a
 *    spelling-standard difference between the 2018 dictionary and dict-mn,
 *    which follows Damdinsüren & Osor 1983);
 *  - "missing": no close suggestion (vocabulary absent from dict-mn).
 *
 *   node tools/eval/analyze_gaps.ts   (needs eval-data/eval_engine.json)
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createHunspellEngine } from "../../src/engine/hunspell.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const DATA = join(ROOT, "eval-data");
const DICT = join(ROOT, "dictionaries", "mn_MN");
const engine = await createHunspellEngine({
  aff: readFileSync(join(DICT, "mn_MN.aff")),
  dics: [readFileSync(join(DICT, "mn_MN.dic")), readFileSync(join(DICT, "supplement.dic"))],
});
const report = JSON.parse(readFileSync(join(DATA, "eval_engine.json"), "utf8"));

function lev(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0]![j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      d[i]![j] = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length]![b.length]!;
}

const out: Record<string, unknown> = {};
for (const set of ["headwords_nonverb", "headwords_verbstem", "loanword_paradigms"]) {
  const rejected: string[] = report.sets[set].rejected;
  let variant = 0, missing = 0;
  const examples: { word: string; dictmn: string; dist: number }[] = [];
  const missingExamples: string[] = [];
  for (const w of rejected) {
    const s = engine.suggest(w).filter((x) => !x.includes(" "));
    const best = s.map((x) => ({ x, d: lev(w.toLowerCase(), x.toLowerCase()) })).sort((a, b) => a.d - b.d)[0];
    if (best && best.d <= 2) {
      variant++;
      if (examples.length < 25) examples.push({ word: w, dictmn: best.x, dist: best.d });
    } else {
      missing++;
      if (missingExamples.length < 25) missingExamples.push(w);
    }
  }
  out[set] = { rejected: rejected.length, close_variant: variant, no_close_suggestion: missing, examples, missingExamples };
  console.log(set, { rejected: rejected.length, close_variant: variant, no_close_suggestion: missing });
}
writeFileSync(join(DATA, "gap_analysis.json"), JSON.stringify(out, null, 1));
engine.dispose();

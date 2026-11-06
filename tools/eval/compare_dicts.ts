/**
 * Compare upstream dict-mn with the 2018-standard build on the 2018 book.
 *
 *   node tools/eval/compare_dicts.ts       -> eval-data/compare_dicts.json
 *
 * Note: "definitions" were also used by the build (as evidence that a spelling
 * is in use, which only ever PREVENTS a forbid), so its false-positive rate is
 * not inflated by the build; additions are scored on headwords/forms instead.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createHunspellEngine } from "../../src/engine/hunspell.ts";
import { SpellSession } from "../../src/core/session.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const DATA = join(ROOT, "eval-data");
const load = (dir: string) =>
  createHunspellEngine({
    aff: readFileSync(join(ROOT, "dictionaries", dir, "mn_MN.aff")),
    dics: [readFileSync(join(ROOT, "dictionaries", dir, "mn_MN.dic")), readFileSync(join(ROOT, "dictionaries", "mn_MN", "supplement.dic"))],
  });
const engines = { "dict-mn (upstream)": await load("mn_MN"), "2018 build": await load("mn_MN_2018") };

const jsonl = (f: string) => readFileSync(join(DATA, f), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
const heads = jsonl("headwords.jsonl").filter((h: { headword: string }) => !h.headword.includes(" "));
const loans = jsonl("loanword_entries.jsonl");
const infl = jsonl("inflection_entries.jsonl");
const marked = jsonl("marked_wrong.jsonl");
const post = new Set(["руу", "рүү", "луу", "лүү"]);
const sets: Record<string, string[]> = {
  "2018 headwords": [...new Set(heads.map((h: { headword: string }) => h.headword))] as string[],
  "loanword forms (appendix)": [...new Set(loans.flatMap((l: { forms: string[] }) => l.forms).filter((f: string) => !post.has(f)))] as string[],
  "inflection-table forms": [...new Set(infl.flatMap((l: { forms: string[] }) => l.forms).filter((f: string) => !post.has(f)))] as string[],
};
const definitions = readFileSync(join(DATA, "definitions.txt"), "utf8");
const markedWords = [...new Set(marked.map((m: { word: string }) => m.word))] as string[];

const report: Record<string, unknown> = {};
for (const [name, e] of Object.entries(engines)) {
  const r: Record<string, unknown> = {};
  for (const [k, words] of Object.entries(sets)) {
    const ok = words.filter((w) => e.spell(w)).length;
    r[k] = `${ok}/${words.length} (${((100 * ok) / words.length).toFixed(2)} %)`;
  }
  const s = new SpellSession(e);
  const tokens = (definitions.match(/[а-яёөүА-ЯЁӨҮ]+/g) ?? []).length;
  const issues = s.check(definitions);
  r["definitions prose: flagged tokens"] = `${issues.length}/${tokens} (${((100 * issues.length) / tokens).toFixed(2)} %)`;
  const freq = new Map<string, number>();
  for (const i of issues) freq.set(i.word, (freq.get(i.word) ?? 0) + 1);
  r["definitions: most frequent flags"] = [...freq].sort((a, b) => b[1] - a[1]).slice(0, 25).map(([w, n]) => `${w}×${n}`).join(", ");
  const rejectedMarked = markedWords.filter((w) => !e.spell(w));
  r["×-marked spellings rejected"] = `${rejectedMarked.length}/${markedWords.length} (the rest are valid words in another sense)`;
  report[name] = r;
}
const sugg = engines["2018 build"];
report["2018 build: suggestions for superseded spellings"] = Object.fromEntries(
  ["авилга", "товъёг", "эмхтгэл", "эрвээхий", "Түвд", "будлиан", "палхагна", "нэгбүр", "гэрлүү"].map((w) => [w, `${sugg.spell(w) ? "ACCEPTED" : "rejected"} → ${sugg.suggest(w).slice(0, 3).join(", ")}`]),
);
console.log(JSON.stringify(report, null, 1));
writeFileSync(join(DATA, "compare_dicts.json"), JSON.stringify(report, null, 1));

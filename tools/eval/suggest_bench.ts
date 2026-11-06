/**
 * Suggestion-quality benchmark: how often is the intended word ranked 1st / in the top 5?
 *
 *   node tools/eval/suggest_bench.ts            (needs eval-data/, see extract_pdf_corpus.py)
 *
 * Correct words: inflected forms from the 2018 book's inflection tables + correct words of its
 * foreword. Typo types:
 *   rounding  - о↔ө / у↔ү confusion (one position, or all positions)
 *   harmony   - suffix vowels of the wrong harmony class (а↔э, о↔ө, у↔ү in the last 4 letters)
 *   generic   - deletion / transposition / duplication / vowel slip (same generator as eval_engine)
 * Strategies: hunspell (engine only), harmony-first (dictionary-validated harmony candidates,
 * then Hunspell), harmony-merge (harmony candidates first only if no closer Hunspell suggestion).
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createHunspellEngine } from "../../src/engine/hunspell.ts";
import { harmonyCandidates } from "../../src/core/harmony.ts";
import { mergeSuggestions } from "../../src/core/session.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const DATA = join(ROOT, "eval-data");
const DICT = join(ROOT, "dictionaries", "mn_MN_2018");
const engine = await createHunspellEngine({
  aff: readFileSync(join(DICT, "mn_MN.aff")),
  dics: [readFileSync(join(DICT, "mn_MN.dic")), readFileSync(join(DICT, "supplement.dic"))],
});

const infl = readFileSync(join(DATA, "inflection_examples.txt"), "utf8").split(/\s+/).filter((w) => /^[а-яёөү]{4,}$/.test(w));
const prose = [...readFileSync(join(DATA, "prose_front.txt"), "utf8").matchAll(/[а-яёөү]{5,}/g)].map((m) => m[0]);
const words = [...new Set([...infl, ...prose])].filter((w) => engine.spell(w));

const ROUND: Record<string, string> = { о: "ө", ө: "о", у: "ү", ү: "у" };
const WRONG: Record<string, string> = { а: "э", э: "а", о: "ө", ө: "о", у: "ү", ү: "у" };
function rounding(w: string, i: number): string {
  const pos = [...w].flatMap((c, j) => (c in ROUND ? [j] : []));
  if (!pos.length) return w;
  if (i % 2) return [...w].map((c) => ROUND[c] ?? c).join("");
  const p = pos[i % pos.length]!;
  return w.slice(0, p) + ROUND[w[p]!] + w.slice(p + 1);
}
function harmony(w: string): string {
  const cut = Math.max(1, w.length - 4);
  return w.slice(0, cut) + [...w.slice(cut)].map((c) => WRONG[c] ?? c).join("");
}
function generic(w: string, i: number): string {
  const pos = 1 + (i % (w.length - 2));
  switch (i % 4) {
    case 0: return w.slice(0, pos) + w.slice(pos + 1);
    case 1: return w.slice(0, pos) + w[pos + 1] + w[pos] + w.slice(pos + 2);
    case 2: return w.slice(0, pos) + (w[pos] === "ө" ? "о" : w[pos] === "ү" ? "у" : w[pos] === "о" ? "ө" : "э") + w.slice(pos + 1);
    default: return w.slice(0, pos) + w[pos] + w.slice(pos);
  }
}

const strategies: Record<string, (t: string) => string[]> = {
  hunspell: (t) => engine.suggest(t),
  "harmony-first": (t) => [...new Set([...harmonyCandidates(t, (x) => engine.spell(x)), ...engine.suggest(t)])],
  "harmony-merge": (t) => mergeSuggestions(t, engine.suggest(t), harmonyCandidates(t, (x) => engine.spell(x))),
};

const gens: Record<string, (w: string, i: number) => string> = { rounding, harmony, generic };
const PER_TYPE = 600;
for (const [name, gen] of Object.entries(gens)) {
  const cases: [string, string][] = [];
  for (let i = 0; i < words.length && cases.length < PER_TYPE; i++) {
    const w = words[(i * 7919) % words.length]!;
    const t = gen(w, i);
    if (t !== w && !engine.spell(t)) cases.push([w, t]);
  }
  const row: string[] = [];
  for (const [sname, f] of Object.entries(strategies)) {
    let top1 = 0, top5 = 0, ms = 0;
    for (const [w, t] of cases) {
      const t0 = performance.now();
      const s = f(t).slice(0, 6);
      ms += performance.now() - t0;
      if (s[0] === w) top1++;
      if (s.slice(0, 5).includes(w)) top5++;
    }
    row.push(`${sname}: top1 ${((100 * top1) / cases.length).toFixed(1)}%  top5 ${((100 * top5) / cases.length).toFixed(1)}%  (${(ms / cases.length).toFixed(1)} ms)`);
  }
  console.log(`${name.padEnd(9)} n=${cases.length}\n   ${row.join("\n   ")}`);
}

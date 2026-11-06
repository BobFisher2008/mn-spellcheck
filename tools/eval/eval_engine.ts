/**
 * Evaluate the production engine (Hunspell 1.7.3 WASM + dict-mn) on the
 * PDF-derived corpus and diff it against the spylls baseline.
 *
 *   python tools/eval/extract_pdf_corpus.py   # once
 *   python tools/eval/baseline_spylls.py      # once (reference)
 *   node tools/eval/eval_engine.ts [--no-supplement]
 *
 * Writes eval-data/eval_engine.json.
 */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createHunspellEngine, HUNSPELL_VERSION } from "../../src/engine/hunspell.ts";
import { SpellSession } from "../../src/core/session.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const DATA = join(ROOT, "eval-data");
const DICT = join(ROOT, "dictionaries", "mn_MN");
const useSupplement = !process.argv.includes("--no-supplement");

const rss0 = process.memoryUsage().rss;
const t0 = performance.now();
const dics = [readFileSync(join(DICT, "mn_MN.dic"))];
if (useSupplement && existsSync(join(DICT, "supplement.dic"))) dics.push(readFileSync(join(DICT, "supplement.dic")));
const engine = await createHunspellEngine({ aff: readFileSync(join(DICT, "mn_MN.aff")), dics });
const loadMs = performance.now() - t0;
const rssMb = (process.memoryUsage().rss - rss0) / 2 ** 20;

const TOKEN_RE = /[а-яёөүА-ЯЁӨҮ]+(?:['’\-][а-яёөүА-ЯЁӨҮ]+)*/gu;
const heads = readFileSync(join(DATA, "headwords.jsonl"), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
const sets: Record<string, string[]> = {
  headwords_nonverb: heads.filter((h) => !h.verb_stem && !h.headword.includes(" ")).map((h) => h.headword),
  headwords_verbstem: heads.filter((h) => h.verb_stem && !h.headword.includes(" ")).map((h) => h.headword),
};
for (const n of ["loanword_paradigms", "inflection_examples", "place_names", "country_names"]) {
  sets[n] = readFileSync(join(DATA, `${n}.txt`), "utf8").split(/\s+/).filter(Boolean);
}
for (const n of ["prose_front", "prose_rules"]) {
  sets[n] = [...readFileSync(join(DATA, `${n}.txt`), "utf8").matchAll(TOKEN_RE)].map((m) => m[0]);
}

const baselinePath = join(DATA, "baseline_spylls.json");
const baseline = existsSync(baselinePath) ? JSON.parse(readFileSync(baselinePath, "utf8")) : null;

const ok = (w: string) => engine.spell(w) || engine.spell(w.toLowerCase());
const report: Record<string, unknown> = {
  engine: `hunspell ${HUNSPELL_VERSION} (wasm)`,
  supplement: useSupplement,
  load_ms: Math.round(loadMs),
  rss_delta_mb: Math.round(rssMb),
  sets: {},
};
let lookups = 0;
const tl = performance.now();
for (const [name, words] of Object.entries(sets)) {
  const rejected = words.filter((w) => !ok(w));
  lookups += words.length;
  const base = baseline?.sets?.[name];
  const baseRejected = new Set<string>(base?.rejected ?? []);
  const nowRejected = new Set(rejected);
  const onlyHunspellRejects = [...nowRejected].filter((w) => !baseRejected.has(w));
  const onlySpyllsRejects = [...baseRejected].filter((w) => !nowRejected.has(w));
  (report.sets as Record<string, unknown>)[name] = {
    total: words.length,
    accepted: words.length - rejected.length,
    rate: +((words.length - rejected.length) / words.length).toFixed(4),
    spylls_rate: base?.rate ?? null,
    disagreements: { only_hunspell_rejects: onlyHunspellRejects.slice(0, 50), only_spylls_rejects: onlySpyllsRejects.slice(0, 50), counts: [onlyHunspellRejects.length, onlySpyllsRejects.length] },
    rejected,
  };
  console.log(`${name.padEnd(22)} ${String(words.length - rejected.length).padStart(6)}/${String(words.length).padStart(6)}  ${((words.length - rejected.length) / words.length).toFixed(4)}  (spylls ${base?.rate ?? "-"}; differ +${onlyHunspellRejects.length}/-${onlySpyllsRejects.length})`);
}
const lookupUs = (1000 * (performance.now() - tl)) / lookups;

// Suggestion latency + quality on synthetic typos of correct words.
const correct = sets.prose_front!.filter((w) => w.length >= 5 && ok(w));
const sample = [...new Set(correct)].slice(0, 200);
function typo(w: string, i: number): string {
  const pos = 1 + (i % (w.length - 2));
  switch (i % 4) {
    case 0: return w.slice(0, pos) + w.slice(pos + 1); // deletion
    case 1: return w.slice(0, pos) + w[pos + 1] + w[pos] + w.slice(pos + 2); // transposition
    case 2: return w.slice(0, pos) + (w[pos] === "ө" ? "о" : w[pos] === "ү" ? "у" : w[pos] === "о" ? "ө" : "э") + w.slice(pos + 1); // vowel confusion
    default: return w.slice(0, pos) + w[pos] + w.slice(pos); // duplication
  }
}
let top1 = 0, top5 = 0, flagged = 0, n = 0;
const sugTimes: number[] = [];
const examples: unknown[] = [];
for (const [i, w] of sample.entries()) {
  const t = typo(w, i);
  if (t === w || ok(t)) continue; // typo happens to be a valid word
  n++;
  flagged++;
  const ts = performance.now();
  const s = engine.suggest(t);
  sugTimes.push(performance.now() - ts);
  if (s[0] === w) top1++;
  if (s.slice(0, 5).includes(w)) top5++;
  if (examples.length < 15) examples.push({ typo: t, expected: w, got: s.slice(0, 5) });
}
sugTimes.sort((a, b) => a - b);
const pct = (p: number) => Math.round(sugTimes[Math.min(sugTimes.length - 1, Math.floor(p * sugTimes.length))] ?? 0);
report.lookup_us_avg = +lookupUs.toFixed(1);
report.suggest = { cases: n, top1: +(top1 / n).toFixed(3), top5: +(top5 / n).toFixed(3), ms_p50: pct(0.5), ms_p90: pct(0.9), ms_max: pct(1), examples };

// End-to-end session throughput on running text (tokenize + lookup).
const prose = readFileSync(join(DATA, "prose_front.txt"), "utf8");
const session = new SpellSession(engine);
const te = performance.now();
const issues = session.check(prose);
report.session_check = { chars: prose.length, ms: Math.round(performance.now() - te), issues: issues.length };

// Numeral + suffix behaviour (dict-mn COMPOUNDRULEs) and other probes.
const probes = ["5-ын", "5-ийн", "4-т", "4-д", "24-т", "25-ын", "205-ын", "1990-ээд", "1990-ээс", "2024-нд", "2024-т", "100-д", "2000-д", "3.5%-иар", "50%-иар", "50%-ийн", "руу", "рүү", "луу", "лүү", "сайн-сайхан", "МУИС", "мoнгол", "Улаанбаатар", "улаанбаатар"];
report.probes = Object.fromEntries(probes.map((p) => [p, engine.spell(p)]));
console.log("probes:", report.probes);
console.log(`load ${Math.round(loadMs)} ms, rss +${Math.round(rssMb)} MB, lookup ${lookupUs.toFixed(1)} µs, suggest p50 ${pct(0.5)} ms p90 ${pct(0.9)} ms, top1 ${(top1 / n).toFixed(3)} top5 ${(top5 / n).toFixed(3)} (n=${n})`);
console.log("session check:", report.session_check);
writeFileSync(join(DATA, useSupplement ? "eval_engine.json" : "eval_engine_nosupp.json"), JSON.stringify(report, null, 1));
engine.dispose();

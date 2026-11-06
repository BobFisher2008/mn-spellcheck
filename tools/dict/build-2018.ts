/**
 * Build the 2018-standard dictionary (dictionaries/mn_MN_2018) from upstream
 * dict-mn + the 2018 «журамласан толь» data extracted by
 * tools/eval/extract_pdf_corpus.py.
 *
 *   node tools/dict/build-2018.ts
 *
 * Policy (see dictionaries/mn_MN_2018/README.md):
 *  1. FORBID superseded spellings: a dict-mn stem Y is replaced when a 2018
 *     headword X is missing from dict-mn and Y is "the same word spelled the old
 *     way": same first letter, same consonant skeleton (only vowels / ь / ъ
 *     differ), identical first-syllable vowel, same capitalisation, edit
 *     distance ≤ 2, length differs by ≤ 1, and Y is neither a 2018 headword nor used
 *     ANYWHERE in the 2018 book (definitions included). Curated rules can force
 *     or veto a decision (rules-2018.tsv).
 *  2. ADD every 2018 headword dict-mn lacks, copying the affix flags of an
 *     "analog": a dict-mn stem with the same 2018 paradigm code (or part of
 *     speech) and the longest common ending. Where the book prints the word's
 *     inflections (loanword appendix, inflection tables, curated rules), the
 *     analog must generate all of them; up to 6 analogs are tried per word.
 *  3. Upstream mn_MN.aff is used unchanged; mn_MN.dic is rewritten.
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync, copyFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createHunspellEngine, type HunspellEngine } from "../../src/engine/hunspell.ts";
import type { SpellEngine } from "../../src/core/engine.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const UP = join(ROOT, "dictionaries", "mn_MN");
const OUT = join(ROOT, "dictionaries", "mn_MN_2018");
const DATA = join(ROOT, "eval-data");
const FORBIDDEN_FLAG = "!!"; // FORBIDDENWORD in mn_MN.aff
const POSTPOSITIONS = new Set(["руу", "рүү", "луу", "лүү"]);

for (const f of ["headwords.jsonl", "loanword_entries.jsonl", "inflection_entries.jsonl", "attested.tsv"]) {
  if (!existsSync(join(DATA, f))) throw new Error(`eval-data/${f} missing: run python tools/eval/extract_pdf_corpus.py first`);
}
mkdirSync(OUT, { recursive: true });

// ------------------------------------------------------------------ inputs
const aff = readFileSync(join(UP, "mn_MN.aff"));
const dicLines = readFileSync(join(UP, "mn_MN.dic"), "utf8").split(/\r?\n/);
const supplement = readFileSync(join(UP, "supplement.dic"));
const header: string[] = [];
const stems = new Map<string, string[]>(); // word -> flag strings (one per homonym line)
for (const [i, line] of dicLines.entries()) {
  if (i === 0) continue; // count line, rewritten later
  if (!line.trim()) continue;
  if (line.startsWith("#")) {
    header.push(line);
    continue;
  }
  const tok = line.split(/[\t ]/)[0]!;
  const slash = tok.indexOf("/");
  const word = slash < 0 ? tok : tok.slice(0, slash);
  const flags = slash < 0 ? "" : tok.slice(slash + 1);
  const list = stems.get(word);
  if (list) list.push(flags);
  else stems.set(word, [flags]);
}

interface Head { headword: string; verb_stem: boolean; paradigm: string | null; pos: string | null }
const heads: Head[] = readFileSync(join(DATA, "headwords.jsonl"), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
const loans: { headword: string; paradigm: string; forms: string[] }[] = readFileSync(join(DATA, "loanword_entries.jsonl"), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
const infl: { headword: string; paradigm: string; forms: string[] }[] = readFileSync(join(DATA, "inflection_entries.jsonl"), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
const attested = new Set(readFileSync(join(DATA, "attested.tsv"), "utf8").split("\n").filter(Boolean).map((l) => l.split("\t")[0]!.toLowerCase()));

// curated rules: action \t word \t params \t source
interface Rule { action: "forbid" | "keep" | "add" | "reflag"; word: string; params: Map<string, string[]>; source: string }
const rules: Rule[] = [];
const rulesPath = join(OUT, "rules-2018.tsv");
if (existsSync(rulesPath)) {
  for (const line of readFileSync(rulesPath, "utf8").split(/\r?\n/)) {
    if (!line.trim() || line.startsWith("#")) continue;
    const [action, word, params = "", source = ""] = line.split("\t");
    const p = new Map<string, string[]>();
    for (const kv of params.split(";").filter(Boolean)) {
      const [k, v = ""] = kv.split("=");
      p.set(k!.trim(), v.split(",").map((s) => s.trim()).filter(Boolean));
    }
    rules.push({ action: action as Rule["action"], word: word!, params: p, source });
  }
}

// ------------------------------------------------------------------ helpers
const lower = (s: string) => s.toLowerCase();
const skeleton = (s: string) => lower(s).replace(/[аэиоуөүыяеёюьъ]/g, "");
function lev(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length]!;
}
const commonSuffix = (a: string, b: string) => {
  let n = 0;
  while (n < a.length && n < b.length && a[a.length - 1 - n] === b[b.length - 1 - n]) n++;
  return n;
};
const isCap = (s: string) => s[0] !== undefined && s[0] !== s[0].toLowerCase();
const hasInnerCaps = (s: string) => /[А-ЯЁӨҮA-Z]/.test(s.slice(1));
/** first vowel letter (the first-syllable vowel decides vowel harmony and is not
 *  what the 2018 standardisation changed — it targets reduced vowels, ь/ъ) */
const firstVowel = (s: string) => lower(s).match(/[аэиоуөүыяеёю]/)?.[0] ?? "";

async function engineFor(dicText: string): Promise<HunspellEngine> {
  return createHunspellEngine({ aff, dics: [Buffer.from(dicText, "utf8"), supplement] });
}

// ------------------------------------------------------------------ 2018 vocabulary
const headSet = new Set<string>(); // lowercase 2018 headwords (all sources)
const headInfo = new Map<string, Head>(); // original-case headword -> info (first entry)
for (const h of heads) {
  if (h.headword.includes(" ")) continue;
  headSet.add(lower(h.headword));
  if (!headInfo.has(h.headword)) headInfo.set(h.headword, h);
}
const mustAccept = new Map<string, Set<string>>(); // headword -> forms printed in the book
const addForms = (hw: string, forms: string[]) => {
  const s = mustAccept.get(hw) ?? new Set<string>();
  for (const f of forms) if (!POSTPOSITIONS.has(f) && !f.includes(" ")) s.add(f);
  s.add(hw);
  mustAccept.set(hw, s);
};
for (const l of loans) {
  if (l.headword.includes(" ")) continue;
  headSet.add(lower(l.headword));
  if (!headInfo.has(l.headword)) headInfo.set(l.headword, { headword: l.headword, verb_stem: false, paradigm: l.paradigm, pos: "ж.н" });
  addForms(l.headword, l.forms);
}
for (const t of infl) {
  headSet.add(lower(t.headword));
  if (!headInfo.has(t.headword)) headInfo.set(t.headword, { headword: t.headword, verb_stem: t.paradigm.startsWith("II"), paradigm: t.paradigm, pos: t.paradigm.startsWith("II") ? "үй.ү" : "ж.н" });
  addForms(t.headword, t.forms);
}
const mustReject = new Map<string, Set<string>>();
for (const r of rules) {
  if (r.params.has("accept")) addForms(r.word, r.params.get("accept")!);
  if (r.params.has("reject")) mustReject.set(r.word, new Set(r.params.get("reject")));
}

// ------------------------------------------------------------------ step 0: what does upstream reject?
const upstream = await engineFor(dicLines.join("\n"));
const missing = [...headInfo.keys()].filter((w) => !upstream.spell(w));
const reflagWords = new Set(rules.filter((r) => r.action === "reflag" || r.action === "add").map((r) => r.word));
console.log(`2018 headwords: ${headInfo.size}; rejected by upstream dict-mn: ${missing.length}`);

// Roots the 2018 book actually uses in any inflected form (definitions included):
// a dict-mn stem used anywhere in the book is valid 2018 spelling, never forbidden.
const usedRoots = new Set<string>();
for (const w of attested) for (const r of upstream.stem(w)) usedRoots.add(lower(r));
console.log(`roots used in the 2018 book (via Hunspell stemming): ${usedRoots.size}`);

// ------------------------------------------------------------------ step 1: superseded spellings
const bySkeleton = new Map<string, string[]>();
for (const w of stems.keys()) {
  const k = skeleton(w);
  const b = bySkeleton.get(k);
  if (b) b.push(w);
  else bySkeleton.set(k, [w]);
}
const veto = new Set(rules.filter((r) => r.action === "keep").map((r) => lower(r.word)));
/** a spelling the 2018 book itself uses (as headword or anywhere in 2018-standard text) */
const usedIn2018 = (w: string) => headSet.has(lower(w)) || attested.has(lower(w)) || usedRoots.has(lower(w));
const forbid = new Map<string, { replacedBy: string; source: string }>();
/** exact word forms the book marks wrong (forbidden even if derivable another way) */
const forbiddenFormsFromBook = new Set<string>();
const review: { y: string; x: string }[] = [];

// (A) Spellings the book marks wrong with "×" in its usage notes. A marked word
// that is itself a valid 2018 word (a "do not confuse" note) is not touched.
const marked: { word: string; page: number; context: string }[] = readFileSync(join(DATA, "marked_wrong.jsonl"), "utf8")
  .split("\n").filter(Boolean).map((l) => JSON.parse(l));
/** old form -> 2018 form, used to add REP (suggestion) entries to the .aff */
const replacements = new Map<string, string>();
for (const m of marked) {
  const w = m.word;
  if (usedIn2018(w) || veto.has(lower(w)) || !upstream.spell(w)) continue;
  forbiddenFormsFromBook.add(w); // the exact form, whatever produces it
  // The note usually states the right form just before the mark
  // ("… эмхэтгэл, эмхэтгэх … гэж бичнэ. × эмхтгэл"): take the closest look-alike.
  const right = (m.context.match(/[а-яёөүА-ЯЁӨҮ]+/g) ?? [])
    .filter((t) => t !== w && skeleton(t) === skeleton(w) && usedIn2018(t))
    .sort((a, b) => lev(a, w) - lev(b, w))[0];
  if (right) replacements.set(w, right);
  for (const s of upstream.stem(w)) {
    if (stems.has(s) && !usedIn2018(s) && !veto.has(lower(s))) {
      forbid.set(s, { replacedBy: "", source: `book: marked × on PDF page ${m.page + 1} («${w}»)` });
    }
  }
}

// (B) dict-mn stem vs missing 2018 headword pairs that match a numbered
// principle of the 2018 foreword. Other look-alike pairs go to review only.
const RULES: { id: string; test: (y: string, x: string) => boolean }[] = [
  { // 1.4 descriptive roots take -гана4: палхагна→палхгана, бэмбэгнэ→бэмбэгэнэ, эрвэгнүүр→эрвэгэнүүр
    id: "1.4", test: (y, x) => {
      const n = (s: string) => s.replace(/[аэоөи]?г[аэоөи]?н/g, "Gн");
      return n(y) === n(x) && /[аэоө]гн/.test(y) && /г[аэоө]н/.test(x) && !/[жч]г[аэоө]н/.test(y);
    } },
  { // 1.4 onomatopoeic roots in р/в/ж/ч take -жигна4 / -чигна4: сэржгэнэ→сэржигнэ, балчгана→балчигна
    id: "1.4", test: (y, x) => {
      const n = (s: string) => s.replace(/([жч])и?г[аэоө]?н/g, "$1Gн");
      return n(y) === n(x) && /[жч]г[аэоө]н/.test(y) && /[жч]игн/.test(x);
    } },
  { // 1.5 -аахай4: эрвээхий→эрвээхэй, живүүхий→живүүхэй
    id: "1.5", test: (y, x) => /(аа|ээ|оо|өө|уу|үү)хий$/.test(y) && /(аа|ээ|оо|өө|уу|үү)х[аэоө]й$/.test(x) && y.slice(0, -3) === x.slice(0, -3) },
  { // 1.6 -хуун2/-хуй2 keep the preceding reduced vowel: бүтээгдхүүн→бүтээгдэхүүн
    id: "1.6", test: (y, x) => {
      const n = (s: string) => s.replace(/[аэоөуүи]?х(уун|үүн|уй|үй)/g, "X$1");
      return n(y) === n(x) && /[аэоө]х(уун|үүн|уй|үй)/.test(x) && !/[аэоө]х(уун|үүн|уй|үй)/.test(y);
    } },
  { // 1.7 Mongolian-script -ri/-ni/-li/-gi stems: будли-→будил-, олтриг→олтирог
    id: "1.7", test: (y, x) => [["будил", "будл"], ["олтир", "олтр"], ["голдир", "голдр"], ["халтир", "халтр"], ["бадир", "бадр"], ["давил", "давл"], ["улир", "улр"]]
      .some(([nx, ny]) => x.startsWith(nx!) && y.startsWith(ny!)) },
  { // 1.8 авлига (bribe) vs авлага (receivable)
    id: "1.8", test: (y, x) => x.startsWith("авлиг") && y.startsWith("авилг") },
  { // 1.2 билиг (оюун билиг)
    id: "1.2", test: (y, x) => x.startsWith("билиг") && (y.startsWith("билэг") || y.startsWith("билг")) },
  { // 1.10 -лиг → -лог4 (except гоолиг, ханлиг, зарлиг)
    id: "1.10", test: (y, x) => /лиг$/.test(y) && /л[аоэө]г$/.test(x) && y.slice(0, -3) === x.slice(0, -3) && !["гоолиг", "ханлиг", "зарлиг"].includes(y) },
  { // 1.11 soft sign before я/ё in non-derived words: товъёг→товьёг
    id: "1.11", test: (y, x) => y.includes("ъ") && y.replace(/ъ(?=[яёе])/g, "ь") === x },
  { // 1.13 -хь/-хи → -х: дараахь→дараах
    id: "1.13", test: (y, x) => x.endsWith("х") && (y === x + "ь" || y === x + "и") },
  { // 1.14 reduced vowel restored in -тгэл/-тгол: эмхтгэл→эмхэтгэл, цомхтгол→цомхотгол
    id: "1.14", test: (y, x) => {
      const n = (s: string) => s.replace(/([мх])[эоа]?тг/g, "$1тг");
      return n(y) === n(x) && /[мх]тг/.test(y) && /[мх][эоа]тг/.test(x);
    } },
  { // 1.14 -илгоо/-илга: оношлогоо→оношилгоо, санаачлага→санаачилга
    id: "1.14", test: (y, x) => {
      const n = (s: string) => s.replace(/и?л[аоэө]?г/g, "лG");
      return n(y) === n(x) && /илг/.test(x) && !/илг/.test(y);
    } },
];
for (const x of missing) {
  for (const y of bySkeleton.get(skeleton(x)) ?? []) {
    const ly = lower(y);
    if (ly === lower(x) || ly[0] !== lower(x)[0]) continue;
    if (isCap(y) !== isCap(x) || hasInnerCaps(y) || y.length < 3) continue; // names, abbreviations
    if (usedIn2018(y) || veto.has(ly)) continue;
    if (stems.get(y)!.every((f) => f.includes(FORBIDDEN_FLAG))) continue;
    if (Math.abs(y.length - x.length) > 2 || lev(ly, lower(x)) > 3) continue;
    const rule = RULES.find((r) => r.test(ly, lower(x)));
    const already = forbid.get(y);
    if (already) {
      if (!already.replacedBy && (rule || lev(ly, lower(x)) <= 2)) already.replacedBy = x; // book-marked: name the 2018 form
    } else if (rule) forbid.set(y, { replacedBy: x, source: `principle ${rule.id} of the 2018 foreword` });
    else if (firstVowel(y) === firstVowel(x) && lev(ly, lower(x)) <= 2) review.push({ y, x });
  }
}

// (C) curated rules
for (const r of rules.filter((r) => r.action === "forbid")) {
  // Case-sensitive: "Түвд" (Tibet, now Төвөд) may be forbidden although the
  // unrelated verb "түвд-" (to restrain oneself) is a 2018 headword.
  if (headInfo.has(r.word)) {
    console.warn(`rules-2018.tsv: "${r.word}" is a 2018 headword - forbid rule ignored`);
    continue;
  }
  forbid.set(r.word, { replacedBy: r.params.get("by")?.[0] ?? "", source: `rule ${r.source}` });
}

// (D) word families: dict-mn lists derived words as separate stems
// (товъёг → товъёглоч, пижгэнэ → пижгэнэгд, пижгэнэгдүүл …), so a superseded
// stem's derivatives are forbidden too, unless used in the 2018 book. When the
// 2018 root is known, the 2018 counterpart is created by swapping the root
// (пижгэнэгд → пижигнэгд) with the same affix flags, so no vocabulary is lost.
const derivedAdds = new Map<string, { flags: string[]; from: string }>();
{
  const roots = [...forbid.keys()].filter((y) => y.length >= 4);
  let n = 0;
  for (const z of stems.keys()) {
    if (forbid.has(z) || usedIn2018(z) || veto.has(lower(z))) continue;
    const root = roots.find((y) => z.length > y.length && z.startsWith(y));
    if (!root) continue;
    forbid.set(z, { replacedBy: "", source: `derived from superseded «${root}»` });
    n++;
    const x = forbid.get(root)!.replacedBy;
    if (x) {
      const nw = x + z.slice(root.length);
      if (!stems.has(nw) && !derivedAdds.has(nw)) derivedAdds.set(nw, { flags: stems.get(z)!, from: z });
    }
  }
  console.log(`derived words of superseded stems forbidden: ${n}; 2018 counterparts created: ${derivedAdds.size}`);
}
console.log(`superseded spellings to forbid: ${forbid.size} (+${forbiddenFormsFromBook.size} exact forms marked ×); ${review.length} look-alike pairs left for human review`);

// ------------------------------------------------------------------ step 2: analogs for additions
interface Cand { analog: string; flags: string[] }
const pool = new Map<string, string[]>(); // group key -> analog stems
const groupKey = (h: Head) => (h.paradigm ? `P:${h.paradigm}` : `T:${h.pos ?? "?"}:${h.verb_stem ? "v" : "n"}`);
for (const [w, h] of headInfo) {
  if (!stems.has(w) || forbid.has(w) || !upstream.spell(w)) continue;
  if (stems.get(w)!.some((f) => f.includes("oc") || f.includes(FORBIDDEN_FLAG))) continue;
  const k = groupKey(h);
  const p = pool.get(k);
  if (p) p.push(w);
  else pool.set(k, [w]);
}
function candidates(x: string, h: Head): Cand[] {
  const keys = [groupKey(h)];
  if (h.paradigm) keys.push(`P:${h.paradigm.replace(/\.\d+$/, "")}`); // same class, any harmony subgroup (fallback)
  const out: Cand[] = [];
  const seen = new Set<string>();
  for (const k of keys) {
    let list = pool.get(k) ?? [];
    if (k.startsWith("P:") && k.split(".").length === 2) {
      list = [...pool.entries()].filter(([kk]) => kk.startsWith(k + ".")).flatMap(([, v]) => v);
    }
    const ranked = list
      .filter((a) => isCap(a) === isCap(x))
      .map((a) => ({ a, s: commonSuffix(lower(a), lower(x)) }))
      .sort((p, q) => q.s - p.s || p.a.length - q.a.length);
    for (const { a } of ranked) {
      const flags = stems.get(a)!;
      const sig = flags.join("|");
      if (seen.has(sig)) continue;
      seen.add(sig);
      out.push({ analog: a, flags });
      if (out.length >= 6) return out;
    }
  }
  return out;
}

const toAdd = new Map<string, { cands: Cand[]; pick: number; head: Head; reason: string }>();
for (const x of missing) {
  if (forbid.has(x)) continue;
  const h = headInfo.get(x)!;
  toAdd.set(x, { cands: candidates(x, h), pick: 0, head: h, reason: "2018 headword missing from dict-mn" });
}
for (const r of rules.filter((r) => r.action === "reflag" || r.action === "add")) {
  const h = headInfo.get(r.word) ?? { headword: r.word, verb_stem: false, paradigm: null, pos: "ж.н" };
  const analogs = r.params.get("analog") ?? [];
  const cands: Cand[] = analogs.filter((a) => stems.has(a)).map((a) => ({ analog: a, flags: stems.get(a)! }));
  toAdd.set(r.word, { cands: [...cands, ...candidates(r.word, h)].slice(0, 6), pick: 0, head: h, reason: `rule ${r.source}` });
}

// ------------------------------------------------------------------ step 3: build, verify, retry
/** printed forms no analog could generate: accepted as explicit words */
const exceptionForms = new Map<string, string[]>();
/** forms the rules call wrong but that stay derivable some other way: forbidden explicitly */
const forbiddenForms = new Set<string>();

function render(): string {
  const lines: string[] = [];
  for (const [w, flagList] of stems) {
    // Skip forbidden and re-derived words, and upstream lines of words we add
    // (dict-mn sometimes explicitly forbids a word the 2018 standard lists).
    if (forbid.has(w) || reflagWords.has(w) || toAdd.has(w)) continue;
    for (const f of flagList) lines.push(f ? `${w}/${f}` : w);
  }
  for (const [w, d] of derivedAdds) if (!toAdd.has(w)) for (const f of d.flags) lines.push(f ? `${w}/${f}` : w);
  for (const forms of exceptionForms.values()) for (const f of forms) if (!stems.has(f)) lines.push(f);
  for (const f of new Set([...forbiddenForms, ...forbiddenFormsFromBook])) {
    if (!forbid.has(f)) lines.push(`${f}/${FORBIDDEN_FLAG}`);
  }
  for (const w of forbid.keys()) lines.push(`${w}/${FORBIDDEN_FLAG}`);
  for (const [w, a] of toAdd) {
    const c = a.cands[a.pick];
    if (!c) {
      lines.push(w);
      continue;
    }
    for (const f of c.flags) lines.push(f ? `${w}/${f}` : w);
  }
  return [String(lines.length), ...header, ...lines].join("\n") + "\n";
}

function failures(e: SpellEngine, w: string): { missingForms: string[]; wrongForms: string[] } {
  const forms = mustAccept.get(w) ?? new Set([w]);
  return {
    missingForms: [...forms].filter((f) => !e.spell(f)),
    wrongForms: [...(mustReject.get(w) ?? [])].filter((f) => e.spell(f)),
  };
}

let dicText = "";
let engine: SpellEngine | null = null;
const best = new Map<string, { pick: number; score: number }>();
for (let round = 0; round < 6; round++) {
  dicText = render();
  engine?.dispose();
  engine = await engineFor(dicText);
  let retry = 0;
  for (const [w, a] of toAdd) {
    const f = failures(engine, w);
    const score = f.missingForms.length + 10 * f.wrongForms.length;
    const b = best.get(w);
    if (!b || score < b.score) best.set(w, { pick: a.pick, score });
    if (score > 0 && a.pick + 1 < a.cands.length) {
      a.pick++;
      retry++;
    } else if (score > 0) {
      a.pick = best.get(w)!.pick; // exhausted: keep the best seen
    }
  }
  console.log(`round ${round + 1}: ${retry} words retried with another analog`);
  if (retry === 0) break;
}
for (const [w, a] of toAdd) a.pick = best.get(w)?.pick ?? a.pick;
dicText = render();
engine?.dispose();
engine = await engineFor(dicText);
for (const w of toAdd.keys()) {
  const f = failures(engine, w);
  if (f.missingForms.length) exceptionForms.set(w, f.missingForms);
  for (const r of f.wrongForms) forbiddenForms.add(r);
}
if (exceptionForms.size || forbiddenForms.size) {
  console.log(`explicit forms: ${[...exceptionForms.values()].flat().length} accepted, ${forbiddenForms.size} forbidden`);
  dicText = render();
  engine.dispose();
  engine = await engineFor(dicText);
}

// ------------------------------------------------------------------ outputs
writeFileSync(join(OUT, "mn_MN.dic"), dicText);
// .aff: upstream + REP entries so that a superseded spelling suggests its 2018 form first.
for (const [y, f] of forbid) if (f.replacedBy) replacements.set(y, f.replacedBy);
{
  const affLines = aff.toString("utf8").split(/\r?\n/);
  const head = affLines.findIndex((l) => /^REP\s+\d+\s*$/.test(l));
  let last = head;
  while (affLines[last + 1]?.startsWith("REP ")) last++;
  const rep = [...replacements].filter(([a, b]) => a && b && a !== b && !/\s/.test(a + b)).map(([a, b]) => `REP ${a} ${b}`);
  affLines[head] = `REP ${Number(affLines[head]!.split(/\s+/)[1]) + rep.length}`;
  // No comment line here: Hunspell reads exactly N lines after "REP N".
  affLines.splice(last + 1, 0, ...rep);
  writeFileSync(join(OUT, "mn_MN.aff"), affLines.join("\n"));
  console.log(`REP entries added for suggestions: ${rep.length}`);
}
copyFileSync(join(UP, "LICENSE"), join(OUT, "LICENSE"));
copyFileSync(join(UP, "README_mn_MN.txt"), join(OUT, "README_mn_MN.txt"));
copyFileSync(join(UP, "supplement.dic"), join(OUT, "supplement.dic"));

const changes: string[] = ["action\tword\tdetail\tsource"];
for (const [w, f] of [...forbid].sort()) changes.push(`forbid\t${w}\t${f.replacedBy ? `2018: ${f.replacedBy}` : "whole word family"}\t${f.source}`);
for (const w of [...forbiddenFormsFromBook].sort()) if (!forbid.has(w)) changes.push(`forbid-form\t${w}\texact form\tbook: marked ×`);
for (const [w, d] of [...derivedAdds].sort()) if (!toAdd.has(w)) changes.push(`add-derived\t${w}\tflags of «${d.from}»\t2018 counterpart of a superseded derivative`);
writeFileSync(
  join(OUT, "REVIEW-2018.tsv"),
  [
    "# Look-alike pairs NOT applied: a dict-mn stem not used in the 2018 book that resembles a",
    "# 2018 headword dict-mn lacks, but matches no numbered 2018 principle. Many are different",
    "# words. To forbid one, add a line to rules-2018.tsv:  forbid<TAB>word<TAB>by=<2018 form><TAB>reviewed",
    "dict-mn\t2018 headword",
    ...review.map((r) => `${r.y}\t${r.x}`).sort(),
  ].join("\n") + "\n",
);
let unresolved = 0;
for (const [w, a] of [...toAdd].sort()) {
  const c = a.cands[a.pick];
  const f = failures(engine, w);
  if (f.missingForms.length || f.wrongForms.length) unresolved++;
  const extra = exceptionForms.get(w);
  const detail = (c ? `flags of «${c.analog}»` : "no flags") + (extra ? `; explicit forms: ${extra.join(", ")}` : "");
  const issues = f.missingForms.length || f.wrongForms.length
    ? ` — UNVERIFIED forms rejected: ${f.missingForms.slice(0, 5).join(", ")}${f.wrongForms.length ? `; still accepted: ${f.wrongForms.join(", ")}` : ""}`
    : mustAccept.has(w) ? ` — verified on ${mustAccept.get(w)!.size} forms from the book` : "";
  changes.push(`${reflagWords.has(w) ? "reflag" : "add"}\t${w}\t${detail}${issues}\t${a.reason}`);
}
writeFileSync(join(OUT, "CHANGES.tsv"), changes.join("\n") + "\n");

const forbiddenStillAccepted = [...forbid.keys()].filter((w) => engine!.spell(w));
const headStillRejected = [...headInfo.keys()].filter((w) => !engine!.spell(w));
const summary = {
  upstream: "dict-mn 2026.09.21",
  headwords_2018: headInfo.size,
  rejected_by_upstream: missing.length,
  forbidden_superseded: forbid.size,
  forbidden_exact_forms_marked_in_book: forbiddenFormsFromBook.size,
  derived_2018_counterparts_added: derivedAdds.size,
  review_pairs_not_applied: review.length,
  added_or_reflagged: toAdd.size,
  verified_with_book_forms: [...toAdd.keys()].filter((w) => mustAccept.has(w)).length,
  explicit_forms_added: [...exceptionForms.values()].flat().length,
  explicit_forms_forbidden: [...forbiddenForms],
  unresolved_after_retries: unresolved,
  forbidden_still_accepted: forbiddenStillAccepted,
  headwords_still_rejected: headStillRejected.length,
  headwords_still_rejected_sample: headStillRejected.slice(0, 20),
};
writeFileSync(join(OUT, "build-summary.json"), JSON.stringify(summary, null, 1));
console.log(summary);
engine.dispose();
upstream.dispose();

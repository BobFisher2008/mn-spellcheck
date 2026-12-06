/**
 * Builds the question bank for the spelling games from the checker itself.
 *
 *   node tools/games/build-bank.ts [out.json]      (build/build.mjs games runs this)
 *
 * The games never re-type a rule: each answer is what expectedQuestionParticle / expectedBeVe
 * return, each explanation is the message checkRules gives for the wrong answer, and each
 * misspelling is a vowel-harmony slip that Hunspell rejects. The bank ships as static JSON, so the
 * game page needs no dictionary or WebAssembly at all.
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createHunspellEngine, type HunspellEngine } from "../../src/engine/hunspell.ts";
import { checkRules, expectedBeVe, expectedQuestionParticle } from "../../src/core/rules.ts";
import { WORDS } from "../../src/games/words.ts";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");

export interface ChoiceItem {
  /** Sentence with "___" where the answer goes. */
  prompt: string;
  options: string[];
  answer: string;
  /** Checker's explanation, in Mongolian. */
  why: string;
}
export interface Bank {
  dictionary: string;
  particle: ChoiceItem[];
  beve: ChoiceItem[];
  spelling: ChoiceItem[];
  /** Words left out of a game because the rules do not decide them. */
  skipped: { particle: string[]; beve: string[]; spelling: string[] };
}

export async function loadEngine(variant = "mn_MN_2018"): Promise<HunspellEngine> {
  const d = join(ROOT, "dictionaries");
  return createHunspellEngine({
    aff: readFileSync(join(d, variant, "mn_MN.aff")),
    dics: [readFileSync(join(d, variant, "mn_MN.dic")), readFileSync(join(d, "mn_MN", "supplement.dic"))],
  });
}

const PARTICLES = ["уу", "үү", "юу", "юү"];
// Vowel slips learners and fast typists make: same rounding other backness, or other rounding
const SLIPS: Record<string, string[]> = { а: ["э", "о"], э: ["а", "ө"], о: ["ө", "а"], ө: ["о", "э"], у: ["ү"], ү: ["у"] };

/**
 * Spelling variants that differ from `w` by one vowel slip and that the dictionary rejects.
 * A long vowel changes as a whole (ээж → ааж, not аэж): that is the slip people actually make.
 */
function misspellings(w: string, engine: HunspellEngine): string[] {
  const out = new Set<string>();
  for (const m of w.matchAll(/([аэоөуү])\1*/g)) {
    for (const s of SLIPS[m[1]!] ?? []) {
      const v = w.slice(0, m.index) + s.repeat(m[0].length) + w.slice(m.index! + m[0].length);
      if (!engine.spell(v)) out.add(v);
    }
  }
  return [...out];
}

/** Picks `n` items spread evenly over `arr` (deterministic, so builds are reproducible). */
const spread = <T>(arr: T[], n: number) => (arr.length <= n ? arr : Array.from({ length: n }, (_, i) => arr[Math.floor((i * arr.length) / n)]!));

export function buildBank(engine: HunspellEngine, words: readonly string[] = WORDS): Bank {
  const bank: Bank = { dictionary: "mn_MN_2018", particle: [], beve: [], spelling: [], skipped: { particle: [], beve: [], spelling: [] } };
  for (const w of words) {
    if (!engine.spell(w)) throw new Error(`src/games/words.ts: the dictionary rejects «${w}»`);

    const p = expectedQuestionParticle(w);
    if (p) {
      const wrong = PARTICLES.find((x) => x !== p)!;
      const why = checkRules(`Энэ ${w} ${wrong}?`).find((f) => f.rule === "question-particle")!.message;
      bank.particle.push({ prompt: `Энэ ${w} ___?`, options: PARTICLES, answer: p, why });
    } else bank.skipped.particle.push(w);

    const b = expectedBeVe(w);
    if (b) {
      const why = checkRules(`Энэ ямар ${w} ${b === "бэ" ? "вэ" : "бэ"}?`).find((f) => f.rule === "be-ve")!.message;
      bank.beve.push({ prompt: `Энэ ямар ${w} ___?`, options: ["бэ", "вэ"], answer: b, why });
    } else bank.skipped.beve.push(w);

    const wrongs = spread(misspellings(w, engine), 2);
    if (wrongs.length > 0) { // 2 or 3 options: short words often have only one non-word slip
      bank.spelling.push({
        prompt: "Аль нь зөв бичигдсэн бэ?",
        options: [w, ...wrongs],
        answer: w,
        why: `2018 оны журамласан толийн дагуу «${w}» гэж бичнэ.`,
      });
    } else bank.skipped.spelling.push(w);
  }
  return bank;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const out = resolve(process.argv[2] ?? join(ROOT, "dist", "games", "bank.json"));
  const engine = await loadEngine();
  const bank = buildBank(engine);
  engine.dispose();
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify(bank));
  console.log(`games bank -> ${out} (particle ${bank.particle.length}, бэ/вэ ${bank.beve.length}, spelling ${bank.spelling.length})`);
}

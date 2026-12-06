/**
 * Builds the question bank for the kids' spelling games from the checker itself.
 *
 *   node tools/games/build-bank.ts [out.json]      (build/build.mjs games runs this)
 *
 * The games never re-type a rule: each answer is what expectedQuestionParticle / expectedBeVe
 * return, each wrong particle is one checkRules corrects to the answer, each misspelling is a
 * vowel-harmony slip that Hunspell rejects, and the rule texts shown to parents are the messages
 * checkRules gives. The bank ships as static JSON, so the game page needs no dictionary or WASM.
 *
 * Games (ages 3-5): match - pick the word for the picture (2 words); letter - pick the first letter.
 * Games (ages 6-8): spelling - pick the right spelling; particle - уу/үү, юу/юү; beve - бэ/вэ.
 * Every question has 2 or 3 big options, so the youngest players are not overwhelmed.
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createHunspellEngine, type HunspellEngine } from "../../src/engine/hunspell.ts";
import { checkRules, expectedBeVe, expectedQuestionParticle } from "../../src/core/rules.ts";
import { WORDS, type GameWord } from "../../src/games/words.ts";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");

export interface Item {
  emoji: string;
  /** The pictured word. */
  word: string;
  /** Text around the answer: "___" marks the gap. Empty for picture-only questions. */
  prompt: string;
  options: string[];
  answer: string;
}
export type GameId = "match" | "letter" | "spelling" | "particle" | "beve";
export interface Bank {
  dictionary: string;
  games: Record<GameId, Item[]>;
  /** The checker's own rule texts, shown to parents. */
  rules: { particle: string; beve: string };
  /** Words left out of a game because the rules do not decide them or no question can be made. */
  skipped: Partial<Record<GameId, string[]>>;
}

export async function loadEngine(variant = "mn_MN_2018"): Promise<HunspellEngine> {
  const d = join(ROOT, "dictionaries");
  return createHunspellEngine({
    aff: readFileSync(join(d, variant, "mn_MN.aff")),
    dics: [readFileSync(join(d, variant, "mn_MN.dic")), readFileSync(join(d, "mn_MN", "supplement.dic"))],
  });
}

/** The other particle of the same length: уу ↔ үү, юу ↔ юү (the vowel-harmony choice). */
const HARMONY_PAIR: Record<string, string> = { уу: "үү", үү: "уу", юу: "юү", юү: "юу" };
// Vowel slips learners make: same rounding other backness, or other rounding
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
const first = (w: string) => w[0]!.toUpperCase();

export function buildBank(engine: HunspellEngine, words: readonly GameWord[] = WORDS): Bank {
  const games: Bank["games"] = { match: [], letter: [], spelling: [], particle: [], beve: [] };
  const skipped: Bank["skipped"] = {};
  const skip = (g: GameId, w: string) => (skipped[g] ??= []).push(w);
  const letters = [...new Set(words.map((x) => first(x.word)))];

  words.forEach(({ word, emoji }, i) => {
    if (!engine.spell(word)) throw new Error(`src/games/words.ts: the dictionary rejects «${word}»`);

    // match: the pictured word and one other word that starts with a different letter
    for (let k = 1; k < words.length; k++) {
      const other = words[(i + k * 7) % words.length]!.word;
      if (first(other) !== first(word)) { games.match.push({ emoji, word, prompt: "", options: [word, other], answer: word }); break; }
    }

    // letter: first letter, plus two other first letters from the list
    const others = letters.filter((l) => l !== first(word));
    games.letter.push({ emoji, word, prompt: "", options: [first(word), others[i % others.length]!, others[(i * 5 + 3) % others.length]!].filter((l, j, a) => a.indexOf(l) === j), answer: first(word) });

    // spelling: the word and up to two slips the dictionary rejects
    const wrongs = spread(misspellings(word, engine), 2);
    if (wrongs.length) games.spelling.push({ emoji, word, prompt: "", options: [word, ...wrongs], answer: word });
    else skip("spelling", word);

    const p = expectedQuestionParticle(word);
    if (p) games.particle.push({ emoji, word, prompt: `Энэ ${word} ___?`, options: [p, HARMONY_PAIR[p]!], answer: p });
    else skip("particle", word);

    const b = expectedBeVe(word);
    if (b) games.beve.push({ emoji, word, prompt: `Энэ ямар ${word} ___?`, options: ["бэ", "вэ"], answer: b });
    else skip("beve", word);
  });

  const rules = {
    particle: checkRules("Ширээ үү?").find((f) => f.rule === "question-particle")!.message,
    beve: checkRules("Хэн вэ?").find((f) => f.rule === "be-ve")!.message,
  };
  return { dictionary: "mn_MN_2018", games, rules, skipped };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const out = resolve(process.argv[2] ?? join(ROOT, "dist", "games", "bank.json"));
  const engine = await loadEngine();
  const bank = buildBank(engine);
  engine.dispose();
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify(bank));
  console.log(`games bank -> ${out} (${Object.entries(bank.games).map(([k, v]) => `${k} ${v.length}`).join(", ")})`);
}

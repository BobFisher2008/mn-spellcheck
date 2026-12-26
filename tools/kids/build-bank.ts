/**
 * Builds the question bank for the kids' spelling games from the checker itself.
 *
 *   node tools/kids/build-bank.ts [out.json]      (build/build.mjs games runs this)
 *
 * The games never re-type a rule: each answer is what expectedQuestionParticle / expectedBeVe
 * return, each wrong particle is one checkRules corrects to the answer, each misspelling is a
 * vowel-harmony slip that Hunspell rejects, and the rule texts shown to parents are the messages
 * checkRules gives. The bank ships as static JSON, so the game page needs no dictionary or WASM.
 *
 * Games, easiest first (src/kids/spelling/spelling.ts turns them into 10 levels):
 *   letter   - pick the first letter                    match    - pick the word for the picture
 *   build    - spell a short word (2-3 letters) from letter tiles; build2 - the same, 4-5 letters
 *   missing  - fill in the missing vowel: the other options are vowels the dictionary rejects there
 *   long     - long or short vowel (муур / мур): the wrong one is rejected by the dictionary
 *   spelling - pick the right spelling (vowel-harmony slips the dictionary rejects)
 *   particle - уу/үү, юу/юү;  beve - бэ/вэ;  capital - a sentence starts with a capital letter
 * Every choice question has 2 or 3 big options, so the youngest players are not overwhelmed.
 *
 * Words start with a capital letter wherever a word stands on its own (picture word, options, the
 * word built from tiles: its first tile is the capital letter), as a sentence does. Inside a sentence
 * (уу/үү, бэ/вэ questions) only the sentence's first word is capitalized. The dictionary checks run
 * on the word as listed; Hunspell accepts the capitalized form of every word it accepts.
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createHunspellEngine, type HunspellEngine } from "../../src/engine/hunspell.ts";
import { checkRules, expectedBeVe, expectedQuestionParticle } from "../../src/core/rules.ts";
import { WORDS, type GameWord } from "../../src/kids/spelling/words.ts";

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
export type GameId = "letter" | "match" | "build" | "missing" | "build2" | "long" | "spelling" | "particle" | "beve" | "capital";
export const GAME_IDS: readonly GameId[] = ["letter", "match", "build", "missing", "build2", "long", "spelling", "particle", "beve", "capital"];
/** Spell-out games: options are the word's letters (tiles, may repeat) and the answer is the word. */
export const TILE_GAMES: readonly GameId[] = ["build", "build2"];
export interface Bank {
  dictionary: string;
  games: Record<GameId, Item[]>;
  /** The checker's own rule texts, shown to parents. */
  rules: { particle: string; beve: string; capital: string };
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
/** The particle of the other length, same harmony: уу ↔ юу, үү ↔ юү (the long-vowel choice). */
const LENGTH_PAIR: Record<string, string> = { уу: "юу", юу: "уу", үү: "юү", юү: "үү" };
// Vowel slips learners make: same rounding other backness, or other rounding
const SLIPS: Record<string, string[]> = { а: ["э", "о"], э: ["а", "ө"], о: ["ө", "а"], ө: ["о", "э"], у: ["ү"], ү: ["у"] };

/** A wrong option must be rejected as written in the game too, with its capital letter: some are names (Атас). */
const rejected = (v: string, engine: HunspellEngine) => !engine.spell(v) && !engine.spell(v[0]!.toUpperCase() + v.slice(1));

/**
 * Spelling variants that differ from `w` by one vowel slip and that the dictionary rejects.
 * A long vowel changes as a whole (ээж → ааж, not аэж): that is the slip people actually make.
 */
function misspellings(w: string, engine: HunspellEngine): string[] {
  const out = new Set<string>();
  for (const m of w.matchAll(/([аэоөуү])\1*/g)) {
    for (const s of SLIPS[m[1]!] ?? []) {
      const v = w.slice(0, m.index) + s.repeat(m[0].length) + w.slice(m.index! + m[0].length);
      if (rejected(v, engine)) out.add(v);
    }
  }
  return [...out];
}

const VOWELS = "аэоөуүи";
/** One vowel left out (written "___"), with up to two other vowels the dictionary rejects in that place. */
function missingVowel(w: string, engine: HunspellEngine): { prompt: string; answer: string; wrongs: string[] } | null {
  for (let i = 0; i < w.length; i++) {
    const v = w[i]!;
    if (!VOWELS.includes(v)) continue;
    const order = [...(SLIPS[v] ?? []), ...VOWELS].filter((x, j, a) => x !== v && a.indexOf(x) === j);
    const wrongs = order.filter((x) => rejected(w.slice(0, i) + x + w.slice(i + 1), engine)).slice(0, 2);
    if (wrongs.length === 2) return { prompt: w.slice(0, i) + "___" + w.slice(i + 1), answer: v, wrongs };
  }
  return null;
}

/** The word with one long vowel made short (муур → мур) or a short one made long, if the dictionary rejects it. */
function lengthSlip(w: string, engine: HunspellEngine): string | null {
  const runs = [...w.matchAll(/([аэоөуүи])\1*/g)];
  const variants = [
    ...runs.filter((m) => m[0].length === 2).map((m) => w.slice(0, m.index) + m[1] + w.slice(m.index! + 2)),
    // Lengthening only the first vowel, and never the first half of a diphthong (ай, ой...)
    ...runs.slice(0, 1).filter((m) => m[0].length === 1 && m[1] !== "и" && !/[йи]/.test(w[m.index! + 1] ?? ""))
      .map((m) => w.slice(0, m.index) + m[1]!.repeat(2) + w.slice(m.index! + 1)),
  ];
  return variants.find((v) => rejected(v, engine)) ?? null;
}

/** The sentence used by the capital-letter game (4 words, so checkRules looks at its first letter). */
export const capitalSentence = (word: string) => `Энэ бол сайхан ${word}.`;

/** Picks `n` items spread evenly over `arr` (deterministic, so builds are reproducible). */
const spread = <T>(arr: T[], n: number) => (arr.length <= n ? arr : Array.from({ length: n }, (_, i) => arr[Math.floor((i * arr.length) / n)]!));
const first = (w: string) => w[0]!.toUpperCase();
/** The word as it stands on its own: first letter capital. */
export const cap = (w: string) => w[0]!.toUpperCase() + w.slice(1);

export function buildBank(engine: HunspellEngine, words: readonly GameWord[] = WORDS): Bank {
  const games = Object.fromEntries(GAME_IDS.map((g) => [g, [] as Item[]])) as Bank["games"];
  const skipped: Bank["skipped"] = {};
  const skip = (g: GameId, w: string) => (skipped[g] ??= []).push(w);
  const letters = [...new Set(words.map((x) => first(x.word)))];

  words.forEach(({ word, emoji }, i) => {
    if (!engine.spell(word)) throw new Error(`src/kids/spelling/words.ts: the dictionary rejects «${word}»`);

    // match: the pictured word and two other words, each starting with another letter (the
    // youngest levels show only the first other word; the placement test shows all three)
    const others: string[] = [];
    for (let k = 1; k < words.length && others.length < 2; k++) {
      const other = words[(i + k * 7) % words.length]!.word;
      if (first(other) !== first(word) && !others.some((o) => first(o) === first(other))) others.push(other);
    }
    games.match.push({ emoji, word, prompt: "", options: [word, ...others].map(cap), answer: cap(word) });

    // letter: first letter, plus two other first letters from the list
    const otherLetters = letters.filter((l) => l !== first(word));
    games.letter.push({ emoji, word, prompt: "", options: [first(word), otherLetters[i % otherLetters.length]!, otherLetters[(i * 5 + 3) % otherLetters.length]!].filter((l, j, a) => a.indexOf(l) === j), answer: first(word) });

    // build / build2: spell the word from its own letters (tiles), the first one a capital letter
    const letterCount = [...word].length;
    if (letterCount <= 3) games.build.push({ emoji, word, prompt: "", options: [...cap(word)], answer: cap(word) });
    else if (letterCount <= 5) games.build2.push({ emoji, word, prompt: "", options: [...cap(word)], answer: cap(word) });

    // missing: one vowel left out
    const gap = missingVowel(word, engine);
    // a missing first letter is a capital letter, like its options
    const atStart = gap?.prompt.startsWith("___");
    const big = (v: string) => (atStart ? v.toUpperCase() : v);
    if (gap) games.missing.push({ emoji, word, prompt: atStart ? gap.prompt : cap(gap.prompt), options: [gap.answer, ...gap.wrongs].map(big), answer: big(gap.answer) });
    else skip("missing", word);

    // long: long or short vowel
    const slip = lengthSlip(word, engine);
    // a third option for the placement test: a vowel-harmony slip, also rejected by the dictionary
    const third = misspellings(word, engine).find((m) => m !== slip);
    if (slip) games.long.push({ emoji, word, prompt: "", options: (third ? [word, slip, third] : [word, slip]).map(cap), answer: cap(word) });
    else skip("long", word);

    // capital: the sentence with and without its capital letter (checkRules corrects the second)
    const sentence = capitalSentence(word);
    games.capital.push({ emoji, word, prompt: "", options: [sentence, sentence[0]!.toLowerCase() + sentence.slice(1)], answer: sentence });

    // spelling: the word and up to two slips the dictionary rejects
    const wrongs = spread(misspellings(word, engine), 2);
    if (wrongs.length) games.spelling.push({ emoji, word, prompt: "", options: [word, ...wrongs].map(cap), answer: cap(word) });
    else skip("spelling", word);

    const p = expectedQuestionParticle(word);
    if (p) games.particle.push({ emoji, word, prompt: `Энэ ${word} ___?`, options: [p, HARMONY_PAIR[p]!, LENGTH_PAIR[p]!], answer: p });
    else skip("particle", word);

    const b = expectedBeVe(word);
    if (b) games.beve.push({ emoji, word, prompt: `Энэ ямар ${word} ___?`, options: ["бэ", "вэ"], answer: b });
    else skip("beve", word);
  });

  const rules = {
    particle: checkRules("Ширээ үү?").find((f) => f.rule === "question-particle")!.message,
    beve: checkRules("Хэн вэ?").find((f) => f.rule === "be-ve")!.message,
    capital: checkRules(capitalSentence("нохой").toLowerCase()).find((f) => f.rule === "sentence-capital")!.message,
  };
  return { dictionary: "mn_MN_2018", games, rules, skipped };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const out = resolve(process.argv[2] ?? join(ROOT, "dist", "games", "bank.json"));
  const engine = await loadEngine();
  const bank = buildBank(engine);
  engine.dispose();
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify(bank));
  // The same bank as a classic script, so the page also works from file:// (the Android app)
  writeFileSync(out.replace(/\.json$/, ".js"), `window.MN_KIDS_BANK=${JSON.stringify(bank)};
`);
  console.log(`games bank -> ${out} (${Object.entries(bank.games).map(([k, v]) => `${k} ${v.length}`).join(", ")})`);
}

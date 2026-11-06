/**
 * Mongolian vowel harmony helpers (owner-reviewed 2026-11-06, see test/rules/cases.tsv):
 *  - back vowels а о у (and я ё), front vowels э ө ү (and е); и, ы, й are neutral;
 *  - a word with only neutral vowels takes front-vowel suffixes (жил → жилүүд);
 *  - harmony also involves rounding (уул → уулаар, ном → номоор, гэр → гэрээр, өр → өрөөр);
 *  - vowel deletion (хүүхэд → хүүхдээр) follows lexical conditions, so it is never applied on
 *    its own: every candidate generated here must be accepted by the dictionary.
 *
 * Used to rank better suggestions first for typical keyboard / harmony mistakes:
 *   одор → өдөр, монго → мөнгө, хумуус → хүмүүс, хүүхэдаар → хүүхдээр.
 */

export type Harmony = "back" | "front" | "mixed" | "unknown";

const BACK = /[аоуяё]/;
const FRONT = /[эөүе]/;

/** Harmony class of a (lower- or upper-case) Cyrillic word. "mixed": loanword/compound - don't guess. */
export function harmonyOf(word: string): Harmony {
  const w = word.toLowerCase();
  const back = BACK.test(w), front = FRONT.test(w);
  if (back && !front) return "back";
  if (front && !back) return "front";
  if (back && front) return "mixed";
  if (/ю/.test(w)) return "unknown"; // ю is йу or йү
  return /[иый]/.test(w) ? "front" : "unknown"; // neutral-only words take front suffixes
}

const CLASS_MAP: Record<string, { aoeo: string; u: string }> = {
  а: { aoeo: "а", u: "у" },
  о: { aoeo: "о", u: "у" },
  э: { aoeo: "э", u: "ү" },
  ө: { aoeo: "ө", u: "ү" },
};
const ROUND_PAIR: Record<string, string> = { о: "ө", ө: "о", у: "ү", ү: "у" };
const DELETABLE = new Set("аоуэөүи");
const VOWELS = new Set("аоуэөүиыяёеюй");
const MAX_TOGGLE_POSITIONS = 8;

export function levenshtein(a: string, b: string): number {
  const d = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let prev = d[0]!;
    d[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = d[j]!;
      d[j] = Math.min(d[j]! + 1, d[j - 1]! + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return d[b.length]!;
}

/** Cost of typing `x` instead of `y`: cheap for harmony/rounding slips, 1 for anything else. */
function substitutionCost(x: string, y: string): number {
  if (x === y) return 0;
  const p = x < y ? x + y : y + x;
  if (p === "оө" || p === "уү" || p === "аэ") return 0.25; // same rounding, other backness
  if (p === "ао" || p === "эө") return 0.5; // same backness, other rounding
  if (p === "аө" || p === "оэ") return 0.75;
  return 1;
}

/** Weighted edit distance where vowel-harmony slips are cheap (case-insensitive). */
export function harmonyDistance(a: string, b: string): number {
  a = a.toLowerCase();
  b = b.toLowerCase();
  const d = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let prev = d[0]!;
    d[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = d[j]!;
      d[j] = Math.min(d[j]! + 1, d[j - 1]! + 1, prev + substitutionCost(a[i - 1]!, b[j - 1]!));
      prev = tmp;
    }
  }
  return d[b.length]!;
}

function matchCase(original: string, lower: string): string {
  if (original === original.toUpperCase() && original !== original.toLowerCase() && original.length > 1) return lower.toUpperCase();
  return original[0] !== original[0]!.toLowerCase() ? lower[0]!.toUpperCase() + lower.slice(1) : lower;
}

/**
 * Dictionary-validated candidates that differ from `word` only in vowel harmony / rounding
 * (whole-word class mapping, any subset of о↔ө / у↔ү) and optionally one deleted short vowel.
 * Ordered by edit distance, closest first.
 */
export function harmonyCandidates(word: string, isWord: (w: string) => boolean): string[] {
  const lower = word.toLowerCase();
  if (!/^[а-яёөү]+$/.test(lower) || lower.length < 2) return [];
  const bases = new Set<string>([lower]);
  for (const cls of Object.values(CLASS_MAP)) {
    bases.add([...lower].map((c) => ("аоэө".includes(c) ? cls.aoeo : "уү".includes(c) ? cls.u : c)).join(""));
  }
  const toggles = [...lower].flatMap((c, i) => (c in ROUND_PAIR ? [i] : []));
  if (toggles.length <= MAX_TOGGLE_POSITIONS) {
    const chars = [...lower];
    for (let m = 1; m < 1 << toggles.length; m++) {
      const c = chars.slice();
      toggles.forEach((p, b) => { if (m & (1 << b)) c[p] = ROUND_PAIR[c[p]!]!; });
      bases.add(c.join(""));
    }
  }
  const all = new Set<string>(bases);
  for (const b of bases) {
    for (let i = 1; i < b.length - 1; i++) {
      const c = b[i]!;
      if (!DELETABLE.has(c) || b[i - 1] === c || b[i + 1] === c) continue; // never split a long vowel
      if (VOWELS.has(b[i - 1]!) || VOWELS.has(b[i + 1]!)) continue; // only between consonants
      all.add(b.slice(0, i) + b.slice(i + 1));
    }
  }
  all.delete(lower);
  const out = [...all].map((c) => matchCase(word, c)).filter((c) => isWord(c));
  // Closest first under the harmony-weighted distance (одор: өдөр 0.5 before адар 1.0),
  // then plain edit distance, then generation order.
  return out
    .map((c, i) => ({ c, h: harmonyDistance(lower, c), d: levenshtein(lower, c.toLowerCase()), i }))
    .sort((a, b) => a.h - b.h || a.d - b.d || a.i - b.i)
    .map((x) => x.c);
}

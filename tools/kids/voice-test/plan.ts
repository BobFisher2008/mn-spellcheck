/**
 * The narrator test: which of two voices do children choose to play with again?
 * What both speakers record, how each child's turn is arranged, and how the answers are counted.
 * No browser and no files here, so all of it can be tested (test/kids/voice-test.test.ts).
 */
export type Voice = "A" | "B";
export const VOICES: readonly Voice[] = ["A", "B"];
/** How a voice is called on paper and on the adult's screen: Cyrillic letters, never «man» or «woman». */
export const NAME: Record<Voice, string> = { A: "А", B: "Б" };

/** Two activities of the same shape, so the second is not a repeat of the first: two animals, a thing, the sky; a vowel, a held sound, a short sound. */
export const SETS = [
  { words: ["муур", "загас", "бөмбөг", "нар"], letters: ["а", "м", "г"] },
  { words: ["нохой", "шувуу", "алим", "сар"], letters: ["о", "н", "б"] },
] as const;
/** After both have played, the child chooses four times. An even number: a child who always takes the same side ends level. */
export const TURNS = ["л", "з", "д", "ө"] as const;
export const PRAISE = ["good1", "good2", "good4"] as const;
export const LINES = ["hello", "pictures", "find", "feed", ...PRAISE, "again", "look", "sticker", "bye"];

export interface Arrangement { first: Voice; /** Which set the first voice plays. */ set: 0 | 1; /** Scarf of voice A; B has the other. */ scarf: 0 | 1; /** Who stands on the left at the first choice; they swap every time. */ left: Voice }
/** The n-th child of an age group. Every eight children, each voice comes first, plays each set, wears each scarf and starts on each side equally often. */
export function arrange(n: number): Arrangement {
  const a = n & 1, b = (n >> 1) & 1, c = (n >> 2) & 1;
  return { first: VOICES[a]!, set: b as 0 | 1, scarf: c as 0 | 1, left: VOICES[a ^ b ^ c]! };
}
export const other = (v: Voice): Voice => (v === "A" ? "B" : "A");
export const leftAt = (a: Arrangement, turn: number): Voice => (turn % 2 ? other(a.left) : a.left);

export interface Round { /** Pictures tapped again after all four had been heard: listening for its own sake. */ extra: number; /** Asked to hear a line again. */ replays: number; /** Letters found at the first try, of three. */ right: number; seconds: number }
export const BANDS = [[2, 3], [4, 5], [6, 8]] as const;
export type Sex = "girl" | "boy" | "";
export interface Child extends Arrangement { n: number; age: number; sex: Sex; rounds: Partial<Record<Voice, Round>>; picks: Voice[] }
export const bandOf = (age: number): number => BANDS.findIndex(([from, to]) => age >= from && age <= to);
export const complete = (c: Child): boolean => c.picks.length === TURNS.length;

/** The voice chosen three or four times out of four; null when it was two and two. */
export function preferred(c: Child): Voice | null {
  const a = c.picks.filter((p) => p === "A").length;
  return a * 2 > c.picks.length ? "A" : a * 2 < c.picks.length ? "B" : null;
}

/** Chance of a split at least this uneven if children had no preference at all (exact, both directions). */
export function chance(a: number, b: number): number {
  const n = a + b, most = Math.max(a, b);
  let term = 1, sum = 0; // term = n over i
  for (let i = n; i >= most; i--) { sum += term; term = (term * i) / (n - i + 1); }
  return Math.min(1, (2 * sum) / 2 ** n);
}
/** How many of n must choose the same voice before it counts as a real difference; null if n is too few for any result. */
export function needed(n: number): number | null {
  for (let k = Math.ceil(n / 2); k <= n; k++) if (chance(k, n - k) < 0.05) return k;
  return null;
}

export interface Tally { children: number; A: number; B: number; level: number; extra: Record<Voice, number>; right: Record<Voice, number> }
export function tally(children: readonly Child[]): Tally {
  const done = children.filter(complete);
  const mean = (v: Voice, f: "extra" | "right") => (done.length ? done.reduce((s, c) => s + (c.rounds[v]?.[f] ?? 0), 0) / done.length : 0);
  const count = (v: Voice | null) => done.filter((c) => preferred(c) === v).length;
  return { children: done.length, A: count("A"), B: count("B"), level: count(null), extra: { A: mean("A", "extra"), B: mean("B", "extra") }, right: { A: mean("A", "right"), B: mean("B", "right") } };
}
export type Verdict = Voice | "few" | "none";
export const verdict = (t: Tally): Verdict => (chance(t.A, t.B) < 0.05 ? (t.A > t.B ? "A" : "B") : t.A + t.B < 20 ? "few" : "none");

const SEX: Record<Sex, string> = { girl: "охин", boy: "хүү", "": "" }, yes = (b: boolean) => (b ? "тийм" : "үгүй");
export const csv = (children: readonly Child[], rehearsal: boolean): string => [
  ["хүүхэд", "нас", "хүйс", "эхний хоолой", "зургийн багц", "А хоолойн ороолт", "зүүн талд", ...["дахин дарсан", "дахин сонссон", "шууд олсон", "секунд"].flatMap((x) => VOICES.map((v) => `${NAME[v]} ${x}`)), "сонголт", "дууссан", "бэлтгэл"].join(","),
  ...children.map((c) => [c.n, c.age, SEX[c.sex], NAME[c.first], c.set + 1, c.scarf ? "улбар шар" : "ногоон", NAME[c.left], ...(["extra", "replays", "right", "seconds"] as const).flatMap((f) => VOICES.map((v) => c.rounds[v]?.[f] ?? "")), c.picks.map((v) => NAME[v]).join(""), yes(complete(c)), yes(rehearsal)].join(",")),
].join("\n");

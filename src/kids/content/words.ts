/**
 * Words children build and hear in Letter Learning. Every word has a drawing (art/pictures.ts), is
 * in the 2018 dictionary, and is offered only when all its letters have been taught.
 */
import { ALPHABET, ORDER } from "./alphabet.ts";

/** Words to build, shortest first. */
export const BUILD_WORDS: readonly string[] = [
  "лаа", "ном", "од", "ус", "нар", "сар", "мод", "ес", "гэр", "уул", "үүл", "сүү", "цас", "чих", "шүд",
  "дээл", "талх", "загас", "хонь", "морь", "алим", "заан", "муур", "ваар", "ямаа", "жүрж", "үзэг", "оймс",
  "тэмээ", "гутал", "дугуй", "хайч", "өндөг", "шувуу", "цэцэг", "нохой", "вагон", "чихэр", "кактус",
];

/** All words that have a drawing. */
export const PICTURE_WORDS: readonly string[] = [...new Set([...ALPHABET.flatMap((l) => l.words), ...BUILD_WORDS])];

const step = (w: string) => Math.max(...[...w].map((c) => ORDER.indexOf(c)));

/** Words that can be read with the first `known` letters of the teaching order, easiest first. */
export const wordsFor = (known: ReadonlySet<string>): string[] => BUILD_WORDS.filter((w) => [...w].every((c) => known.has(c)));

/** Index in ORDER of the letter that makes the word readable. */
export const readableFrom = (w: string): number => step(w);

const VOWELS = "аоуэиөү";
/** Open syllables (consonant + vowel) from known letters: the step between letters and words. */
export function syllablesFor(known: ReadonlySet<string>, focus?: string): string[] {
  const cons = ALPHABET.filter((l) => l.kind === "consonant" && !"кпфщ".includes(l.id) && known.has(l.id)).map((l) => l.id);
  const vowels = [...VOWELS].filter((v) => known.has(v));
  const all = cons.flatMap((c) => vowels.map((v) => c + v));
  return focus ? all.filter((s) => s.includes(focus)) : all;
}

/** Letters doubled in a word make one long vowel: «лаа» is л + аа. */
export const isLongVowelAt = (w: string, i: number): boolean => VOWELS.includes(w[i]!) && (w[i] === w[i + 1] || w[i] === w[i - 1]);

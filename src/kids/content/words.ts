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
/**
 * The step between letters and words, used on the days when the letters met so far (after н, х and б)
 * do not yet spell a new picture word. A short list on purpose: each needs a really good recording.
 */
export const SYLLABLES: readonly string[] = "на но ха хо ху хэ ба бо бу бэ".split(" ");
export const syllablesFor = (known: ReadonlySet<string>, focus?: string): string[] =>
  SYLLABLES.filter((s) => [...s].every((c) => known.has(c)) && (!focus || s.includes(focus)));

/** Letters doubled in a word make one long vowel: «лаа» is л + аа. */
export const isLongVowelAt = (w: string, i: number): boolean => VOWELS.includes(w[i]!) && (w[i] === w[i + 1] || w[i] === w[i - 1]);

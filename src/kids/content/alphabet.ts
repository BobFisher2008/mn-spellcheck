/**
 * The 35 letters of the Mongolian Cyrillic alphabet: names, the kind of sound, and the order in
 * which the app teaches them. Letter names follow the table in docs/kids/CURRICULUM.md; a name is
 * what the letter is called («эм»), its sound is what it says in a word ([m]). The app never mixes
 * the two: `name` and `sound` are separate recordings (content/speech.ts).
 */
import { VOICE } from "./voice.ts";

export type Kind = "vowel" | "glide" | "consonant" | "sign";

export interface Letter {
  /** Lowercase letter: the id used everywhere (progress, recordings, strokes). */
  id: string;
  upper: string;
  name: string;
  kind: Kind;
  /** Picture words, the first one is the letter's key word. */
  words: string[];
  /** The letter does not begin words (й, ъ, ы, ь): its key word has it inside. */
  inside?: true;
}

const L = (id: string, name: string, kind: Kind, words: string, inside?: true): Letter =>
  ({ id, upper: id.toUpperCase(), name, kind, words: words.split(" "), ...(inside && { inside }) });

/** Alphabetical order, as in the dictionary and on the classroom wall. */
export const ALPHABET: readonly Letter[] = [
  L("а", "а", "vowel", "алим аяга"),
  L("б", "бэ", "consonant", "бөмбөг баавгай"),
  L("в", "вэ", "consonant", "вагон ваар"),
  L("г", "гэ", "consonant", "гэр гутал"),
  L("д", "дэ", "consonant", "дээл дугуй"),
  L("е", "е", "glide", "ес еэвэн"),
  L("ё", "ё", "glide", "ёотон"),
  L("ж", "жэ", "consonant", "жүрж"),
  L("з", "зэ", "consonant", "загас заан"),
  L("и", "и", "vowel", "индүү"),
  L("й", "хагас и", "vowel", "нохой", true),
  L("к", "ка", "consonant", "кактус"),
  L("л", "эл", "consonant", "лаа лууван"),
  L("м", "эм", "consonant", "мод муур"),
  L("н", "эн", "consonant", "нар ном"),
  L("о", "о", "vowel", "од оймс"),
  L("ө", "ө", "vowel", "өндөг"),
  L("п", "пэ", "consonant", "пингвин"),
  L("р", "эр", "consonant", "робот"),
  L("с", "эс", "consonant", "сар сүү"),
  L("т", "тэ", "consonant", "тэмээ талх"),
  L("у", "у", "vowel", "ус уул"),
  L("ү", "ү", "vowel", "үүл үзэг"),
  L("ф", "эф", "consonant", "фламинго"),
  L("х", "хэ", "consonant", "хонь хайч"),
  L("ц", "цэ", "consonant", "цас цэцэг"),
  L("ч", "чэ", "consonant", "чихэр чих"),
  L("ш", "эш", "consonant", "шувуу шүд"),
  L("щ", "ща", "consonant", "щит"),
  L("ъ", "хатуугийн тэмдэг", "sign", "явъя", true),
  L("ы", "эр үгийн ы", "vowel", "аавын", true),
  L("ь", "зөөлний тэмдэг", "sign", "морь", true),
  L("э", "э", "vowel", "эрвээхэй"),
  L("ю", "ю", "glide", "юүдэн"),
  L("я", "я", "glide", "ямаа"),
];

/**
 * Teaching order: 7 valleys of 5 letters. The rules behind it (checked by test/kids/content.test.ts):
 *  - vowels and long, easy-to-hold consonants first, so real words can be built from valley 1 on;
 *  - letters that look or sound alike are kept in different valleys (о/ө, у/ү, ш/щ, е/ё, и/й, ь/ъ/ы);
 *  - letters met almost only in loan words (п, к, ф, щ) come last.
 * This is a phonics order, not the order of the state textbook: see docs/kids/CURRICULUM.md.
 */
export const VALLEYS: readonly (readonly string[])[] = [
  ["а", "о", "н", "м", "л"],
  ["у", "с", "р", "д", "э"],
  ["г", "ү", "х", "т", "б"],
  ["и", "з", "ц", "ш", "ч"],
  ["ө", "й", "ж", "в", "я"],
  ["е", "ь", "ю", "п", "к"],
  ["ё", "ы", "ф", "ъ", "щ"],
];
export const ORDER: readonly string[] = VALLEYS.flat();

const BY_ID = new Map(ALPHABET.map((l) => [l.id, l]));
export const letter = (id: string): Letter => {
  const l = BY_ID.get(id.toLowerCase());
  if (!l) throw new Error(`unknown letter ${id}`);
  return l;
};
export const valleyOf = (id: string): number => VALLEYS.findIndex((v) => v.includes(id));

/** Capital form shown to children. The signs ъ and ь and the vowel ы never begin a word. */
export const hasCapital = (id: string): boolean => letter(id).kind !== "sign" && id !== "ы";

/** Letters easily mixed up by eye: used as harder wrong answers once the easy ones are known. */
export const LOOKALIKES: readonly string[] = ["ое", "оө", "уү", "ую", "шщ", "шц", "цщ", "ий", "ин", "нп", "пл", "лд", "зэ", "ьъ", "ъы", "ьы", "ьв", "её", "вб", "рф", "гт", "хж", "жк", "чу", "ая", "ог", "мл", "сэ", "юо", "бө"];
export const lookalikes = (id: string): string[] => LOOKALIKES.filter((p) => p.includes(id)).map((p) => (p[0] === id ? p[1]! : p[0]!));

/**
 * Letters that sound the same or nearly so. In listening questions they are never offered against
 * each other: a child who hears [ʃ] cannot be wrong for picking щ, and «к» is often said [x].
 */
const SOUND_GROUPS: readonly string[] = ["шщ", "ийыьъ", "еёюя", "кхг", "пфб", "өүу", "ог", "жзцч", "дт", "мн", "лр"];
export const soundsAlike = (a: string, b: string): boolean => a !== b && SOUND_GROUPS.some((g) => g.includes(a) && g.includes(b));

/** Signs have a job but no sound of their own, so they are left out of listening questions. */
export const hasSound = (id: string): boolean => letter(id).kind !== "sign";
/** Whether the child can be asked to know it by ear. */
export const canHear = (id: string): boolean => VOICE && hasSound(id);

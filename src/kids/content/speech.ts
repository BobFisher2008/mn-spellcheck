/**
 * Everything the app says aloud. One id = one recording in src/kids/audio (made by
 * tools/kids/record.py). To replace a computer voice with a person's, save the recording as
 * src/kids/audio/recorded/<file>.mp3: the build uses it instead (docs/kids/VOICE.md).
 */
import { ALPHABET, hasSound } from "./alphabet.ts";
import { PICTURE_WORDS, SYLLABLES } from "./words.ts";
import { WORDS as SPELLING_WORDS } from "../spelling/words.ts";

export const LINES = {
  hello: "Сайн уу! Би Ботго. Хамт тоглоё!",
  start: "Том товчийг дараарай.",
  meet: "Шинэ үсэгтэй танилцъя!",
  tap: "Үсгээ дараарай.",
  pictures: "Зураг дээр дараад сонсоорой.",
  watch: "Сайн хараарай. Ингэж бичнэ.",
  trace: "Одоо чи бичээрэй.",
  alone: "Одоо өөрөө бичээрэй.",
  find: "Энэ үсгийг олоорой.",
  match: "Жижиг үсгийг нь олоорой.",
  sound: "Энэ авиаг сонсоод үсгийг нь олоорой.",
  first: "Аль зураг энэ авиагаар эхэлдэг вэ?",
  inside: "Энэ үсэг үгийн дотор байдаг.",
  syllable: "Хоёр үсгийг нийлүүлээрэй.",
  word: "Үгээ угсраарай.",
  spell: "Сонсоод үгээ өөрөө угсраарай.",
  review: "Өмнөх үсгүүдээ санацгаая!",
  feed: "Би өлсөж байна. Энэ үсэгтэй алимыг надад өгөөрэй.",
  pairs: "Том, жижиг хоёр үсгийг хослуулаарай.",
  hunt: "Энэ үсэг нуугдсан байна. Бүгдийг нь олоорой.",
  strips: "Зургийг зөв дарааллаар нь эвлүүлээрэй.",
  good1: "Гайхалтай!",
  good2: "Сайн байна!",
  good3: "Яг зөв!",
  good4: "Ёстой мундаг!",
  again: "Дахиад оролдоорой!",
  look: "Би тусалъя. Энд байна.",
  sticker: "Шинэ наалт авлаа!",
  award: "Баяр хүргэе!",
  game: "Шинэ тоглоом нээгдлээ!",
  bye: "Өнөөдөр сайн сурлаа. Маргааш дахиад тоглоё!",
  rest: "Нүдээ амраагаарай. Гадаа тоглоорой.",
  closed: "Энэ удахгүй нээгдэнэ.",
  letters: "Үсгүүд.",
  games: "Тоглоомууд.",
  stickers: "Миний наалтууд.",
  spelling: "Зөв бичье!",
  "ask-letter": "Ямар үсгээр эхэлдэг вэ?",
  "ask-what": "Энэ юу вэ?",
  "ask-missing": "Аль үсэг дутуу байна?",
  "ask-right": "Аль нь зөв бэ?",
} as const;
export type LineId = keyof typeof LINES;

const LATIN: Record<string, string> = Object.fromEntries([..."абвгдеёжзийклмноөпрстуүфхцчшщъыьэюя"].map((ch, i) =>
  [ch, "a b v g d ye yo j z i ii k l m n o oe p r s t u ue f kh ts ch sh shch hh y mm e yu ya".split(" ")[i]!]));
/** File-name spelling of a word: plain ASCII, different for every Mongolian word. */
export const ascii = (w: string): string => [...w].map((ch) => LATIN[ch] ?? "_").join("-");

/** What the recorder is asked to say for a letter's sound: the sound itself, held if it can be. */
export const SOUND_TEXT: Record<string, string> = Object.fromEntries(ALPHABET.filter((l) => hasSound(l.id)).map((l) =>
  [l.id, l.kind !== "consonant" ? l.id : "лмнрсшщвзжфх".includes(l.id) ? l.id.repeat(3) : l.id]));

/** Vowel letters are named by their sound, said long. */
const LONG: Record<string, string> = { "а": "аа", "о": "оо", "у": "уу", "э": "ээ", "и": "ий", "ө": "өө", "ү": "үү", "я": "яа", "е": "ее", "ё": "ёо", "ю": "юу" };

export interface Clip { id: string; file: string; text: string; /** How to say it, where the text alone is unclear. */ say?: string; kind: "line" | "name" | "sound" | "syllable" | "word" }

export function allClips(): Clip[] {
  const words = [...new Set([...PICTURE_WORDS, ...SPELLING_WORDS.map((w) => w.word)])];
  return [
    ...Object.entries(LINES).map(([id, text]): Clip => ({ id, file: `line-${id}`, text, kind: "line" })),
    ...ALPHABET.map((l): Clip => ({ id: `name:${l.id}`, file: `name-${ascii(l.id)}`, text: l.name, ...(LONG[l.name] && { say: LONG[l.name]! }), kind: "name" })),
    ...Object.entries(SOUND_TEXT).map(([id, text]): Clip => ({ id: `sound:${id}`, file: `sound-${ascii(id)}`, text, kind: "sound" })),
    ...SYLLABLES.map((s): Clip => ({ id: `syl:${s}`, file: `syl-${ascii(s)}`, text: s, kind: "syllable" })),
    ...words.map((w): Clip => ({ id: `word:${w}`, file: `word-${ascii(w)}`, text: w, kind: "word" })),
  ];
}
export const fileOf = (id: string): string => {
  const [kind, what] = id.split(":");
  if (!what) return `line-${id}`;
  return `${kind}-${ascii(what)}`;
};

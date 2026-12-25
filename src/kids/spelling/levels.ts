/**
 * The 10 levels of the kids' spelling game, easiest first, and the texts children see. Kept apart
 * from games.ts (which needs a page) so test/kids/spelling/bank.test.ts can check them: every level's game
 * must exist in the bank and every word here must pass the checker. Words are for ages 3-8: short,
 * everyday ones only; letters and endings in «» are examples.
 */
import type { GameId } from "../../../tools/kids/build-bank.ts";

export interface Level { game: GameId; icon: string; name: string; ask: string; hint: string; sticker: string; options?: number }

/** Easiest first. `options`: how many answer buttons in play (the answer and the first wrong ones from the
 * bank); the placement test shows all of them (up to 3), so that a lucky guess is less likely. */
export const LEVELS: Level[] = [
  { game: "letter", options: 2, icon: "🔤", name: "Эхний үсэг", ask: "Ямар үсгээр эхэлдэг вэ?", hint: "Зургийг хараад эхний үсгийг нь ол.", sticker: "🐣" },
  { game: "match", options: 2, icon: "🖼️", name: "Зураг, үг", ask: "Энэ юу вэ?", hint: "Зурагт тохирох үгийг ол.", sticker: "🐥" },
  { game: "build", icon: "🧩", name: "Үг угсар", ask: "Үгээ угсар!", hint: "Үсгүүдийг дарааллаар нь дарж, үгээ угсар. Үг том үсгээр эхэлнэ.", sticker: "🐰" },
  { game: "missing", icon: "🔍", name: "Үсэг нөх", ask: "Аль үсэг дутуу байна?", hint: "Дутуу үсгийг олоод нөхөөрэй.", sticker: "🦊" },
  { game: "build2", icon: "🧱", name: "Урт үг угсар", ask: "Үгээ угсар!", hint: "Урт үгийг үсэг үсгээр нь угсар. Эхний үсэг нь том.", sticker: "🐼" },
  { game: "long", options: 2, icon: "🎵", name: "Урт эгшиг", ask: "Аль нь зөв бэ?", hint: "«аа», «оо», «ээ», «үү» гэх мэт урт эгшгийг сайн хар.", sticker: "🦁" },
  { game: "spelling", icon: "✏️", name: "Зөв бичлэг", ask: "Аль нь зөв бэ?", hint: "Үгийг сайн хараад зөв бичсэнийг нь ол.", sticker: "🐯" },
  { game: "particle", icon: "❓", name: "уу, үү", ask: "", hint: "«а, о, у»-тай үгэнд «уу», «э, ө, ү, и»-тэй үгэнд «үү». Үг «аа», «ээ», «ой», «ий» гэх мэтээр төгсвөл «юу», «юү».", sticker: "🐘" },
  { game: "beve", icon: "💬", name: "бэ, вэ", ask: "", hint: "Үг «в, м, н» үсгээр төгссөн бол «бэ», бусад үед «вэ».", sticker: "🦒" },
  { game: "capital", icon: "🔠", name: "Том үсэг", ask: "Аль нь зөв бэ?", hint: "Үг, өгүүлбэрийг том үсгээр эхлүүлнэ.", sticker: "🦄" },
];
export const PRAISE = ["Гайхалтай!", "Сайн байна!", "Ёстой мундаг!", "Зөв!", "Яг зөв!"];
export const TRY_AGAIN = "Дахиад оролдоорой!";

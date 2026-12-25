/**
 * Words the kids' spelling games use, each with an emoji picture (games are for ages 3-8, so
 * every question shows a picture). Only the words and pictures are chosen by hand: every answer
 * comes from the checker (tools/kids/build-bank.ts), and test/kids/spelling/bank.test.ts fails if the
 * dictionary rejects a word here. Words the rules leave undecided (бэ/вэ after л or ь, mixed
 * vowel harmony) are dropped from that game automatically.
 *
 * Pictures are standard emoji that Android, iOS and Windows all draw; one word per picture.
 */
export interface GameWord { word: string; emoji: string }

const LIST = `
нохой 🐶|муур 🐱|морь 🐴|үхэр 🐄|хонь 🐑|ямаа 🐐|тэмээ 🐫|гахай 🐷|тахиа 🐔|туулай 🐰|баавгай 🐻|
арслан 🦁|бар 🐯|заан 🐘|мэлхий 🐸|загас 🐟|шувуу 🐦|могой 🐍|хулгана 🐭|чоно 🐺|үнэг 🦊|сармагчин 🐒|
эрвээхэй 🦋|зөгий 🐝|хавч 🦀|хясаа 🐚|алим 🍎|гадил 🍌|жүрж 🍊|тарвас 🍉|гүзээлзгэнэ 🍓|лууван 🥕|
талх 🍞|сүү 🥛|бялуу 🍰|чихэр 🍬|шоколад 🍫|өндөг 🥚|бяслаг 🧀|цай 🍵|нар ☀️|сар 🌙|од ⭐|бороо 🌧️|
цас ❄️|үүл ☁️|солонго 🌈|цэцэг 🌸|сарнай 🌹|навч 🍃|мод 🌳|уул ⛰️|далай 🌊|гал 🔥|ус 💧|байшин 🏠|
машин 🚗|онгоц ✈️|дугуй 🚲|бөмбөг ⚽|бөмбөлөг 🎈|бэлэг 🎁|ном 📖|харандаа ✏️|цүнх 🎒|малгай 🧢|
гутал 👟|оймс 🧦|цаг ⏰|утас 📱|түлхүүр 🔑|хайч ✂️|аяга ☕|халбага 🥄|ор 🛏️|нүд 👁️|чих 👂|хамар 👃|
шүд 🦷|зүрх ❤️|гар ✋|хөл 🦶|хүүхэд 🧒|ээж 👩|аав 👨|эмээ 👵|өвөө 👴|хүү 👦|охин 👧
`;

export const WORDS: readonly GameWord[] = LIST.split("|").map((s) => s.trim()).filter(Boolean).map((s) => {
  const [word, emoji] = s.split(" ");
  return { word: word!, emoji: emoji! };
});

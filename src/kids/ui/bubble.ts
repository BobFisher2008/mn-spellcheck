/** What the mascot says, in writing: shown when the app has no voice, or the sound is off. */
import { picture } from "../art/pictures.ts";
import { hasCapital } from "../content/alphabet.ts";
import { LINES, type LineId } from "../content/speech.ts";
import { cap } from "./dom.ts";
import { glyph } from "./glyph.ts";

/** Lines worded for the ear, reworded for the eye. Empty: not needed in writing. */
const WRITTEN: Partial<Record<LineId, string>> = {
  meet: "",
  sound: "",
  pictures: "Зураг дээр дараарай.",
  first: "Аль зураг энэ үсгээр эхэлдэг вэ?",
  spell: "Үгээ өөрөө угсраарай.",
  feed: "Энэ үсэгтэй алимыг өгөөрэй.",
  hunt: "Энэ үсгийг олоорой.",
  strips: "Зургийг эвлүүлээрэй.",
};
const text = (ids: readonly string[]) => ids.map((id) => WRITTEN[id as LineId] ?? LINES[id as LineId] ?? "").filter(Boolean).join(" ");

/** An instruction. The letter to look for is drawn only where nothing else on the screen shows it. */
export function asked(ids: readonly string[]): { text: string; art: string } {
  const of = (kind: string) => ids.find((x) => x.startsWith(`${kind}:`))?.split(":")[1];
  const id = of("name"), word = of("word");
  if (id && (ids[0] === "feed" || ids[0] === "hunt")) return { text: text(ids), art: (hasCapital(id) ? glyph(id, "upper") : "") + glyph(id, "lower") };
  return { text: text(ids), art: word && ids[0] === "strips" ? picture(word) : "" };
}

/** After a right answer the word may be read: it is no longer the question. */
export const praised = (ids: readonly string[]): string => {
  const said = ids.filter((x) => /^(word|syl):/.test(x)).pop();
  const what = said ? (said.startsWith("word:") ? cap(said.slice(5)) : said.slice(4)) : "";
  return [text(ids), what && `<b>${what}</b>`].filter(Boolean).join(" ");
};

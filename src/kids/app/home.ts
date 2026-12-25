/** The screens between activities: home, the letters, one letter, the games, the stickers. */
import { mascot } from "../art/mascot.ts";
import { picture } from "../art/pictures.ts";
import { DOORS, ger, ICONS, steppe } from "../art/scene.ts";
import { ALPHABET, canHear, hasCapital, letter, VALLEYS } from "../content/alphabet.ts";
import { VOICE } from "../content/voice.ts";
import { wordsFor } from "../content/words.ts";
import { GAMES, openGames, type GameId } from "../core/lesson.ts";
import { metLetters, nextNew, status, strength, valleyOpen } from "../core/mastery.ts";
import { AWARDS } from "../core/store.ts";
import { button, h, replay } from "../ui/dom.ts";
import { glyph } from "../ui/glyph.ts";
import { say, setTalker, sfx } from "../ui/sound.ts";
import { MEDALS, medal } from "./lesson.ts";
import { get } from "./state.ts";

interface Doors { play(): void; letters(): void; games(): void; stickers(): void; spelling(): void; adults(): void; mute(): void }

export function homeScreen(go: Doors): HTMLElement {
  const k = get();
  const page = h("section", "home-screen", steppe());
  const top = h("header", "bar");
  top.append(
    button("round", ICONS.adults, "Эцэг эх, багш", go.adults),
    h("div", "purse", `${ICONS.star}<b>${k.stars}</b>`),
    button("round", k.settings.muted ? ICONS.mute : ICONS.ear, k.settings.muted ? "Дуу асаах" : "Дуу хаах", go.mute),
  );
  const pal = button("pal hello", mascot(), "Ботго", () => { replay(pal, "cheer"); void say("hello", "start"); });
  setTalker((on) => pal.classList.toggle("talking", on));
  const play = button("start", ICONS.play, "Тоглох", () => { sfx.tap(); go.play(); });
  const hero = h("div", "hero");
  hero.append(pal, play);
  const camp = h("nav", "camp");
  const door = (roof: string, icon: string, label: string, f: () => void) => camp.append(button("door", `${ger(roof, icon)}<span>${label}</span>`, label, () => { sfx.tap(); f(); }));
  door("#58b7ec", DOORS.letters, "Үсэг", go.letters);
  door("#d93a6a", DOORS.games, "Тоглоом", go.games);
  door("#ffc629", DOORS.stickers, "Наалт", go.stickers);
  door("#2f9c95", DOORS.spelling, "Зөв бичье", go.spelling);
  page.append(top, hero, camp);
  return page;
}

const screen = (cls: string, title: string, voice: string, back: () => void) => {
  const page = h("section", `screen ${cls}`);
  const top = h("header", "bar");
  top.append(button("round", ICONS.home, "Нүүр", () => { sfx.tap(); back(); }), h("h1", "", title), VOICE ? button("round", ICONS.ear, "Дахин сонсох", () => void say(voice)) : h("i", "gap"));
  page.append(top);
  return page;
};

/** All 35 letters in the order they are learnt, five to a valley. A letter fills with colour as it is learnt. */
export function lettersScreen(back: () => void, open: (id: string) => void): HTMLElement {
  const { letters, settings } = get();
  const page = screen("letters", "Үсэг", "letters", back);
  const next = nextNew(letters);
  const trail = h("div", "trail");
  VALLEYS.forEach((v, i) => {
    const can = valleyOpen(letters, i, settings.openAll);
    const row = h("div", `valley v${i}${can ? "" : " far"}`);
    row.append(...v.map((id) => {
      const s = status(letters, id);
      const b = button(`stone ${s}${id === next && can ? " now" : ""}`, `<i style="height:${Math.round(strength(letters, id) * 100)}%"></i>${glyph(id, hasCapital(id) ? "upper" : "lower")}`, letter(id).upper, () => {
        if (can) { sfx.tap(); open(id); return; }
        // Not open yet: still worth hearing its name
        replay(b, "nudge");
        void say(`name:${id}`, "closed");
      });
      return b;
    }));
    trail.append(row);
  });
  page.append(trail);
  return page;
}

export type LetterActivity = "meet" | "trace" | "find" | "listen" | "word";
/** One letter and what can be done with it: the child chooses. */
export function letterScreen(id: string, back: () => void, start: (a: LetterActivity) => void): HTMLElement {
  const page = screen("letter", letter(id).name, `name:${id}`, back);
  const met = get().letters;
  const big = button("big-letter", (hasCapital(id) ? glyph(id, "upper") : "") + glyph(id, "lower"), letter(id).upper, () => { sfx.pop(); replay(big, "bounce"); void say(`name:${id}`, ...(canHear(id) ? [`sound:${id}`] : [])); });
  const row = h("div", "doors");
  const add = (a: LetterActivity, icon: string, label: string) => row.append(button(`act ${a}`, icon, label, () => { sfx.tap(); start(a); }));
  add("meet", ICONS.eye, "Үсэгтэй танилцах");
  add("trace", ICONS.pencil, "Үсэг бичих");
  add("find", ICONS.lens, "Үсэг олох");
  if (canHear(id)) add("listen", ICONS.listen, "Сонсох");
  if (wordsFor(new Set([...metLetters(met), id])).length) add("word", ICONS.blocks, "Үг угсрах");
  page.append(big, row);
  void say(`name:${id}`);
  return page;
}

export function gamesScreen(back: () => void, start: (g: GameId) => void): HTMLElement {
  const k = get();
  const page = screen("games", "Тоглоом", "games", back);
  const open = openGames(metLetters(k.letters).length, k.settings.openAll);
  const names: Record<GameId, string> = { feed: "Ботгод алим өгөх", pairs: "Хос олох", hunt: "Үсэг хайх", strips: "Зураг эвлүүлэх" };
  const row = h("div", "doors");
  row.append(...GAMES.map((g) => {
    const can = open.includes(g.id);
    const b = button(`act${can ? "" : " closed"}`, ICONS[g.id], names[g.id], () => {
      if (can) { sfx.tap(); start(g.id); } else { replay(b, "nudge"); void say("closed"); }
    });
    return b;
  }));
  page.append(row);
  return page;
}

/** The sticker book: every letter's picture waits as a shadow until it is earned. */
export function stickersScreen(back: () => void): HTMLElement {
  const k = get();
  const page = screen("stickers", "Наалт", "stickers", back);
  const medals = h("div", "medals");
  medals.append(...AWARDS.map((a) => {
    const got = k.awards.includes(a.id);
    const b = button(got ? "got" : "wait", medal(a.id), got ? MEDALS[a.id] : "Удахгүй нээгдэнэ", () => { replay(b, got ? "dance" : "nudge"); if (got) sfx.win(); else void say("closed"); });
    return b;
  }));
  const book = h("div", "book");
  book.append(...ALPHABET.map((l) => {
    const got = k.stickers.includes(l.id), w = l.words[0]!;
    const b = button(`sticker ${got ? "got" : "wait"}`, picture(w) + glyph(l.id, hasCapital(l.id) ? "upper" : "lower"), got ? w : "Удахгүй нээгдэнэ", () => {
      replay(b, got ? "dance" : "nudge");
      if (got) { sfx.pop(); void say(`name:${l.id}`, `word:${w}`); } else void say("closed");
    });
    return b;
  }));
  page.append(medals, book);
  return page;
}

/** Runs lessons and single activities on the stage, then celebrates what was earned. */
import { mascot } from "../art/mascot.ts";
import { PICTURES, picture } from "../art/pictures.ts";
import { ICONS } from "../art/scene.ts";
import { hasCapital, letter, VALLEYS } from "../content/alphabet.ts";
import { wordsFor } from "../content/words.ts";
import { planLesson, type Step } from "../core/lesson.ts";
import { metLetters, shuffle } from "../core/mastery.ts";
import { addTime, gameOpenedAt, newAwards, newStickers, type AwardId } from "../core/store.ts";
import { syllable, word } from "../letters/build.ts";
import { feed, hunt, pairs, strips } from "../letters/games.ts";
import { meet } from "../letters/meet.ts";
import { find, listen, review } from "../letters/quiz.ts";
import { trace } from "../letters/trace.ts";
import { button, calm, h } from "../ui/dom.ts";
import { glyph } from "../ui/glyph.ts";
import { sfx } from "../ui/sound.ts";
import { Stage } from "../ui/stage.ts";
import { get, today, update } from "./state.ts";

/** The picture on each milestone medal. */
export const MEDALS: Record<AwardId, string> = {
  "letter-1": "од", "word-1": "ном", "valley-1": "цэцэг", "days-5": "нар", "words-10": "үзэг", "letters-15": "мод", "mastered-5": "уул", "letters-35": "эрвээхэй",
};
export const medal = (id: AwardId) => `<svg viewBox="0 0 100 120" class="medal" aria-hidden="true"><path d="M28 78l-8 38 18-9 12 11 12-11 18 9-8-38z" fill="#d93a6a"/><circle cx="50" cy="48" r="46" fill="#ffc629"/><circle cx="50" cy="48" r="37" fill="#fff7e6"/><svg x="22" y="20" width="56" height="56" viewBox="0 0 100 100">${PICTURES[MEDALS[id]]}</svg></svg>`;

async function run(st: Stage, step: Step): Promise<void> {
  const met = metLetters(get().letters);
  // A game opened from the games ger brings its own letters: the least practised of those met
  const own = (ids: string[]) => (ids.length ? ids : shuffle(met.length >= 3 ? met : VALLEYS[0]!).filter(hasCapital));
  switch (step.kind) {
    case "review": return review(st, step.letters);
    case "meet": return meet(st, step.letter);
    case "trace": return trace(st, step.letter);
    case "find": return find(st, step.letter);
    case "listen": return listen(st, step.letter);
    case "syllable": return syllable(st, step.syllables);
    case "word": {
      const words = step.words.length ? step.words : shuffle(wordsFor(new Set(met.length ? met : VALLEYS[0]!)));
      return word(st, (words.length ? words : wordsFor(new Set(VALLEYS[0]!))).slice(0, 2));
    }
    case "feed": return feed(st, own(step.letters));
    case "pairs": return pairs(st, own(step.letters));
    case "hunt": return hunt(st, own(step.letters));
    case "strips": return strips(st);
  }
}

function confetti(on: HTMLElement) {
  if (calm()) return;
  const box = h("div", "petals");
  const colours = ["#ffc629", "#d93a6a", "#58b7ec", "#5db56a", "#f2672a"];
  for (let i = 0; i < 26; i++) {
    const p = h("i");
    p.style.cssText = `left:${Math.random() * 100}%;background:${colours[i % 5]};animation-delay:${Math.random() * 0.7}s;animation-duration:${2.2 + Math.random()}s`;
    box.append(p);
  }
  on.append(box);
  setTimeout(() => box.remove(), 4200);
}

/** A big "go on" button; resolves when pressed. */
const go = (st: Stage, box: HTMLElement) => st.wait(new Promise<void>((done) => {
  box.append(button("go", ICONS.play, "Дараагийнх", () => { sfx.tap(); done(); }));
}));

/** Shows each new sticker, medal and game once. */
async function celebrate(st: Stage, metBefore: number) {
  for (const id of newStickers(get())) {
    update((k) => ({ ...k, stickers: [...k.stickers, id] }));
    const box = st.clear("prize");
    const w = letter(id).words[0]!;
    box.append(h("div", "sticker big", picture(w) + (hasCapital(id) ? glyph(id, "upper") : glyph(id, "lower"))));
    confetti(st.el);
    sfx.win();
    st.mood("cheer");
    void st.ask("sticker", `word:${w}`);
    await go(st, box);
  }
  for (const id of newAwards(get())) {
    update((k) => ({ ...k, awards: [...k.awards, id] }));
    const box = st.clear("prize");
    box.append(h("div", "award", medal(id)));
    confetti(st.el);
    sfx.win();
    void st.ask("award");
    await go(st, box);
  }
  const met = metLetters(get().letters).length;
  for (let n = metBefore + 1; n <= met; n++) {
    const g = gameOpenedAt(n);
    if (!g) continue;
    const box = st.clear("prize");
    box.append(h("div", "award", ICONS[g]));
    sfx.win();
    void st.ask("game");
    await go(st, box);
  }
}

export function playSteps(root: HTMLElement, steps: Step[], _letter: string | null, leave: () => void, done: () => void): () => void {
  const st = new Stage(root, leave);
  void (async () => {
    const before = metLetters(get().letters).length;
    for (const step of steps) {
      await run(st, step);
      update((k) => ({ ...k, stars: k.stars + 1 }));
    }
    await celebrate(st, before);
    done();
  })();
  return () => st.close();
}

export function playLesson(root: HTMLElement, leave: () => void, home: () => void, again: () => void): () => void {
  const st = new Stage(root, leave);
  const plan = planLesson(get().letters, today(), get().lessons);
  void (async () => {
    const before = metLetters(get().letters).length;
    for (const [i, step] of plan.steps.entries()) {
      st.progress(i, plan.steps.length);
      await run(st, step);
      update((k) => ({ ...k, stars: k.stars + 1 }));
    }
    st.progress(plan.steps.length, plan.steps.length);
    update((k) => addTime({ ...k, lessons: k.lessons + 1 }, today(), 0, 1));
    await celebrate(st, before);
    // A lesson has an end. Ботго gets sleepy; after two lessons in a day it suggests going outside
    const doneToday = get().days.find((d) => d.day === today())?.lessons ?? 1;
    const box = st.clear("bye");
    box.append(h("div", "sleeper", mascot("sleepy")), h("div", "earned", ICONS.star.repeat(plan.steps.length)));
    const row = h("div", "row");
    row.append(button("go home", ICONS.home, "Нүүр", () => { sfx.tap(); home(); }));
    if (doneToday < 3) row.append(button("go small", ICONS.play, "Дахин тоглох", () => { sfx.tap(); again(); }));
    box.append(row);
    st.el.classList.add("evening");
    void st.ask("bye", ...(doneToday >= 2 ? ["rest"] : []));
  })();
  return () => st.close();
}

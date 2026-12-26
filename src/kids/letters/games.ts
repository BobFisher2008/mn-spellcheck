/** Four quiet games: no clock, no lives, no losing. Each one is letter practice in disguise. */
import { PICTURES } from "../art/pictures.ts";
import { get } from "../app/state.ts";
import { hasCapital, letter, VALLEYS } from "../content/alphabet.ts";
import type { Case } from "../content/strokes.ts";
import { wordsFor } from "../content/words.ts";
import { distractors, metLetters, shuffle } from "../core/mastery.ts";
import { button, cap, draggable, h, replay } from "../ui/dom.ts";
import { glyph } from "../ui/glyph.ts";
import { say, sfx } from "../ui/sound.ts";
import type { Stage } from "../ui/stage.ts";
import { ICONS } from "../art/scene.ts";

const someCase = (id: string): Case => (hasCapital(id) && Math.random() < 0.5 ? "upper" : "lower");
/** The game's own icon without its eyes, cropped to the leaves. */
const BUSH = ICONS.hunt.replace(/<circle.*?\/>/g, "").replace('viewBox="0 0 100 100"', 'viewBox="10 36 80 52" preserveAspectRatio="none"');
const name = (id: string, c: Case) => (c === "upper" ? letter(id).upper : id);

/** Feed Ботго: give it the apples with today's letter. */
export async function feed(st: Stage, ids: readonly string[]): Promise<void> {
  for (const id of ids.slice(0, 2)) {
    const box = st.clear("feed");
    const wrong = distractors(get().letters, id, "see", 4);
    const apples = shuffle([...Array(4).fill(id) as string[], ...[0, 1, 2, 3].map((i) => wrong[i % wrong.length]!)]);
    let left = 4, clean = true;
    void st.ask("feed", `name:${id}`);
    await new Promise<void>((done) => {
      const tree = h("div", "tree");
      tree.append(...apples.map((x) => {
        const c = someCase(x);
        const give = (): boolean => {
          if (x !== id) { clean = false; b.classList.add("rest"); st.no(b, `name:${x}`); return false; }
          b.disabled = true;
          // The apple flies to the mascot, wherever it stands on this screen
          const a = b.getBoundingClientRect(), p = st.el.querySelector(".pal")!.getBoundingClientRect();
          b.style.transition = "transform .55s ease-in, opacity .2s .45s";
          b.style.transform = `translate(${p.x + p.width * 0.3 - a.x - a.width / 2}px, ${p.y + p.height * 0.45 - a.y - a.height / 2}px) scale(.3)`;
          b.style.opacity = "0";
          setTimeout(() => { sfx.pop(); st.mood("cheer"); void say(`name:${id}`); if (--left === 0) done(); }, 560);
          return true;
        };
        const b = button("apple", ICONS.feed + glyph(x, c), name(x, c), () => {});
        draggable(b, { targets: () => [st.el.querySelector<HTMLElement>(".pal")!], drop: give, tap: give });
        return b;
      }));
      box.append(tree);
    });
    st.count("feed", id, "see", clean);
    await st.yes(`name:${id}`);
  }
}

/** Pairs: turn cards to match capitals with small letters. */
export async function pairs(st: Stage, ids: readonly string[]): Promise<void> {
  const set = ids.filter(hasCapital).slice(0, ids.length >= 10 ? 6 : ids.length >= 6 && innerWidth > innerHeight ? 4 : 3);
  const box = st.clear("pairs");
  void st.ask("pairs");
  await new Promise<void>((done) => {
    let open: { b: HTMLButtonElement; id: string } | null = null, busy = false, left = set.length;
    const grid = h("div", `cards n${set.length * 2}`);
    grid.append(...shuffle(set.flatMap((id) => [{ id, c: "upper" as Case }, { id, c: "lower" as Case }])).map(({ id, c }) => {
      const b = button("card", `<span class="face">${glyph(id, c)}</span><span class="back"></span>`, "Карт", () => {
        if (busy || b.classList.contains("up")) return;
        b.classList.add("up");
        b.setAttribute("aria-label", name(id, c));
        sfx.tap();
        void say(`name:${id}`);
        if (!open) { open = { b, id }; return; }
        const other = open;
        open = null;
        if (other.id === id) {
          setTimeout(() => { b.classList.add("won"); other.b.classList.add("won"); sfx.ok(); st.mood("cheer"); if (--left === 0) done(); }, 450);
        } else {
          busy = true;
          setTimeout(() => { for (const x of [b, other.b]) { x.classList.remove("up"); x.setAttribute("aria-label", "Карт"); } busy = false; }, 1300);
        }
      });
      return b;
    }));
    box.append(grid);
  });
  // Turning unlucky cards says nothing about what a child knows, so only finishing is noted
  st.count("pairs", null, null, true);
  await st.wait(500);
  await st.yes();
}

/** Hunt: letters hide in the grass; look behind every bush for the one we need. */
export async function hunt(st: Stage, ids: readonly string[]): Promise<void> {
  const id = ids[0]!;
  const box = st.clear("hunt");
  const wrong = distractors(get().letters, id, "see", 5);
  const hidden = shuffle([id, id, id, id, ...wrong]);
  void st.ask("hunt", `name:${id}`);
  await new Promise<void>((done) => {
    let left = 4;
    const basket = h("div", "basket");
    basket.append(...Array.from({ length: 4 }, () => h("i")));
    const field = h("div", "field");
    field.append(...hidden.map((x, i) => {
      const c = someCase(x);
      const b = button(`bush b${i % 3}`, `<span class="who">${glyph(x, c)}</span>${BUSH}`, "Бут", () => {
        if (b.classList.contains("found")) return;
        b.setAttribute("aria-label", name(x, c));
        sfx.tap();
        if (x === id) {
          b.classList.add("found", "up");
          const spot = basket.children[4 - left]!;
          left--;
          spot.innerHTML = glyph(x, c);
          spot.classList.add("full");
          sfx.ok();
          void say(`name:${x}`);
          if (left === 0) setTimeout(done, 700);
        } else {
          // Another letter says hello and hides again: looking is never a mistake
          replay(b, "peek");
          void say(`name:${x}`);
        }
      });
      return b;
    }));
    box.append(basket, field);
  });
  st.count("hunt", null, null, true);
  await st.yes(`name:${id}`);
}

/** Strips: a picture cut into pieces, one letter on each; in the right order they show the word. */
export async function strips(st: Stage): Promise<void> {
  const k = get();
  const known = new Set(metLetters(k.letters));
  let words = wordsFor(known);
  if (!words.length) words = wordsFor(new Set([...VALLEYS[0]!]));
  const w = shuffle(words.filter((x) => k.words.includes(x)).length ? words.filter((x) => k.words.includes(x)) : words)[0]!;
  const letters = [...cap(w)];
  const n = letters.length;
  const box = st.clear("strips");
  void st.ask("strips", `word:${w}`);
  const piece = (i: number) => `<svg viewBox="${(100 / n) * i} 0 ${100 / n} 100" preserveAspectRatio="none">${PICTURES[w]}</svg><b>${letters[i]}</b>`;
  const clean = await new Promise<boolean>((done) => {
    let at = 0, ok = true, misses = 0;
    const frame = h("div", "frame"), tray = h("div", "tray");
    frame.style.setProperty("--n", String(n));
    tray.style.setProperty("--n", String(n));
    const slots = letters.map(() => h("div", "slot"));
    frame.append(...slots);
    const mark = () => slots.forEach((s, i) => s.classList.toggle("next", i === at));
    let order = shuffle(letters.map((_, i) => i));
    if (order.every((x, i) => x === i)) order = order.reverse();
    tray.append(...order.map((i) => {
      // Two pieces with the same letter are different parts of the picture, so the picture decides
      const put = (): boolean => {
        if (i !== at) {
          ok = false;
          st.no(b);
          if (++misses >= 2) tray.querySelector(`[data-i="${at}"]`)?.classList.add("glow");
          return false;
        }
        misses = 0;
        tray.querySelectorAll(".glow").forEach((x) => x.classList.remove("glow"));
        slots[at]!.innerHTML = piece(i);
        slots[at]!.classList.add("full");
        b.disabled = true;
        b.classList.add("used");
        sfx.pop();
        at++;
        mark();
        if (at === n) { frame.classList.add("whole"); done(ok); }
        return true;
      };
      const b = button("strip", piece(i), letters[i]!, () => {});
      b.dataset.i = String(i);
      draggable(b, { targets: () => slots.slice(at, at + 1), drop: put, tap: put });
      return b;
    }));
    box.append(frame, tray);
    mark();
  });
  st.count("strips", null, null, clean);
  await st.wait(400);
  await st.yes(`word:${w}`);
}

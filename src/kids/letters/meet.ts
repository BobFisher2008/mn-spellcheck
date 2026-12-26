/** Meet the letter: see it big, hear its name and its sound, find it at work in familiar words. */
import { picture } from "../art/pictures.ts";
import { ICONS } from "../art/scene.ts";
import { get, today, update } from "../app/state.ts";
import { canHear, hasCapital, letter } from "../content/alphabet.ts";
import { meet as mark } from "../core/mastery.ts";
import { button, cap, h, replay } from "../ui/dom.ts";
import { glyph, wordWith } from "../ui/glyph.ts";
import { sfx } from "../ui/sound.ts";
import type { Stage } from "../ui/stage.ts";

export async function meet(st: Stage, id: string): Promise<void> {
  const l = letter(id);
  const box = st.clear("meet");
  const voice = [`name:${id}`, ...(canHear(id) ? [`sound:${id}`] : [])];
  update((k) => ({ ...k, letters: mark(k.letters, id, today()) }));

  await new Promise<void>((done) => {
    let heard = false;
    const seen = new Set<string>();
    const next = button("go", ICONS.play, "Дараагийнх", () => { sfx.tap(); done(); });
    next.hidden = true;
    const check = () => { if (heard && seen.size === l.words.length) { next.hidden = false; st.quiet(); } };

    const big = button("big-letter", (hasCapital(id) ? glyph(id, "upper") : "") + glyph(id, "lower"), `${l.upper} ${id}`, () => {
      sfx.pop();
      replay(big, "bounce");
      void st.say(...voice);
      heard = true;
      check();
    });
    const pics = h("div", "pics");
    pics.append(...l.words.map((w) => {
      const b = button("pic", `${picture(w)}<span>${wordWith(w, id)}</span>`, cap(w), () => {
        sfx.pop();
        replay(b, "dance");
        void st.say(...(canHear(id) && !l.inside ? [`sound:${id}`] : []), `word:${w}`);
        seen.add(w);
        b.classList.add("seen");
        check();
      });
      return b;
    }));
    box.append(big, pics, next);
    void st.ask("meet", ...voice, ...(l.inside ? ["inside"] : []), "tap", "pictures");
    // A child who only watches is not stuck
    setTimeout(() => { if (box.contains(next)) { next.hidden = false; st.quiet(); } }, 15000);
  });
}

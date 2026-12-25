/** Build your first words: letters join into syllables, syllables grow into words with pictures. */
import { picture } from "../art/pictures.ts";
import { get, update } from "../app/state.ts";
import { canHear } from "../content/alphabet.ts";
import { isLongVowelAt } from "../content/words.ts";
import { metLetters, shuffle } from "../core/mastery.ts";
import { button, cap, draggable, h, replay } from "../ui/dom.ts";
import { sfx } from "../ui/sound.ts";
import type { Stage } from "../ui/stage.ts";

/**
 * Tiles and places. `ghost` shows the letters faintly in their places; `extra` adds tiles that do not
 * belong. Any tile with the right letter fits; a wrong one glides back.
 */
function assemble(st: Stage, box: HTMLElement, word: string, o: { ghost: boolean; extra: string[]; capital: boolean }): Promise<boolean> {
  return new Promise((done) => {
    const letters = [...(o.capital ? cap(word) : word)];
    const row = h("div", "places"), tray = h("div", "tray");
    const places = letters.map((ch) => h("div", "place", o.ghost ? `<span>${ch}</span>` : ""));
    row.append(...places);
    let at = 0, clean = true, misses = 0;
    const mark = () => places.forEach((p, i) => p.classList.toggle("next", i === at));
    const put = (tile: HTMLButtonElement, ch: string): boolean => {
      if (at >= letters.length) return false;
      if (ch !== letters[at]) {
        clean = false;
        st.no(tile);
        if (++misses >= 2) [...tray.children].find((t) => (t as HTMLElement).dataset.ch === letters[at] && !(t as HTMLButtonElement).disabled)?.classList.add("glow");
        return false;
      }
      misses = 0;
      for (const t of Array.from(tray.children)) t.classList.remove("glow");
      const p = places[at]!;
      p.textContent = ch;
      p.classList.add("full");
      replay(p, "bounce");
      tile.disabled = true;
      tile.classList.add("used");
      sfx.pop();
      // The second half of a long vowel is not a new sound
      const low = ch.toLowerCase();
      if (canHear(low) && !(at > 0 && isLongVowelAt(word, at) && word[at - 1] === low)) void st.say(`sound:${low}`);
      at++;
      mark();
      if (at === letters.length) { row.classList.add("joined"); done(clean); }
      return true;
    };
    tray.append(...shuffle([...letters, ...o.extra]).map((ch) => {
      const b = button("tile", ch, ch, () => {});
      b.dataset.ch = ch;
      draggable(b, { targets: () => places.slice(at, at + 1), drop: () => put(b, ch), tap: () => put(b, ch) });
      return b;
    }));
    box.append(row, tray);
    mark();
  });
}

export async function syllable(st: Stage, list: readonly string[]): Promise<void> {
  for (const s of list) {
    const box = st.clear("build");
    void st.ask("syllable", `syl:${s}`);
    const clean = await assemble(st, box, s, { ghost: true, extra: [], capital: false });
    st.count("syllable", null, null, clean);
    await st.wait(500);
    await st.yes(`sound:${s[0]}`, `sound:${s[1]}`, `syl:${s}`);
  }
}

export async function word(st: Stage, list: readonly string[]): Promise<void> {
  for (const w of list) {
    const k = get();
    const again = k.words.includes(w); // built before: now without the faint letters
    const inWord = new Set(w);
    const extra = again ? shuffle(metLetters(k.letters).filter((x) => !inWord.has(x))).slice(0, w.length > 4 ? 1 : 2) : [];
    const box = st.clear("build");
    const pic = button("pic", picture(w), cap(w), () => { sfx.tap(); void st.say(`word:${w}`); });
    box.append(pic);
    void st.ask(again ? "spell" : "word", `word:${w}`);
    const clean = await assemble(st, box, w, { ghost: !again, extra, capital: true });
    st.count("word", null, null, clean);
    update((x) => (x.words.includes(w) ? x : { ...x, words: [...x.words, w] }));
    replay(pic, "dance");
    await st.wait(450);
    await st.yes(`word:${w}`);
  }
}

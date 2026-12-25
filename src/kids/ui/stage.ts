/**
 * The stage every activity plays on: home button, progress stones, "say it again" button, the
 * mascot, and one place for feedback, so right and wrong feel the same everywhere. Activities are
 * async functions; when the child leaves, the stage closes and whatever they were waiting for never
 * comes, which ends them.
 */
import { mascot } from "../art/mascot.ts";
import { ICONS } from "../art/scene.ts";
import { answered, startClock, stopClock } from "../app/state.ts";
import type { Activity } from "../core/store.ts";
import type { Skill } from "../core/mastery.ts";
import { VOICE } from "../content/voice.ts";
import { asked, praised } from "./bubble.ts";
import { button, h, replay } from "./dom.ts";
import { hush, isSilent, say, setTalker, sfx } from "./sound.ts";

const forever = new Promise<never>(() => {});
let praise = 0;

export class Stage {
  readonly el = h("section", "stage");
  readonly body = h("div", "play");
  private stones = h("div", "stones");
  private pal = button("pal", mascot(), "Ботго", () => { this.mood("cheer"); this.repeat(); });
  private words = h("p");
  private art = h("div", "art");
  private bubble = h("div", "says");
  private prompt: string[] = [];
  private open = true;
  private idle = 0;
  private back = 0;
  private done = false;

  constructor(root: HTMLElement, onLeave: () => void) {
    const top = h("header", "bar");
    top.append(button("round", ICONS.home, "Нүүр", onLeave), this.stones, VOICE ? button("round", ICONS.ear, "Дахин сонсох", () => { sfx.tap(); this.repeat(); }) : h("i", "gap"));
    this.el.addEventListener("pointerdown", () => clearTimeout(this.idle), true);
    this.bubble.append(this.art, this.words);
    this.bubble.setAttribute("aria-live", "polite");
    this.bubble.hidden = true;
    this.el.append(top, this.body, h("div", "hill"), this.pal, this.bubble);
    root.replaceChildren(this.el);
    setTalker((on) => this.pal.classList.toggle("talking", on));
    startClock();
  }

  close() { this.open = false; clearTimeout(this.idle); hush(); stopClock(); }

  progress(done: number, all: number) {
    this.stones.replaceChildren(...Array.from({ length: all }, (_, i) => h("i", i < done ? "done" : i === done ? "now" : "")));
  }

  /** Clears the board for the next question. */
  clear(cls = ""): HTMLElement {
    this.body.className = `play ${cls}`;
    this.body.replaceChildren();
    return this.body;
  }

  /** Sets the spoken instruction (the ear button repeats it) and says it. */
  async ask(...ids: string[]): Promise<void> {
    this.prompt = ids;
    this.done = false;
    clearTimeout(this.idle);
    this.show();
    await this.say(...ids);
    // A child who has drifted off is asked once more, once: a voice that keeps calling is a nag
    if (this.prompt === ids) this.idle = window.setTimeout(() => { if (this.open && this.prompt === ids) { this.mood("think"); this.repeat(); } }, 15000);
  }
  repeat() { this.show(); replay(this.bubble, "bounce"); void say(...this.prompt); }
  /** The instruction in the mascot's speech bubble, when it cannot be heard. */
  private show() {
    if (!isSilent()) return;
    const { text, art } = asked(this.prompt);
    this.write(text);
    this.art.innerHTML = art;
    this.bubble.hidden = !text;
  }
  private write(text: string) { this.words.innerHTML = text; this.bubble.classList.toggle("long", text.length > 48); if (text) this.bubble.hidden = false; }
  /** Nothing more to ask: the go-on button needs the room. */
  quiet() { this.bubble.hidden = true; }
  say(...ids: string[]): Promise<void> { return this.wait(say(...ids)); }

  /** Waits, unless the child has left. */
  async wait<T>(p: Promise<T> | number): Promise<T> {
    const v = await (typeof p === "number" ? new Promise<void>((r) => setTimeout(r, p)) : p);
    return this.open ? (v as T) : forever;
  }

  mood(m: "cheer" | "think") { replay(this.pal, m); setTimeout(() => this.pal.classList.remove(m), 1100); }

  /** Right: a jump, a bright sound, and the thing learnt said once more. */
  async yes(...ids: string[]) {
    this.done = true;
    sfx.ok();
    this.mood("cheer");
    // Praise now and then, the lesson content always: praise that never stops is soon not heard
    const p = praise++ % 2 === 0 ? [`good${(praise >> 1) % 4 + 1}`] : [];
    const written = isSilent() ? praised([...p, ...ids]) : "";
    if (written) { this.art.innerHTML = ""; this.write(written); }
    await this.wait(!isSilent() ? 350 : written ? 1500 : 800);
    await this.say(...p, ...ids);
    await this.wait(250);
  }

  /** Not yet: no buzzer, no red cross, no lost star. What was picked is named, then try again. */
  no(el: Element | null, ...ids: string[]) {
    sfx.no();
    this.mood("think");
    if (el) replay(el, "nudge");
    void say(...ids, "again", ...this.prompt.slice(-1));
    if (!isSilent()) return;
    const now = this.prompt;
    this.write(praised(["again"]));
    clearTimeout(this.back);
    this.back = window.setTimeout(() => { if (this.prompt === now && !this.done) this.show(); }, 1800);
  }

  count(activity: Activity, id: string | null, skill: Skill | null, right: boolean) { answered(activity, id, skill, right); }
}

export interface Choice { key: string; html: string; label: string; say?: string }
/** One question with big buttons: first try counts, retries are free, and help comes after two misses. */
export function choose(st: Stage, box: HTMLElement, choices: Choice[], answer: string, cls = ""): Promise<boolean> {
  return new Promise((done) => {
    const row = h("div", `choices n${choices.length} ${cls}`);
    let misses = 0, over = false;
    row.append(...choices.map((c) => {
      const b = button("choice", c.html, c.label, () => {
        if (over) return;
        if (c.key === answer) {
          over = true;
          b.classList.add("right");
          row.classList.add("over");
          done(misses === 0);
          return;
        }
        misses++;
        b.classList.add("rest");
        st.no(b, ...(c.say ? [c.say] : []));
        if (misses >= 2) row.querySelector(`[data-key="${answer}"]`)?.classList.add("glow");
      });
      b.dataset.key = c.key;
      return b;
    }));
    box.append(row);
  });
}

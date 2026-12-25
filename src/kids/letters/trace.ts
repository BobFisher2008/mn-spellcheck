/**
 * Trace the letter: Ботго shows the strokes, then the child writes them with a finger, a pen or the
 * mouse. The line follows the child's hand only along the letter, so every finished letter looks
 * good; lifting the finger is fine, the stroke waits. Three stages as the skill grows: the whole
 * letter to follow, then a faint letter, then only the lines of the exercise book and where to start.
 */
import { ICONS } from "../art/scene.ts";
import { get } from "../app/state.ts";
import { hasCapital } from "../content/alphabet.ts";
import { samples, strokesOf, VIEW, type Case } from "../content/strokes.ts";
import { KNOWN_BOX, MASTERED_BOX } from "../core/mastery.ts";
import { button, calm, h, replay } from "../ui/dom.ts";
import { sfx } from "../ui/sound.ts";
import type { Stage } from "../ui/stage.ts";

/** How far from the line the finger may be, in letter units (the letter is 100 high), by stage. */
const REACH = [20, 16, 17];
/** The more often the hand slips off, the wider the path grows, so no child is stuck on a letter. */
const reachAfter = (stage: number, slips: number) => REACH[stage]! * (1 + Math.min(0.7, slips / 500));

export async function trace(st: Stage, id: string, cases?: Case[]): Promise<void> {
  const box = get().letters[id]?.skills.trace?.box ?? 0;
  const stage = box >= MASTERED_BOX ? 2 : box >= KNOWN_BOX ? 1 : 0;
  const todo = cases ?? (hasCapital(id) ? (["upper", "lower"] as Case[]) : (["lower", "lower"] as Case[]));
  for (const [i, k] of todo.entries()) {
    const right = await write(st, id, k, stage, i === 0);
    st.count("trace", id, "trace", right);
    await st.yes(`name:${id}`);
  }
}

async function write(st: Stage, id: string, kase: Case, stage: number, teach: boolean): Promise<boolean> {
  const box = st.clear(`trace s${stage}`);
  const ds = strokesOf(id, kase);
  const paths = (cls: string) => ds.map((d) => `<path class="${cls}" d="${d}" pathLength="1"/>`).join("");
  const board = h("div", "board", `<svg viewBox="${VIEW}" class="pad"><path class="rule" d="M-8 10H108M-8 110H108"/><path class="rule mid" d="M-8 45H108"/>
    <g class="ghost">${paths("")}</g><g class="ink">${paths("")}</g><path class="way"/><circle class="hand" r="6"/><g class="start"><circle r="9"/><text dy="4.5" text-anchor="middle"></text></g></svg>`);
  const svg = board.querySelector("svg")!;
  const ink = [...svg.querySelectorAll<SVGPathElement>(".ink path")];
  const start = svg.querySelector<SVGGElement>(".start")!, hand = svg.querySelector<SVGCircleElement>(".hand")!, way = svg.querySelector<SVGPathElement>(".way")!;
  const pts = ds.map((d) => samples(d));
  const fill = (s: number, part: number) => { ink[s]!.style.strokeDashoffset = String(1 - part); ink[s]!.style.opacity = part > 0 ? "1" : "0"; };
  const wipe = () => ds.forEach((_, s) => fill(s, 0));
  wipe();
  box.append(board);

  /** The demonstration: a dot draws each stroke at the pace of a hand. */
  let showing = false;
  const show = async () => {
    if (showing) return;
    showing = true;
    svg.classList.add("showing");
    for (const [s, line] of pts.entries()) {
      const ms = calm() ? 250 : 350 + line.length * 22;
      await new Promise<void>((done) => {
        const t0 = performance.now();
        const step = (t: number) => {
          const f = Math.max(0, Math.min(1, (t - t0) / ms)), p = line[Math.round(f * (line.length - 1))]!;
          fill(s, Math.max(f, 0.01));
          hand.setAttribute("cx", String(p.x));
          hand.setAttribute("cy", String(p.y));
          if (f < 1 && svg.isConnected) requestAnimationFrame(step); else done();
        };
        requestAnimationFrame(step);
      });
      await st.wait(180);
    }
    await st.wait(350);
    wipe();
    svg.classList.remove("showing");
    showing = false;
  };
  if (stage === 0 && teach) { void st.ask("watch"); await st.wait(500); await show(); }
  else if (stage === 0) await show();

  return new Promise<boolean>((done) => {
    let s = 0, at = 0, on = false, near = 0, off = 0, slips = 0, last: { x: number; y: number } | null = null;
    const reach = () => reachAfter(stage, slips);
    const place = () => {
      const p = pts[s]![at]!;
      start.setAttribute("transform", `translate(${p.x} ${p.y})`);
      start.querySelector("text")!.textContent = String(s + 1);
      // A short arrow shows which way to go
      const q = pts[s]![Math.min(at + 7, pts[s]!.length - 1)]!;
      const a = Math.atan2(q.y - p.y, q.x - p.x), tip = { x: p.x + Math.cos(a) * 25, y: p.y + Math.sin(a) * 25 };
      const wing = (t: number) => `${tip.x + Math.cos(a + t) * 7} ${tip.y + Math.sin(a + t) * 7}`;
      way.setAttribute("d", pts[s]!.length > 4 && at < pts[s]!.length - 5 ? `M${p.x + Math.cos(a) * 13} ${p.y + Math.sin(a) * 13}L${tip.x} ${tip.y}M${wing(2.5)}L${tip.x} ${tip.y}L${wing(-2.5)}` : "");
    };
    const where = (e: PointerEvent) => {
      const m = svg.getScreenCTM()!.inverse();
      return { x: e.clientX * m.a + m.e, y: e.clientY * m.d + m.f };
    };
    const finishStroke = () => {
      fill(s, 1);
      sfx.pop();
      on = false;
      at = 0;
      if (++s < pts.length) { place(); return; }
      svg.classList.add("done");
      cleanup();
      done(near / Math.max(1, near + off) >= 0.75);
    };
    /** Moves the line on if the hand is close to the next part of the stroke. */
    const follow = (p: { x: number; y: number }) => {
      const line = pts[s]!;
      let best = -1, d = reach();
      for (let i = at; i <= Math.min(at + 7, line.length - 1); i++) {
        const x = Math.hypot(line[i]!.x - p.x, line[i]!.y - p.y);
        if (x < d) { d = x; best = i; }
      }
      if (best < 0) { off++; slips++; return; }
      near++;
      at = Math.max(at, best);
      fill(s, Math.max(0.01, at / (line.length - 1)));
      if (at >= line.length - 2) finishStroke();
    };
    const down = (e: PointerEvent) => {
      if (showing) return;
      e.preventDefault();
      const p = where(e), q = pts[s]![at]!;
      if (Math.hypot(p.x - q.x, p.y - q.y) > reach() * 1.5) { slips += 10; replay(start, "nudge"); return; }
      on = true;
      last = p;
      try { svg.setPointerCapture(e.pointerId); } catch { /* a finger already lifted */ }
      svg.classList.add("writing");
      follow(p);
    };
    const move = (e: PointerEvent) => {
      if (!on || !last) return;
      const p = where(e), n = Math.max(1, Math.ceil(Math.hypot(p.x - last.x, p.y - last.y) / 3)), from = last;
      for (let i = 1; i <= n && on; i++) follow({ x: from.x + ((p.x - from.x) * i) / n, y: from.y + ((p.y - from.y) * i) / n });
      last = p;
    };
    const up = () => { on = false; svg.classList.remove("writing"); if (s < pts.length) place(); };
    const cleanup = () => { again.remove(); svg.classList.remove("writing"); };
    svg.addEventListener("pointerdown", down);
    svg.addEventListener("pointermove", move);
    svg.addEventListener("pointerup", up);
    svg.addEventListener("pointercancel", up);
    const again = button("round show", ICONS.eye, "Хэрхэн бичихийг үзэх", () => { if (s === 0 && at === 0) { void st.say("watch"); void show(); } else { s = 0; at = 0; wipe(); place(); void show(); } });
    box.append(again);
    place();
    void st.ask(stage === 2 ? "alone" : "trace", `name:${id}`);
  });
}

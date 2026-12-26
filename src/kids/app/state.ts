/** The one copy of the child's progress in memory; every change is saved at once. */
import { dayOf, record, type Skill } from "../core/mastery.ts";
import { addTime, empty, load, save, type Activity, type Kids } from "../core/store.ts";

const storage = (() => { try { return window.localStorage; } catch { return null; } })();
let kids: Kids = load(storage);

export const get = (): Kids => kids;
export const update = (f: (k: Kids) => Kids): void => { kids = f(kids); save(kids, storage); };
export const reset = (): void => update((k) => ({ ...empty(), settings: k.settings }));
export const today = (): number => dayOf(new Date());

/** One first try at a question. */
export function answered(activity: Activity, id: string | null, skill: Skill | null, right: boolean): void {
  update((k) => {
    const a = k.activity[activity] ?? { n: 0, ok: 0 };
    return {
      ...k,
      letters: id && skill ? record(k.letters, id, skill, right, today()) : k.letters,
      activity: { ...k.activity, [activity]: { n: a.n + 1, ok: a.ok + (right ? 1 : 0) } },
    };
  });
}

// Time counts only while a child is in an activity and the page is in front
let since = 0, playing = false;
const bank = () => {
  if (!since) return;
  const s = Math.min(Math.round((Date.now() - since) / 1000), 1800);
  since = 0;
  if (s > 0) update((k) => addTime(k, today(), s));
};
export const startClock = () => { playing = true; since = document.hidden ? 0 : Date.now(); };
export const stopClock = () => { playing = false; bank(); };
document.addEventListener("visibilitychange", () => { if (document.hidden) bank(); else if (playing) since = Date.now(); });

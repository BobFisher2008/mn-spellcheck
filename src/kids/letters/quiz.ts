/** Find the letter, Listen and choose, and the review: short questions with big buttons. */
import { picture } from "../art/pictures.ts";
import { get, today } from "../app/state.ts";
import { ALPHABET, hasCapital, hasSound, letter, soundsAlike } from "../content/alphabet.ts";
import type { Case } from "../content/strokes.ts";
import { VOICE } from "../content/voice.ts";
import type { Activity } from "../core/store.ts";
import { choicesFor, distractors, shuffle, skillsOf, type Skill } from "../core/mastery.ts";
import { button, cap, h } from "../ui/dom.ts";
import { glyph } from "../ui/glyph.ts";
import { say, sfx } from "../ui/sound.ts";
import { choose, type Choice, type Stage } from "../ui/stage.ts";
import { ICONS } from "../art/scene.ts";
import { trace } from "./trace.ts";

const letterChoice = (id: string, kase: Case, voice: "name" | "sound"): Choice =>
  ({ key: id, html: glyph(id, kase), label: kase === "upper" ? letter(id).upper : id, say: `${voice}:${id}` });

/** One question about one skill of one letter. */
async function question(st: Stage, activity: Activity, id: string, skill: "see" | "hear" | "match", kase: Case): Promise<void> {
  const k = get().letters;
  const n = choicesFor(k, id, skill);
  const others = distractors(k, id, skill, 12).filter((x) => (skill !== "match" && kase === "lower") || hasCapital(x)).slice(0, n - 1);
  const box = st.clear("quiz");
  const shown: Case = skill === "match" ? "lower" : hasCapital(id) ? kase : "lower";
  if (skill === "hear") {
    // The sound itself is the question: a big horn to press as often as you like
    const b = button("speaker", ICONS.listen, "Сонсох", () => { sfx.tap(); void say(`sound:${id}`); });
    box.append(b);
    void st.ask("sound", `sound:${id}`);
  } else if (skill === "match") {
    box.append(h("div", "model", glyph(id, "upper")));
    void st.ask("match", `name:${id}`);
  } else {
    // First meetings show the letter to look for; later its name is enough, or in a silent build a
    // picture whose word begins with it: the child says the word and hears the sound themselves
    const fresh = (k[id]?.skills.see?.box ?? 0) < 1, picked = !fresh && !VOICE && !letter(id).inside;
    if (picked) box.append(h("div", "model", picture(shuffle(letter(id).words)[0]!)));
    else if (fresh || !VOICE) box.append(h("div", "model", glyph(id, shown)));
    else box.append(button("speaker", ICONS.ear, "Сонсох", () => void say(`name:${id}`)));
    void st.ask(picked ? "ask-letter" : "find", `name:${id}`);
  }
  const voice = skill === "hear" ? "sound" : "name";
  const first = await choose(st, box, shuffle([id, ...others]).map((x) => letterChoice(x, shown, voice)), id);
  st.count(activity, id, skill, first);
  await st.yes(`${voice}:${id}`);
}

/** Which picture begins with this sound? */
async function pictureQuestion(st: Stage, activity: Activity, id: string, skill: "hear" | "see"): Promise<void> {
  const l = letter(id);
  const met = get().letters;
  const word = shuffle(l.words)[0]!;
  const fair = shuffle(ALPHABET.filter((x) => !x.inside && x.id !== id && !soundsAlike(x.id, id) && hasSound(x.id)));
  // Pictures of letters already met come first: their names are known words by now
  const others = [...fair.filter((x) => met[x.id]), ...fair.filter((x) => !met[x.id])].slice(0, choicesFor(met, id, skill) > 2 ? 2 : 1).map((x) => shuffle(x.words)[0]!);
  const box = st.clear("quiz");
  box.append(h("div", "model", hasCapital(id) ? glyph(id, "upper") : glyph(id, "lower")));
  void st.ask("first", `sound:${id}`);
  const first = await choose(st, box, shuffle([word, ...others]).map((w) => ({ key: w, html: picture(w), label: cap(w), say: `word:${w}` })), word, "pictures");
  st.count(activity, id, skill, first);
  await st.yes(`sound:${id}`, `word:${word}`);
}

export async function find(st: Stage, id: string): Promise<void> {
  await question(st, "find", id, "see", "upper");
  if (hasCapital(id)) await question(st, "find", id, "match", "upper");
  if (VOICE || letter(id).inside) await question(st, "find", id, "see", "lower");
  else await pictureQuestion(st, "find", id, "see");
}

export async function listen(st: Stage, id: string): Promise<void> {
  await question(st, "listen", id, "hear", "lower");
  if (!letter(id).inside) await pictureQuestion(st, "listen", id, "hear");
  else await question(st, "listen", id, "hear", "lower");
}

/** Letters coming back: each is asked about its weakest skill. */
export async function review(st: Stage, ids: readonly string[]): Promise<void> {
  void st.ask("review");
  for (const id of ids) {
    const s = get().letters[id]?.skills ?? {};
    const rank = (x: Skill) => (s[x]?.box ?? 0) * 100 + Math.max(0, (s[x]?.due ?? today()) - today());
    const weak = skillsOf(id).sort((a, b) => rank(a) - rank(b))[0]!;
    if (weak === "trace") await trace(st, id, ["lower"]);
    else await question(st, "review", id, weak, Math.random() < 0.5 ? "upper" : "lower");
  }
}

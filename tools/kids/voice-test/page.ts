/** The narrator test as a child plays it, and the adult's screens around it. Built into one file by pack.ts. */
import { mascot } from "../../../src/kids/art/mascot.ts";
import { picture } from "../../../src/kids/art/pictures.ts";
import { fileOf } from "../../../src/kids/content/speech.ts";
import { button, cap, h, replay, sleep } from "../../../src/kids/ui/dom.ts";
import { glyph } from "../../../src/kids/ui/glyph.ts";
import { hush, say, setSource, setTalker, sfx } from "../../../src/kids/ui/sound.ts";
import { arrange, BANDS, bandOf, complete, csv, leftAt, NAME, needed, other, PRAISE, SETS, tally, TURNS, verdict, VOICES, type Child, type Round, type Sex, type Voice } from "./plan.ts";

declare global { interface Window { VOICE_TEST: { id: string; rehearsal: boolean; clips: Record<Voice, Record<string, string>> } } }
const TEST = window.VOICE_TEST, KEY = `zov-biche-voice-test-${TEST.id}`;

// ---------- answers, kept only on this device ----------
let children: Child[] = [], kept = true;
try { children = JSON.parse(localStorage.getItem(KEY) ?? "[]") as Child[]; localStorage.setItem(KEY, JSON.stringify(children)); } catch { kept = false; }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(children)); } catch { kept = false; } };

// ---------- the two camels ----------
const SCARVES = [["#2c8f4a", "#6cc786"], ["#e2552a", "#ff9a63"]] as const;
const camel = (scarf: number) => { const [dark, light] = SCARVES[scarf]!; return mascot().replace("#2f86d6", dark!).replace("#58b7ec", light!); };
let voice: Voice = "A", mouth: Element | null = null;
setSource((id) => TEST.clips[voice][fileOf(id)] ?? "");
setTalker((on) => mouth?.classList.toggle("talking", on));
const speak = (v: Voice, who: Element, ...ids: string[]) => { mouth?.classList.remove("talking"); voice = v; mouth = who; return say(...ids); };

const root = document.getElementById("app")!;
const ARROW = `<svg viewBox="0 0 60 60" aria-hidden="true"><path d="M12 30h32M32 16l14 14-14 14" fill="none" stroke="#fff" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const mix = <T>(a: readonly T[]): T[] => a.map((x) => [Math.random(), x] as const).sort((p, q) => p[0] - q[0]).map(([, x]) => x);

/** Thrown out of a child's turn when the adult stops it. */
class Stopped extends Error {}
let stop: () => void = () => {};
/** Waits for the child, or for the adult to stop. */
const until = <T>(f: (done: (v: T) => void) => void) => new Promise<T>((ok, no) => { stop = () => no(new Stopped()); f(ok); });

function screen(cls: string) {
  const s = h("div", `play ${cls}`), area = h("div", "area");
  s.append(button("quit", "✕", "Зогсоох", () => { hush(); stop(); }), area);
  root.replaceChildren(s);
  return { s, area };
}

async function round(v: Voice, scarf: number, set: (typeof SETS)[number]): Promise<Round> {
  const r: Round = { extra: 0, replays: 0, right: 0, seconds: 0 }, began = performance.now();
  const { s, area } = screen("round");
  let last: string[] = ["hello"];
  const pal = button("pal", camel(scarf), "Дахин сонсох", () => { r.replays++; void speak(v, pal, ...last); });
  s.insertBefore(pal, area);
  const tell = (...ids: string[]) => { last = ids; return speak(v, pal, ...ids); };
  const next = () => until<void>((done) => { const go = button("go", ARROW, "Цааш", () => { sfx.tap(); done(); }); s.append(go); }).finally(() => s.querySelector(".go")?.remove());
  const guard = <T>(p: Promise<T>) => Promise.race([p, until<never>(() => {})]);
  await guard(tell("hello"));

  // Four pictures to listen to, for as long as the child likes
  const heard = new Set<string>();
  const cards = h("div", "cards");
  let all: () => void = () => {};
  const everyOne = new Promise<void>((d) => { all = d; });
  for (const w of mix(set.words)) {
    const b = button("card", picture(w), cap(w), () => {
      if (heard.size === set.words.length) r.extra++;
      heard.add(w);
      replay(b, "hop");
      void speak(v, pal, `word:${w}`).then(() => { if (heard.size === set.words.length) all(); });
    });
    cards.append(b);
  }
  area.replaceChildren(cards);
  void tell("pictures");
  await guard(everyOne);
  await next();

  // Three letters to find by their shape: no reading needed
  for (const [i, l] of set.letters.entries()) {
    await guard(ask(v, pal, area, l, [l, ...mix([...set.letters.filter((x) => x !== l), "р", "с"]).slice(0, 2)], "find", tell).then((first) => { if (first) r.right++; }));
    await guard(tell(`sound:${l}`, PRAISE[i]!));
  }
  area.replaceChildren(h("div", "sticker", picture(set.words[0])));
  sfx.win();
  await guard(tell("sticker"));
  r.seconds = Math.round((performance.now() - began) / 1000);
  await next();
  return r;
}

/** Shows a letter and three to choose from. Resolves when found; true if at the first try. */
function ask(v: Voice, pal: Element, area: HTMLElement, l: string, options: string[], line: "find" | "feed", tell: (...ids: string[]) => Promise<void>): Promise<boolean> {
  return new Promise((done) => {
    let misses = 0, over = false;
    const box = h("div", "letters");
    for (const o of mix(options)) {
      const b = button(line === "feed" ? "apple" : "stone", glyph(o, "lower"), o, () => {
        if (over) return;
        if (o === l) { over = true; b.classList.add("right"); sfx.ok(); setTimeout(() => done(misses === 0), 500); return; }
        misses++;
        sfx.no();
        replay(b, "nudge");
        if (misses < 2) void tell("again", line);
        else { box.querySelectorAll("button").forEach((x) => x.classList.toggle("hint", x.getAttribute("aria-label") === l)); void tell("look"); }
      });
      box.append(b);
    }
    area.replaceChildren(h("div", "model", glyph(l, "lower")), box);
    void tell(line);
  });
}

async function choose(c: Child, turn: number): Promise<Voice> {
  const { s, area } = screen("choose");
  const sides = [leftAt(c, turn), other(leftAt(c, turn))];
  let ready = false, pick: (v: Voice) => void = () => {};
  const both = sides.map((v) => {
    const b = button("pal", camel(v === "A" ? c.scarf : 1 - c.scarf), v === sides[0] ? "Зүүн" : "Баруун", () => { if (ready) { ready = false; sfx.pop(); b.classList.add("cheer"); pick(v); } });
    area.append(b);
    return b;
  });
  s.append(h("p", "adult", "Асуух нь: «Аль Ботготой тоглох вэ?»"));
  const guard = <T>(p: Promise<T>) => Promise.race([p, until<never>(() => {})]);
  await guard(sleep(400));
  for (const [i, v] of sides.entries()) { both[i]!.classList.add("on"); await guard(speak(v, both[i]!, "hello")); both[i]!.classList.remove("on"); await guard(sleep(250)); }
  both.forEach((b) => b.classList.add("wait"));
  ready = true;
  return guard(new Promise<Voice>((done) => { pick = (v) => setTimeout(() => done(v), 600); }));
}

async function feed(v: Voice, scarf: number, l: string, last: boolean) {
  const { s, area } = screen("round feed");
  let said: string[] = ["feed"];
  const pal = button("pal", camel(scarf), "Дахин сонсох", () => { void speak(v, pal, ...said); });
  s.insertBefore(pal, area);
  const tell = (...ids: string[]) => { said = ids; return speak(v, pal, ...ids); };
  const guard = <T>(p: Promise<T>) => Promise.race([p, until<never>(() => {})]);
  await guard(ask(v, pal, area, l, [l, ...mix(["р", "с", "а", "н"]).slice(0, 2)], "feed", tell));
  replay(pal, "cheer");
  await guard(tell("good2"));
  if (last) { sfx.win(); await guard(tell("bye")); }
}

async function play(age: number, sex: Sex) {
  const c: Child = { ...arrange(children.filter((x) => bandOf(x.age) === bandOf(age) && complete(x)).length), n: children.length + 1, age, sex, rounds: {}, picks: [] };
  children.push(c);
  save();
  const scarf = (v: Voice) => (v === "A" ? c.scarf : 1 - c.scarf);
  try {
    c.rounds[c.first] = await round(c.first, scarf(c.first), SETS[c.set]!);
    save();
    c.rounds[other(c.first)] = await round(other(c.first), scarf(other(c.first)), SETS[1 - c.set]!);
    save();
    for (const [t, l] of TURNS.entries()) {
      const v = await choose(c, t);
      c.picks.push(v);
      save();
      await feed(v, scarf(v), l, t === TURNS.length - 1);
    }
  } catch (e) { if (!(e instanceof Stopped)) throw e; }
  hush();
  home(complete(c) ? "Баярлалаа! Хүүхдийн хариулт хадгалагдлаа." : "Зогсоолоо. Дутуу үлдсэн тул энэ хүүхдийг дүнд оруулахгүй.");
}

// ---------- the adult's screens ----------
const warn = () => (TEST.rehearsal ? `<p class="warn">Энэ бол бэлтгэл. Компьютерын дуу хоолойтой тул хүүхэдтэй бүү ашиглаарай.</p>` : "") + (kept ? "" : `<p class="warn">Энэ төхөөрөмж хариултыг хадгалж чадахгүй байна. Хуудсыг хаахаас өмнө дүнг хуулж аваарай.</p>`);
function home(note = "") {
  let age = 0, sex: Sex = "";
  const box = h("div", "adults", `<h1>Аль хоолой вэ?</h1>${warn()}${note ? `<p class="note">${note}</p>` : ""}<p>Дууссан хүүхэд: <b>${children.filter(complete).length}</b></p><h2>Нас</h2>`);
  const row = (items: [string, () => void][]) => {
    const r = h("div", "row");
    for (const [label, on] of items) { const b = button("pill", label, label, () => { on(); r.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", String(x === b))); start.disabled = !age; }); b.setAttribute("aria-pressed", "false"); r.append(b); }
    return r;
  };
  const start = button("big", "Эхлэх", "Эхлэх", () => { if (age) void play(age, sex); });
  start.disabled = true;
  box.append(row([2, 3, 4, 5, 6, 7, 8].map((a) => [String(a), () => { age = a; }])), h("h2", "", "Охин, хүү"),
    row([["Охин", () => { sex = "girl"; }], ["Хүү", () => { sex = "boy"; }], ["Бичихгүй", () => { sex = ""; }]]), start, button("link", "Дүн харах", "Дүн харах", results));
  root.replaceChildren(box);
  scrollTo(0, 0);
}
function results() {
  const all = tally(children), v = verdict(all), n = all.A + all.B;
  const text = { A: "Ялгаа тодорхой: А хоолойг илүү сонгожээ.", B: "Ялгаа тодорхой: Б хоолойг илүү сонгожээ.", none: "Тодорхой ялгаа алга. Аль алиныг нь ашиглаж болно.", few: "Дүгнэхэд хүүхэд цөөн байна." }[v];
  const line = (name: string, list: Child[]) => { const t = tally(list); return `<tr><th>${name}</th><td>${t.children}</td><td>${t.A}</td><td>${t.B}</td><td>${t.level}</td></tr>`; };
  const f = (x: number) => x.toFixed(1).replace(".", ",");
  const box = h("div", "adults", `<h1>Дүн</h1>${warn()}<p class="note">${text}${n && needed(n) ? ` ${n} хүүхдээс ${needed(n)} нь нэг хоолойг сонговол ялгаа тодорхой гэж үзнэ.` : ""}</p>
<table><tr><th></th><th>Хүүхэд</th><th>А</th><th>Б</th><th>Тэнцсэн</th></tr>${line("Бүгд", children)}${BANDS.map(([a, b], i) => line(`${a}–${b} нас`, children.filter((c) => bandOf(c.age) === i))).join("")}${line("Охид", children.filter((c) => c.sex === "girl"))}${line("Хөвгүүд", children.filter((c) => c.sex === "boy"))}</table>
<p>Бүлэг бүрийн тоо цөөн тул зөвхөн чиглэл харуулна.</p>
<table><tr><th>Нэг хүүхдэд дунджаар</th>${VOICES.map((x) => `<th>${NAME[x]}</th>`).join("")}</tr><tr><th>Зургийг дахин дарсан</th><td>${f(all.extra.A)}</td><td>${f(all.extra.B)}</td></tr><tr><th>Үсгийг шууд олсон (гурваас)</th><td>${f(all.right.A)}</td><td>${f(all.right.B)}</td></tr></table>
<h2>Илгээх дүн</h2>`);
  const t = h("textarea");
  t.readOnly = true;
  t.value = csv(children, TEST.rehearsal);
  t.setAttribute("aria-label", "Илгээх дүн");
  const copy = button("big", "Хуулах", "Хуулах", () => { t.select(); const ok = () => { copy.textContent = "Хуулсан"; }; if (navigator.clipboard) navigator.clipboard.writeText(t.value).then(ok, () => { if (document.execCommand("copy")) ok(); }); else if (document.execCommand("copy")) ok(); });
  box.append(t, copy, button("link", "Буцах", "Буцах", () => home()));
  root.replaceChildren(box);
  scrollTo(0, 0);
}
home();

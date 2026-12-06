/**
 * Kids' spelling games (ages 3-8). All questions and answers come from bank.json, which
 * tools/games/build-bank.ts generates from the checker; nothing here decides what is correct.
 * Rounds of 5; a wrong answer is greyed out and the child tries again; a star for each question
 * answered right first time.
 */
import type { Bank, GameId, Item } from "../../tools/games/build-bank.ts";

export const GAMES: { id: GameId; age: "young" | "older"; icon: string; name: string; desc: string; ask: string }[] = [
  { id: "match", age: "young", icon: "🐶", name: "Зураг, үг", desc: "Зурагт тохирох үгийг ол", ask: "Энэ юу вэ?" },
  { id: "letter", age: "young", icon: "🔤", name: "Эхний үсэг", desc: "Эхний үсгийг ол", ask: "Ямар үсгээр эхэлдэг вэ?" },
  { id: "spelling", age: "older", icon: "✏️", name: "Зөв бичлэг", desc: "Зөв бичсэн үгийг ол", ask: "Аль нь зөв бэ?" },
  { id: "particle", age: "older", icon: "❓", name: "уу, үү", desc: "Асуултаа зөв дуусга", ask: "" },
  { id: "beve", age: "older", icon: "💬", name: "бэ, вэ", desc: "Асуултаа зөв дуусга", ask: "" },
];
export const PRAISE = ["Гайхалтай!", "Сайн байна!", "Ёстой мундаг!", "Зөв!"];
export const TRY_AGAIN = "Дахиад оролдоорой!";
const ROUND = 5;
const STORE = "mn-spellcheck-kids-v1";
const NEXT_DELAY = 1300;

const $ = (id: string) => document.getElementById(id)!;
const best: Partial<Record<GameId, number>> = (() => {
  try { return JSON.parse(localStorage.getItem(STORE) ?? "{}"); } catch { return {}; }
})();
const saveBest = () => { try { localStorage.setItem(STORE, JSON.stringify(best)); } catch { /* private mode */ } };
const shuffle = <T>(arr: T[]): T[] => {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j]!, a[i]!]; }
  return a;
};
const starText = (n: number) => "⭐".repeat(n) || "☆";

let bank: Bank;
let game = GAMES[0]!;
let items: Item[] = [];
let index = 0;
let stars = 0;
let missed = false;
let locked = false;
let timer = 0;

function show(id: "home" | "play" | "done") {
  for (const s of ["home", "play", "done"]) $(s).hidden = s !== id;
  window.scrollTo(0, 0);
}

function renderHome() {
  clearTimeout(timer);
  for (const age of ["young", "older"] as const) {
    $(age).replaceChildren(...GAMES.filter((g) => g.age === age).map((g) => {
      const b = document.createElement("button");
      b.className = "card";
      b.innerHTML = `<span class="ic" aria-hidden="true"></span><span><b></b><small></small></span><span class="best"></span>`;
      b.querySelector(".ic")!.textContent = g.icon;
      b.querySelector("b")!.textContent = g.name;
      b.querySelector("small")!.textContent = g.desc;
      const n = best[g.id];
      b.querySelector(".best")!.textContent = n === undefined ? "" : `${starText(n)}`;
      b.addEventListener("click", () => start(g));
      return b;
    }));
  }
  show("home");
}

function start(g: (typeof GAMES)[number]) {
  game = g;
  items = shuffle(bank.games[g.id]).slice(0, ROUND);
  index = 0;
  stars = 0;
  show("play");
  renderQuestion();
}

function renderDots() {
  $("dots").replaceChildren(...items.map((_, i) => {
    const d = document.createElement("i");
    if (i < index) d.className = "done";
    else if (i === index) d.className = "now";
    return d;
  }));
}

function renderAsk(item: Item, filled: boolean) {
  const q = $("q");
  q.replaceChildren();
  if (!item.prompt) { q.textContent = game.ask; return; }
  const [before, after] = item.prompt.split("___");
  const gap = document.createElement("span");
  gap.className = filled ? "gap filled" : "gap";
  gap.textContent = filled ? item.answer : " ";
  q.append(before!, gap, after!);
}

function renderQuestion() {
  const item = items[index]!;
  missed = false;
  locked = false;
  renderDots();
  const pic = $("pic");
  pic.classList.remove("cheer");
  pic.textContent = item.emoji;
  pic.setAttribute("aria-label", item.word);
  renderAsk(item, false);
  const say = $("say");
  say.textContent = "";
  say.className = "say";
  $("opts").replaceChildren(...shuffle(item.options).map((o) => {
    const b = document.createElement("button");
    b.className = "opt";
    b.textContent = o;
    b.addEventListener("click", () => choose(b, o));
    return b;
  }));
}

function choose(button: HTMLButtonElement, value: string) {
  if (locked) return;
  const item = items[index]!;
  const say = $("say");
  if (value !== item.answer) {
    missed = true;
    button.disabled = true;
    button.classList.add("no");
    say.textContent = `${TRY_AGAIN} 💪`;
    say.className = "say no";
    return;
  }
  locked = true;
  if (!missed) stars++;
  button.classList.add("ok");
  for (const b of $("opts").querySelectorAll<HTMLButtonElement>(".opt")) b.disabled = true;
  renderAsk(item, true);
  $("pic").classList.add("cheer");
  say.textContent = `${PRAISE[Math.floor(Math.random() * PRAISE.length)]} ${missed ? "👍" : "⭐"}`;
  say.className = "say ok";
  timer = window.setTimeout(next, NEXT_DELAY);
}

function next() {
  if (++index < items.length) { renderQuestion(); return; }
  const prev = best[game.id];
  if (prev === undefined || stars > prev) { best[game.id] = stars; saveBest(); }
  const row = $("stars");
  row.replaceChildren(...items.map((_, i) => {
    const s = document.createElement("span");
    s.textContent = "⭐";
    if (i >= stars) s.className = "off";
    return s;
  }));
  row.setAttribute("aria-label", `${stars} / ${items.length}`);
  $("msg").textContent = stars === items.length ? "Бүгд зөв! Чи ёстой мундаг!" : stars >= 3 ? "Сайн байна!" : "Дахиад тоглоод үзье!";
  show("done");
}

$("quit").addEventListener("click", renderHome);
$("again").addEventListener("click", () => start(game));
$("menu").addEventListener("click", renderHome);

fetch("bank.json")
  .then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json() as Promise<Bank>; })
  .then((b) => {
    bank = b;
    $("rule-particle").textContent = b.rules.particle;
    $("rule-beve").textContent = b.rules.beve;
    renderHome();
  })
  .catch(() => { $("load-error").hidden = false; });

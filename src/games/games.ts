/**
 * Spelling games page. All questions and answers come from bank.json, which
 * tools/games/build-bank.ts generates from the checker; nothing here decides what is correct.
 */
import type { Bank, ChoiceItem } from "../../tools/games/build-bank.ts";

type DrillId = "particle" | "beve" | "spelling";
const DRILLS: { id: DrillId; name: string; desc: string }[] = [
  { id: "particle", name: "уу, үү, юу, юү", desc: "Асуух сул үгийг зөв сонгох" },
  { id: "beve", name: "бэ, вэ", desc: "«бэ», «вэ»-г зөв сонгох" },
  { id: "spelling", name: "Зөв бичлэг", desc: "Зөв бичигдсэн үгийг олох" },
];
const ROUND = 10;
const STORE = "mn-spellcheck-games-v1";

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const best: Partial<Record<DrillId, number>> = (() => {
  try { return JSON.parse(localStorage.getItem(STORE) ?? "{}"); } catch { return {}; }
})();
const saveBest = () => { try { localStorage.setItem(STORE, JSON.stringify(best)); } catch { /* private mode */ } };

function shuffle<T>(arr: T[]): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

let bank: Bank;
let drill: DrillId = "particle";
let items: ChoiceItem[] = [];
let index = 0;
let score = 0;
let answered = false;

function show(section: "home" | "play" | "done") {
  for (const s of ["home", "play", "done"]) $(s).hidden = s !== section;
  window.scrollTo(0, 0);
}

function renderHome() {
  const cards = $("cards");
  cards.replaceChildren(...DRILLS.map((d) => {
    const b = document.createElement("button");
    b.className = "card";
    const b0 = best[d.id];
    b.innerHTML = `<span><h2></h2><p></p></span><span class="best"></span>`;
    b.querySelector("h2")!.textContent = d.name;
    b.querySelector("p")!.textContent = d.desc;
    b.querySelector(".best")!.textContent = b0 === undefined ? `${bank[d.id].length} асуулт` : `Шилдэг: ${b0}/${ROUND}`;
    b.addEventListener("click", () => start(d.id));
    return b;
  }));
  show("home");
}

function start(id: DrillId) {
  drill = id;
  items = shuffle(bank[id]).slice(0, ROUND);
  index = 0;
  score = 0;
  $("drill-name").textContent = DRILLS.find((d) => d.id === id)!.name;
  show("play");
  renderQuestion();
}

function renderPrompt(item: ChoiceItem, filled?: string) {
  const p = $("prompt");
  p.replaceChildren();
  const [before, after] = item.prompt.includes("___") ? item.prompt.split("___") : [item.prompt, ""];
  p.append(before!);
  if (item.prompt.includes("___")) {
    const blank = document.createElement("span");
    blank.className = filled ? "blank ok" : "blank";
    blank.textContent = filled ?? " ";
    p.append(blank, after!);
  }
}

function renderQuestion() {
  const item = items[index]!;
  answered = false;
  $("counter").textContent = `Асуулт ${index + 1}/${items.length}`;
  $("progress").style.width = `${(100 * index) / items.length}%`;
  renderPrompt(item);
  const opts = drill === "spelling" ? shuffle(item.options) : item.options;
  $("options").replaceChildren(...opts.map((o, i) => {
    const b = document.createElement("button");
    b.className = "opt";
    b.dataset.value = o;
    b.innerHTML = `<kbd></kbd><span></span>`;
    b.querySelector("kbd")!.textContent = String(i + 1);
    b.querySelector("span")!.textContent = o;
    b.addEventListener("click", () => answer(o));
    return b;
  }));
  $("feedback").replaceChildren();
  $("next").hidden = true;
}

function answer(choice: string) {
  if (answered) return;
  answered = true;
  const item = items[index]!;
  const right = choice === item.answer;
  if (right) score++;
  for (const b of $("options").querySelectorAll<HTMLButtonElement>(".opt")) {
    b.disabled = true;
    if (b.dataset.value === item.answer) b.classList.add("ok");
    else if (b.dataset.value === choice) b.classList.add("err");
  }
  renderPrompt(item, item.answer);
  const fb = $("feedback");
  const head = document.createElement("b");
  head.className = right ? "ok" : "err";
  head.textContent = right ? "Зөв!" : `Буруу. Зөв хариулт: «${item.answer}»`;
  const why = document.createElement("p");
  why.textContent = item.why;
  fb.replaceChildren(head, why);
  const next = $<HTMLButtonElement>("next");
  next.textContent = index + 1 < items.length ? "Дараах" : "Дүн харах";
  next.hidden = false;
  next.focus();
}

function nextQuestion() {
  if (index + 1 < items.length) { index++; renderQuestion(); return; }
  $("progress").style.width = "100%";
  const prev = best[drill];
  if (prev === undefined || score > prev) { best[drill] = score; saveBest(); }
  $("score").textContent = `${score}/${items.length}`;
  $("score-note").textContent = score === items.length ? "Бүгдийг зөв хариуллаа!"
    : prev !== undefined && score > prev ? "Шинэ шилдэг оноо!"
    : `Шилдэг оноо: ${best[drill]}/${items.length}`;
  show("done");
  $("again").focus();
}

$("next").addEventListener("click", nextQuestion);
$("again").addEventListener("click", () => start(drill));
$("menu").addEventListener("click", renderHome);
document.addEventListener("keydown", (e) => {
  if ($("play").hidden || e.ctrlKey || e.metaKey || e.altKey) return;
  const n = Number(e.key);
  if (!answered && n >= 1) {
    const b = $("options").querySelectorAll<HTMLButtonElement>(".opt")[n - 1];
    if (b) { e.preventDefault(); b.click(); }
  }
});

fetch("bank.json")
  .then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json() as Promise<Bank>; })
  .then((b) => { bank = b; renderHome(); })
  .catch(() => { $("load-error").hidden = false; });

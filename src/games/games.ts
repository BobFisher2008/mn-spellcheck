/**
 * Kids' spelling game (ages 3-8): 10 levels from letters to spelling rules. A placement test finds
 * the child's level from answers alone (no age asked); in play, a good round opens the next level
 * and two weak rounds in a row move the child back one. The rules are in placement.ts, the
 * reasons in docs/PLACEMENT.md.
 *
 * All questions and answers come from the bank (window.MN_KIDS_BANK, bank.js), which
 * tools/games/build-bank.ts generates from the checker; nothing here decides what is correct.
 * The bank is a classic script, not a fetch, so the page also runs from file:// in the Android app.
 *
 * A round has 5 questions. A wrong answer is greyed out and the child tries again; only a first-try
 * answer counts. 5 right = 3 stars, 4 = 2, 3 = 1.
 */
import type { Bank, GameId, Item } from "../../tools/games/build-bank.ts";
import { LEVELS, PRAISE, TRY_AGAIN } from "./levels.ts";
import { answerPlacement, guessRate, roundOutcome, startPlacement as newPlacement, ROUND_SIZE, WEAK_RIGHT, type PlacementState } from "./placement.ts";

declare global {
  interface Window { MN_KIDS_BANK?: Bank; mnKidsBack?: () => boolean }
}

const STORE = "mn-spellcheck-kids-v2";
const NEXT_DELAY = 1300;

interface Progress {
  /** Index of the highest level the child may play; every level before it is passed. */
  unlocked: number;
  /** The level the child should play now (the trail's marker): moves up and, after weak rounds, down. */
  current?: number;
  /** Weak rounds in a row, per level index. */
  weak: Record<number, number>;
  /** Best stars (0-3) per level index. */
  best: Record<number, number>;
  placed: boolean;
  muted: boolean;
}

const $ = (id: string) => document.getElementById(id)!;
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = "") => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
};
const shuffle = <T>(arr: readonly T[]): T[] => {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j]!, a[i]!]; }
  return a;
};
const pick = <T>(arr: readonly T[]) => arr[Math.floor(Math.random() * arr.length)]!;
const starsFor = (right: number) => (right >= 5 ? 3 : right === 4 ? 2 : right === 3 ? 1 : 0);
const isTiles = (g: GameId) => g === "build" || g === "build2";

// ---------- progress (kept on this device only) ----------

const progress: Progress = (() => {
  const empty: Progress = { unlocked: 0, best: {}, weak: {}, placed: false, muted: false };
  try { return { ...empty, ...JSON.parse(localStorage.getItem(STORE) ?? "{}") }; } catch { return empty; }
})();
const save = () => { try { localStorage.setItem(STORE, JSON.stringify(progress)); } catch { /* storage off */ } };
const currentLevel = () => Math.min(progress.current ?? progress.unlocked, progress.unlocked);
const totalStars = () => Object.values(progress.best).reduce((a, b) => a + b, 0);

// ---------- sound: short tones made on the device, no files, no speech ----------

let audio: AudioContext | null = null;
function tones(freqs: number[], length = 0.12, type: OscillatorType = "sine", volume = 0.18) {
  if (progress.muted) return;
  try {
    audio ??= new AudioContext();
    if (audio.state === "suspended") void audio.resume();
    freqs.forEach((f, i) => {
      const t = audio!.currentTime + i * length * 0.8;
      const osc = audio!.createOscillator(), gain = audio!.createGain();
      osc.type = type;
      osc.frequency.value = f;
      gain.gain.setValueAtTime(volume, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + length);
      osc.connect(gain).connect(audio!.destination);
      osc.start(t);
      osc.stop(t + length + 0.02);
    });
  } catch { /* no audio on this device */ }
}
const sfx = {
  tap: () => tones([660], 0.07),
  ok: () => tones([660, 880, 1175], 0.11),
  no: () => tones([240, 200], 0.16, "triangle", 0.12),
  win: () => tones([523, 659, 784, 1047, 1319], 0.15),
};

function confetti() {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const box = el("div", "confetti");
  box.setAttribute("aria-hidden", "true");
  for (let i = 0; i < 28; i++) {
    const s = el("span", "", pick(["⭐", "🎉", "🎈", "✨", "🌟", "🎊"]));
    s.style.left = `${Math.random() * 100}%`;
    s.style.animationDelay = `${Math.random() * 0.8}s`;
    s.style.fontSize = `${22 + Math.random() * 22}px`;
    box.append(s);
  }
  document.body.append(box);
  setTimeout(() => box.remove(), 3200);
}

// ---------- state ----------

let bank: Bank;
type Screen = "welcome" | "map" | "intro" | "play" | "done" | "placed";
let screen: Screen = "map";
let mode: "level" | "placement" = "level";
let levelIndex = 0;
let items: Item[] = [];
let index = 0;
let right = 0;
let missed = false;
let locked = false;
let timer = 0;
let built = 0;
/** Placement test state (placement.ts). */
let place: PlacementState | null = null;
/** Guess rate of the question on screen: 1 / buttons, or almost 0 for tiles. */
let guess = 0.5;
/** Words asked recently in each game, so a round does not repeat the last one. */
const recent: Partial<Record<GameId, string[]>> = {};

function show(id: Screen) {
  clearTimeout(timer);
  screen = id;
  for (const s of ["welcome", "map", "intro", "play", "done", "placed"]) $(s).hidden = s !== id;
  window.scrollTo(0, 0);
}

function drawItems(game: GameId, n: number): Item[] {
  const seen = recent[game] ?? [];
  const pool = bank.games[game];
  const fresh = shuffle(pool.filter((i) => !seen.includes(i.word)));
  const out = (fresh.length >= n ? fresh : [...fresh, ...shuffle(pool.filter((i) => seen.includes(i.word)))]).slice(0, n);
  recent[game] = [...seen, ...out.map((i) => i.word)].slice(-Math.floor(pool.length / 2));
  return out;
}

// ---------- screens ----------

function renderWelcome() {
  show("welcome");
}

function renderMap() {
  $("total").textContent = `⭐ ${totalStars()}`;
  const stickers = LEVELS.filter((_, i) => i < progress.unlocked || (progress.best[i] ?? 0) >= 2).map((l) => l.sticker);
  $("stickers").textContent = stickers.join(" ") || "—";
  $("path").replaceChildren(...LEVELS.map((l, i) => {
    const open = i <= progress.unlocked;
    const b = el("button", `node${open ? "" : " locked"}${i === currentLevel() ? " now" : ""}`);
    b.disabled = !open;
    const num = el("span", "num", open ? l.icon : "🔒");
    num.setAttribute("aria-hidden", "true");
    const text = el("span", "txt");
    text.append(el("small", "", `Түвшин ${i + 1}`), el("b", "", l.name));
    const best = progress.best[i];
    const stars = el("span", "best", best !== undefined ? "⭐".repeat(best) + "☆".repeat(3 - best) : i < progress.unlocked ? "✓" : "");
    b.append(num, text, stars);
    b.addEventListener("click", () => { sfx.tap(); renderIntro(i); });
    return b;
  }));
  $("mute").textContent = progress.muted ? "🔇" : "🔊";
  $("mute").setAttribute("aria-label", progress.muted ? "Дуу асаах" : "Дуу хаах");
  show("map");
  $("path").querySelector(".now")?.scrollIntoView?.({ block: "center" });
}

function renderIntro(i: number) {
  levelIndex = i;
  const l = LEVELS[i]!;
  $("intro-icon").textContent = l.icon;
  $("intro-level").textContent = `Түвшин ${i + 1}`;
  $("intro-name").textContent = l.name;
  $("intro-hint").textContent = l.hint;
  show("intro");
}

function startLevel(i: number) {
  mode = "level";
  levelIndex = i;
  items = drawItems(LEVELS[i]!.game, ROUND_SIZE);
  index = 0;
  right = 0;
  $("mode").textContent = `Түвшин ${i + 1}`;
  $("quit").textContent = "← Буцах";
  show("play");
  renderQuestion();
}

function startPlacement() {
  mode = "placement";
  place = newPlacement(LEVELS.length);
  $("mode").textContent = "Түвшин тогтоох";
  $("quit").textContent = "Алгасах →";
  placementQuestion();
}

/** One question at a time: the level to test changes as the answers come in. */
function placementQuestion() {
  levelIndex = place!.level;
  items = drawItems(LEVELS[levelIndex]!.game, 1);
  index = 0;
  show("play");
  renderQuestion();
}

/** A placement answer is in: record it (right first time or not) and go on, or show the result. */
function placementNext() {
  place = answerPlacement(place!, { right: !missed, g: guess }, LEVELS.length);
  if (place.result === undefined) { placementQuestion(); return; }
  const result = place.result;
  progress.unlocked = Math.max(progress.unlocked, result);
  progress.current = result;
  progress.weak = {};
  progress.placed = true;
  save();
  sfx.win();
  confetti();
  $("placed-icon").textContent = LEVELS[result]!.icon;
  $("placed-level").textContent = `Түвшин ${result + 1}: ${LEVELS[result]!.name}`;
  levelIndex = result;
  show("placed");
}

/** Leaving the placement test: start from level 1 (levels open one by one as the child plays). */
function skipPlacement() {
  progress.current = Math.min(progress.current ?? 0, progress.unlocked);
  progress.placed = true;
  save();
  renderMap();
}

// ---------- questions ----------

function renderDots() {
  $("dots").hidden = mode === "placement"; // the test has no fixed length
  $("dots").replaceChildren(...items.map((_, i) => el("i", i < index ? "done" : i === index ? "now" : "")));
}

function renderAsk(item: Item, filled: boolean) {
  const q = $("q");
  q.replaceChildren();
  q.classList.toggle("word", !!item.prompt && !item.prompt.includes(" "));
  if (!item.prompt) { q.textContent = LEVELS[levelIndex]!.ask; return; }
  const [before, after] = item.prompt.split("___");
  const gap = el("span", filled ? "gap filled" : "gap", filled ? item.answer : " ");
  q.append(before!, gap, after!);
}

function renderQuestion() {
  const item = items[index]!;
  const level = LEVELS[levelIndex]!;
  missed = false;
  locked = false;
  built = 0;
  renderDots();
  $("play").dataset.level = String(levelIndex);
  const pic = $("pic");
  pic.classList.remove("cheer");
  pic.textContent = item.emoji;
  pic.setAttribute("aria-label", item.word);
  renderAsk(item, false);
  const say = $("say");
  say.textContent = "";
  say.className = "say";
  $("hint").hidden = true;
  $("hint").textContent = level.hint;
  const slots = $("slots");
  slots.hidden = !isTiles(level.game);
  const opts = $("opts");
  opts.className = "opts";
  if (isTiles(level.game)) {
    slots.replaceChildren(...[...item.answer].map(() => el("span", "slot")));
    opts.classList.add("tiles");
    guess = guessRate(level.game, item.options.length);
    opts.replaceChildren(...shuffle(item.options).map((letter) => {
      const b = el("button", "opt tile", letter);
      b.addEventListener("click", () => tap(b, letter));
      return b;
    }));
    return;
  }
  const shown = mode === "placement" ? 3 : level.options ?? 3;
  const wrongs = item.options.filter((o) => o !== item.answer).slice(0, shown - 1);
  guess = guessRate(level.game, wrongs.length + 1);
  if (item.options.some((o) => o.length > 12)) opts.classList.add("long");
  opts.replaceChildren(...shuffle([item.answer, ...wrongs]).map((o) => {
    const b = el("button", "opt", o);
    b.addEventListener("click", () => choose(b, o));
    return b;
  }));
}

function wrong(button: HTMLButtonElement, disable: boolean) {
  missed = true;
  sfx.no();
  if (disable) { button.disabled = true; button.classList.add("no"); }
  else { button.classList.remove("shake"); void button.offsetWidth; button.classList.add("shake"); }
  const say = $("say");
  say.textContent = `${TRY_AGAIN} 💪`;
  say.className = "say no";
  if (LEVELS[levelIndex]!.game !== "letter" && LEVELS[levelIndex]!.game !== "match") $("hint").hidden = false;
}

function choose(button: HTMLButtonElement, value: string) {
  if (locked) return;
  if (value !== items[index]!.answer) { wrong(button, true); return; }
  button.classList.add("ok");
  correct();
}

/** Spell-out games: the next letter of the word must be tapped. */
function tap(button: HTMLButtonElement, letter: string) {
  if (locked || button.disabled) return;
  const word = [...items[index]!.answer];
  if (letter !== word[built]) { wrong(button, false); return; }
  sfx.tap();
  button.disabled = true;
  button.classList.add("used");
  const slot = $("slots").children[built]!;
  slot.textContent = letter;
  slot.classList.add("filled");
  if (++built === word.length) correct();
}

function correct() {
  const item = items[index]!;
  locked = true;
  if (!missed) right++;
  sfx.ok();
  for (const b of $("opts").querySelectorAll<HTMLButtonElement>(".opt")) b.disabled = true;
  if (!isTiles(LEVELS[levelIndex]!.game)) renderAsk(item, true);
  $("pic").classList.add("cheer");
  const say = $("say");
  say.textContent = `${pick(PRAISE)} ${missed ? "👍" : "⭐"}`;
  say.className = "say ok";
  timer = window.setTimeout(next, NEXT_DELAY);
}

function next() {
  if (mode === "placement") { placementNext(); return; }
  if (++index < items.length) { renderQuestion(); return; }
  const stars = starsFor(right);
  progress.best[levelIndex] = Math.max(progress.best[levelIndex] ?? 0, stars);
  const outcome = roundOutcome(right, progress.weak[levelIndex] ?? 0, levelIndex);
  const last = LEVELS.length - 1;
  const opened = outcome === "up" && levelIndex === progress.unlocked && levelIndex < last;
  if (opened) progress.unlocked++;
  if (outcome === "up") { progress.current = Math.min(levelIndex + 1, last); progress.weak[levelIndex] = 0; }
  else if (outcome === "down") { progress.current = levelIndex - 1; progress.weak[levelIndex] = 0; }
  else { progress.current = levelIndex; progress.weak[levelIndex] = right <= WEAK_RIGHT ? (progress.weak[levelIndex] ?? 0) + 1 : 0; }
  save();
  const row = $("stars");
  row.replaceChildren(...[0, 1, 2].map((i) => el("span", i < stars ? "" : "off", "⭐")));
  row.setAttribute("aria-label", `${stars} / 3`);
  $("score").textContent = `${right} / ${items.length}`;
  $("msg").textContent = stars === 3 ? "Бүгд зөв! Чи ёстой мундаг!" : stars === 2 ? "Сайн байна!" : stars === 1 ? "Боллоо! Дахиад тоглоод үзье!" : "Дахиад тоглоод үзье!";
  const unlock = $("unlock");
  unlock.hidden = !opened;
  if (opened) {
    $("unlock-sticker").textContent = LEVELS[levelIndex]!.sticker;
    $("unlock-name").textContent = `Түвшин ${levelIndex + 2}: ${LEVELS[levelIndex + 1]!.name}`;
  }
  const down = $("down");
  down.hidden = outcome !== "down";
  if (outcome === "down") $("down-name").textContent = `Түвшин ${levelIndex}: ${LEVELS[levelIndex - 1]!.name}`;
  const nextLevel = outcome === "down" ? levelIndex - 1 : levelIndex + 1;
  $("next").hidden = !(outcome === "down" || (levelIndex < progress.unlocked && levelIndex < last));
  $("next").textContent = outcome === "down" ? `Түвшин ${levelIndex} ▶` : "Дараагийн түвшин ▶";
  $("next").dataset.level = String(nextLevel);
  if (stars >= 2) { sfx.win(); confetti(); }
  show("done");
}

// ---------- parents ----------

function armed(button: HTMLElement, action: () => void) {
  const label = button.textContent;
  button.addEventListener("click", () => {
    if (button.dataset.armed) { delete button.dataset.armed; button.textContent = label; action(); return; }
    button.dataset.armed = "1";
    button.textContent = "Итгэлтэй байна уу? Дахин дар";
    setTimeout(() => { delete button.dataset.armed; button.textContent = label; }, 4000);
  });
}

// ---------- wiring ----------

$("start").addEventListener("click", () => { sfx.tap(); startLevel(levelIndex); });
$("intro-back").addEventListener("click", renderMap);
$("quit").addEventListener("click", () => (mode === "placement" ? skipPlacement() : renderMap()));
$("again").addEventListener("click", () => startLevel(levelIndex));
$("next").addEventListener("click", () => renderIntro(Number($("next").dataset.level)));
$("menu").addEventListener("click", renderMap);
$("placed-go").addEventListener("click", () => renderIntro(levelIndex));
$("mute").addEventListener("click", () => { progress.muted = !progress.muted; save(); renderMap(); });
$("begin").addEventListener("click", () => { sfx.tap(); startPlacement(); });
$("begin-1").addEventListener("click", () => { sfx.tap(); skipPlacement(); });
armed($("replace"), () => renderWelcome());
armed($("reset"), () => {
  Object.assign(progress, { unlocked: 0, current: 0, best: {}, weak: {}, placed: false });
  save();
  renderWelcome();
});

/** Android back button: leave a game for the level map; on the map, let the app close. */
window.mnKidsBack = () => {
  if (screen === "map" || (screen === "welcome" && !progress.placed)) return false;
  if (screen === "play" && mode === "placement") skipPlacement();
  else renderMap();
  return true;
};

// In the Android app (its WebView adds MnKidsApp to the user agent) the link back to the web site is hidden
if (/MnKidsApp/.test(navigator.userAgent) || new URLSearchParams(location.search).has("app")) document.documentElement.classList.add("app");

// Web app (the page opened from a link): an offline copy (sw.js), and a "save to phone" button
// where the browser offers to install it (Chrome on Android). Not in the Android app (file://).
type InstallPrompt = Event & { prompt(): Promise<unknown> };
let installPrompt: InstallPrompt | null = null;
const installButtons = () => document.querySelectorAll<HTMLButtonElement>(".install");
const showInstall = (on: boolean) => installButtons().forEach((b) => { b.hidden = !on; });
if (/^https?:$/.test(location.protocol) && !document.documentElement.classList.contains("app")) {
  // The manifest is linked here, not in the HTML: from file:// the browser refuses to load it and logs errors
  const link = el("link");
  Object.assign(link, { rel: "manifest", href: "manifest.webmanifest" });
  document.head.append(link);
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => { /* no offline copy: the page still works online */ });
}
addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); installPrompt = e as InstallPrompt; showInstall(true); });
addEventListener("appinstalled", () => { installPrompt = null; showInstall(false); });
installButtons().forEach((b) => b.addEventListener("click", () => {
  if (!installPrompt) return;
  void installPrompt.prompt();
  installPrompt = null;
  showInstall(false);
}));

if (window.MN_KIDS_BANK) {
  bank = window.MN_KIDS_BANK;
  $("rule-particle").textContent = bank.rules.particle;
  $("rule-beve").textContent = bank.rules.beve;
  $("rule-capital").textContent = bank.rules.capital;
  if (progress.placed) renderMap();
  else renderWelcome();
} else {
  $("load-error").hidden = false;
  show("map");
}

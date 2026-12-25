/**
 * The kids' app: which screen is up, and what back does. Screens are in home.ts, activities in
 * letters/, the spelling game in spelling/, the adults' page in adults/.
 */
import { mountDashboard } from "../adults/dashboard.ts";
import type { GameId } from "../core/lesson.ts";
import { mountSpelling } from "../spelling/spelling.ts";
import { hush, say, setMuted, sfx } from "../ui/sound.ts";
import { gamesScreen, homeScreen, letterScreen, lettersScreen, stickersScreen } from "./home.ts";
import { setUpInstall } from "./install.ts";
import { playLesson, playSteps } from "./lesson.ts";
import { get, update } from "./state.ts";

declare global { interface Window { mnKidsBack?: () => boolean } }

const root = document.getElementById("app")!;
/** One step back; false when already home, so Android closes the app. */
let back: () => boolean = () => false;
let close: () => void = () => {};

function open(draw: () => void, goBack: () => boolean) {
  close();
  close = () => {};
  hush();
  root.className = "";
  back = goBack;
  draw(); // may set its own way back (the spelling game does)
  window.scrollTo(0, 0);
}
const to = (f: () => void) => () => { f(); return true; };

const home = () => open(() => root.replaceChildren(homeScreen({
  play: lesson, letters, games, stickers, spelling, adults,
  mute: () => { update((k) => ({ ...k, settings: { ...k.settings, muted: !k.settings.muted } })); setMuted(get().settings.muted); home(); if (!get().settings.muted) void say("hello"); },
})), () => false);
const letters = () => { open(() => root.replaceChildren(lettersScreen(home, letter)), to(home)); void say("letters"); };
const letter = (id: string) => {
  open(() => root.replaceChildren(letterScreen(id, letters, (kind) => {
    const step = kind === "word" ? { kind, words: [] as string[] } : { kind, letter: id };
    start((s) => playSteps(root, [step], id, s, () => letter(id)), () => letter(id));
  })), to(letters));
};
const games = () => { open(() => root.replaceChildren(gamesScreen(home, game)), to(home)); void say("games"); };
const game = (kind: GameId) => start((s) => playSteps(root, [{ kind, letters: [] }], null, s, games), games);
const stickers = () => { open(() => root.replaceChildren(stickersScreen(home)), to(home)); void say("stickers"); };
const adults = () => open(() => { root.replaceChildren(); mountDashboard(root, home); }, to(home));
function spelling() {
  open(() => {
    const box = document.createElement("div");
    root.replaceChildren(box);
    const g = mountSpelling(box, {
      onExit: home, muted: get().settings.muted,
      onMute: (muted) => update((k) => ({ ...k, settings: { ...k.settings, muted } })),
    });
    close = g.close;
    back = () => { if (!g.back()) home(); return true; };
  }, () => false);
}
/** Opens the stage. `begin` gets the "child left" callback and returns how to shut the stage. */
function start(begin: (leave: () => void) => () => void, after: () => void) {
  let shut = () => {};
  open(() => { shut = begin(() => { sfx.tap(); after(); }); }, to(after));
  close = shut;
}
const lesson = () => start((s) => playLesson(root, s, home, lesson), home);

setUpInstall();
setMuted(get().settings.muted);
window.mnKidsBack = () => back();
home();
document.addEventListener("visibilitychange", () => { if (document.hidden) hush(); });
// Browsers allow sound only after a touch: the first touch anywhere is greeted
addEventListener("pointerdown", (e) => { if (!(e.target as Element).closest("button")) void say("hello", "start"); }, { once: true });

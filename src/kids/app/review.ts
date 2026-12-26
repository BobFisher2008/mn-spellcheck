/** review.html: every recording in one list, for a native speaker to listen to and mark. Linked from the adults' page. */
import { allClips, type Clip } from "../content/speech.ts";

/** Recordings the speech recogniser did not fully understand: file to what it heard. Filled in by build.mjs. */
declare const VOICE_DOUBTS: Record<string, string>;

const KEY = "mn-kids-voice-review", TITLES: Record<Clip["kind"], string> = { sound: "Авиа", name: "Үсгийн нэр", line: "Өгүүлбэр", word: "Үг", syllable: "Үе" };
const marks: Record<string, "ok" | "bad"> = (() => { try { return JSON.parse(localStorage.getItem(KEY) ?? "{}"); } catch { return {}; } })();
const player = new Audio(), out = document.querySelector("textarea")!;
const list = () => { out.value = allClips().filter((c) => marks[c.file] === "bad").map((c) => `${c.file}.mp3  «${c.text}»`).join("\n"); };

for (const kind of Object.keys(TITLES) as Clip["kind"][]) {
  const ul = document.createElement("ul"), h = document.createElement("h2");
  // Doubtful ones first: that is where a listener's time matters most
  const clips = allClips().filter((c) => c.kind === kind).sort((a, b) => Number(b.file in VOICE_DOUBTS) - Number(a.file in VOICE_DOUBTS));
  h.textContent = `${TITLES[kind]} (${clips.length})`;
  for (const c of clips) {
    const li = document.createElement("li"), label = document.createElement("span"), right = document.createElement("span");
    li.className = marks[c.file] ?? "";
    const b = (cls: string, text: string, f: () => void) => { const x = document.createElement("button"); x.className = cls; x.textContent = text; x.onclick = f; return x; };
    const mark = (m: "ok" | "bad") => { marks[c.file] = m; li.className = m; try { localStorage.setItem(KEY, JSON.stringify(marks)); } catch { /* not kept */ } list(); };
    label.textContent = kind === "sound" ? `${c.id.split(":")[1]}` : c.text;
    if (c.file in VOICE_DOUBTS) { const q = document.createElement("small"); q.textContent = ` эргэлзээтэй (${VOICE_DOUBTS[c.file]})`; label.append(q); }
    right.append(b("yes", "✓", () => mark("ok")), " ", b("no", "✗", () => mark("bad")));
    li.append(b("", "▶", () => { player.src = `audio/${c.file}.mp3`; void player.play(); }), label, right);
    ul.append(li);
  }
  document.querySelector("main")!.append(h, ul);
}
list();

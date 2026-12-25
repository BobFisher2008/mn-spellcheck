/** review.html: every recording in one list, for a native speaker to listen to and mark. Not linked from the app. */
import { allClips, type Clip } from "../content/speech.ts";

const KEY = "mn-kids-voice-review", TITLES: Record<Clip["kind"], string> = { sound: "Авиа", name: "Үсгийн нэр", line: "Өгүүлбэр", word: "Үг", syllable: "Үе" };
const marks: Record<string, "ok" | "bad"> = (() => { try { return JSON.parse(localStorage.getItem(KEY) ?? "{}"); } catch { return {}; } })();
const player = new Audio(), out = document.querySelector("textarea")!;
const list = () => { out.value = allClips().filter((c) => marks[c.file] === "bad").map((c) => `${c.file}.mp3  «${c.text}»`).join("\n"); };

for (const kind of Object.keys(TITLES) as Clip["kind"][]) {
  const ul = document.createElement("ul"), h = document.createElement("h2");
  const clips = allClips().filter((c) => c.kind === kind);
  h.textContent = `${TITLES[kind]} (${clips.length})`;
  for (const c of clips) {
    const li = document.createElement("li"), label = document.createElement("span"), right = document.createElement("span");
    li.className = marks[c.file] ?? "";
    const b = (cls: string, text: string, f: () => void) => { const x = document.createElement("button"); x.className = cls; x.textContent = text; x.onclick = f; return x; };
    const mark = (m: "ok" | "bad") => { marks[c.file] = m; li.className = m; try { localStorage.setItem(KEY, JSON.stringify(marks)); } catch { /* not kept */ } list(); };
    label.textContent = kind === "sound" ? `${c.id.split(":")[1]}` : c.text;
    right.append(b("yes", "✓", () => mark("ok")), " ", b("no", "✗", () => mark("bad")));
    li.append(b("", "▶", () => { player.src = `audio/${c.file}.mp3`; void player.play(); }), label, right);
    ul.append(li);
  }
  document.querySelector("main")!.append(h, ul);
}
list();

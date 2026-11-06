/**
 * Outlook compose task pane.
 *
 * Outlook add-ins cannot draw in the compose body (Microsoft: "Proofing mail
 * items … Not currently supported"), so issues are listed in the pane.
 *
 * Corrections are applied ONLY through the user's own selection:
 * the user selects (double-clicks) the word in the message, then picks a
 * suggestion; we confirm the selection is exactly that word and call
 * item.setSelectedDataAsync. We deliberately do not use body.setAsync, which
 * rewrites the whole body, moves the cursor (start on classic Windows, end on
 * web/new Outlook) and cannot be undone on classic Windows / Mac.
 */
import type { Issue } from "../../core/session.ts";
import { buildTextMap } from "../../extension/content/textmap.ts";
import { UI, el, personal, startEngine } from "../common.ts";

const engine = startEngine();

interface Item {
  source: "body" | "subject";
  issue: Issue;
  context: string;
}

let items: Item[] = [];
let selected = ""; // current selection text in the message (polled)
let selectedSource = "";
let pollTimer = 0;
const suggestionCache = new Map<string, Promise<string[]>>();
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const asyncOf = <T>(fn: (cb: (r: Office.AsyncResult<T>) => void) => void): Promise<T> =>
  new Promise((resolve, reject) =>
    fn((r) => (r.status === Office.AsyncResultStatus.Succeeded ? resolve(r.value) : reject(r.error))),
  );

function compose(): Office.MessageCompose {
  return Office.context.mailbox.item as Office.MessageCompose;
}

function suggest(word: string): Promise<string[]> {
  let p = suggestionCache.get(word);
  if (!p) {
    p = engine.call("suggest", { word });
    suggestionCache.set(word, p);
  }
  return p;
}

function setStatus(t: string): void {
  $("status").textContent = t;
}

/** Plain text of the part of the body the user is writing (quoted thread excluded). */
async function bodyText(): Promise<string> {
  const item = compose();
  const opts: Office.AsyncContextOptions & { bodyMode?: Office.MailboxEnums.BodyMode } = {};
  if (Office.context.requirements.isSetSupported("Mailbox", "1.14")) {
    // Web / new Outlook: current message only, without the conversation thread.
    opts.bodyMode = Office.MailboxEnums.BodyMode.HostConfig;
  }
  const html = await asyncOf<string>((cb) => item.body.getAsync(Office.CoercionType.Html, opts, cb));
  // Parse into an inert document (scripts never run, nothing is rendered).
  const doc = new DOMParser().parseFromString(html, "text/html");
  // Outlook marks the start of the quoted thread with #appendonsend / #divRplyFwdMsg.
  for (const marker of ["appendonsend", "divRplyFwdMsg"]) {
    const m = doc.getElementById(marker);
    if (m) {
      let n: Node | null = m;
      while (n && n !== doc.body) {
        while (n.nextSibling) n.parentNode!.removeChild(n.nextSibling);
        n = n.parentNode;
      }
      m.remove();
    }
  }
  return buildTextMap(doc.body).text;
}

function snippet(text: string, issue: Issue): string {
  const a = Math.max(0, issue.start - 30);
  const b = Math.min(text.length, issue.end + 30);
  return (a > 0 ? "…" : "") + text.slice(a, b).replace(/\s+/g, " ") + (b < text.length ? "…" : "");
}

async function check(): Promise<void> {
  setStatus(UI.checking);
  try {
    const item = compose();
    const [body, subject] = await Promise.all([
      bodyText(),
      asyncOf<string>((cb) => item.subject.getAsync(cb)),
    ]);
    const [bodyIssues, subjectIssues] = await engine.call("checkMany", { texts: [body, subject] });
    items = [
      ...subjectIssues!.map((issue) => ({ source: "subject" as const, issue, context: snippet(subject, issue) })),
      ...bodyIssues!.map((issue) => ({ source: "body" as const, issue, context: snippet(body, issue) })),
    ];
    render();
    setStatus(items.length ? UI.errors(items.length) : UI.noErrors);
  } catch (e) {
    setStatus(`Алдаа: ${String((e as Error)?.message ?? e)}`);
  }
}

async function readSelection(): Promise<{ text: string; source: string }> {
  const r = await asyncOf<{ data: string; sourceProperty: string }>((cb) =>
    compose().getSelectedDataAsync(Office.CoercionType.Text, cb as never),
  );
  return { text: r.data ?? "", source: r.sourceProperty ?? "" };
}

async function pollSelection(): Promise<void> {
  try {
    const s = await readSelection();
    if (s.text !== selected || s.source !== selectedSource) {
      selected = s.text;
      selectedSource = s.source;
      updateSelectionState();
    }
  } catch {
    /* item closed or API unavailable */
  }
}

function matchesSelection(it: Item): boolean {
  return selected.trim() === it.issue.text && selectedSource === it.source;
}

function updateSelectionState(): void {
  for (const li of $("issues").querySelectorAll<HTMLLIElement>("li")) {
    const it = items[Number(li.dataset.i)];
    const on = !!it && matchesSelection(it);
    li.classList.toggle("selected", on);
    for (const b of li.querySelectorAll<HTMLButtonElement>("button.suggestion")) b.disabled = !on;
  }
}

async function replaceSelection(it: Item, replacement: string): Promise<void> {
  // Re-read the selection right before writing: never overwrite something else.
  const s = await readSelection();
  if (s.text.trim() !== it.issue.text || s.source !== it.source) {
    setStatus(`"${it.issue.text}" үгийг мессеж дотроос сонгоно уу.`);
    return;
  }
  // Keep surrounding whitespace that a double-click may have selected.
  const lead = s.text.match(/^\s*/)![0];
  const trail = s.text.match(/\s*$/)![0];
  await asyncOf<void>((cb) =>
    compose().setSelectedDataAsync(lead + replacement + trail, { coercionType: Office.CoercionType.Text }, cb),
  );
  await check();
}

function render(): void {
  const list = $("issues");
  list.replaceChildren();
  items.forEach((it, i) => {
    const sugg = el("div", { className: "suggestions" }, UI.checking);
    const ignoreBtn = el("button", { className: "secondary", type: "button" }, UI.ignore);
    ignoreBtn.addEventListener("click", async () => {
      await engine.call("ignore", { word: it.issue.word });
      await check();
    });
    const addBtn = el("button", { className: "secondary", type: "button" }, UI.add);
    addBtn.addEventListener("click", async () => {
      personal.save([...personal.load(), it.issue.word]);
      await engine.call("addWord", { word: it.issue.word });
      await check();
    });
    const where = it.source === "subject" ? "Гарчиг · " : "";
    const li = el(
      "li",
      {},
      el("span", { className: "word" }, it.issue.text),
      el("div", { className: "context" }, where + it.context),
      sugg,
      el("div", { className: "hint" }, "Засахын тулд үгийг мессеж дотроос сонгоно уу (хоёр товшино)."),
      el("div", { className: "actions" }, ignoreBtn, addBtn),
    );
    li.dataset.i = String(i);
    list.append(li);
    void suggest(it.issue.word).then((s) => {
      sugg.replaceChildren(
        ...(s.length
          ? s.map((x) => {
              const b = el("button", { className: "suggestion", type: "button", disabled: !matchesSelection(it) }, x);
              b.addEventListener("click", () => void replaceSelection(it, x));
              return b;
            })
          : [el("span", { className: "none" }, UI.noSuggestions)]),
      );
    });
  });
}

Office.onReady(async (info) => {
  if (info.host !== Office.HostType.Outlook) {
    setStatus("Энэ хуудсыг Outlook дотор нээнэ үү.");
    return;
  }
  $("recheck").addEventListener("click", () => void check());
  setStatus(UI.loadingEngine);
  await engine.call("setPersonalWords", { words: personal.load() });
  await check();
  // There is no selection-changed event for compose bodies; poll gently while the pane is open.
  pollTimer = window.setInterval(() => void pollSelection(), 1000);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) clearInterval(pollTimer);
    else pollTimer = window.setInterval(() => void pollSelection(), 1000);
  });
});

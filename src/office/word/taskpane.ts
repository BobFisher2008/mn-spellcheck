/**
 * Word task pane.
 *
 * Capability tiers (checked at runtime, never assumed):
 *  - WordApi 1.3+: check on demand, list issues in the pane, replace / ignore /
 *    add-to-dictionary from the pane. Nothing is drawn in the document.
 *  - WordApi 1.6+: re-check automatically after paragraph edits.
 *  - WordApi 1.7+: native red squiggles via critique annotations (Microsoft 365
 *    only; on perpetual licences Word accepts the call but draws nothing and
 *    this cannot be detected — the pane list keeps working either way).
 *  - WordApi 1.8+: suggestions inside Word's own pop-up card.
 *
 * Annotations are not saved in the file and do not change document content or
 * formatting. A word is replaced only when the user picks a suggestion.
 */
import type { Issue } from "../../core/session.ts";
import { UI, el, occurrenceIndex, personal, startEngine } from "../common.ts";

const engine = startEngine();

interface Item {
  paraIndex: number;
  paraId?: string;
  issue: Issue;
  context: string;
}

let has16 = false;
let has17 = false;
let has18 = false;
let items: Item[] = [];
let checking = false;
let recheckQueued = false;
let changeTimer = 0;
const suggestionCache = new Map<string, Promise<string[]>>();
/** our annotation ids per paragraph uniqueLocalId, and what each one marks */
const annotationsByPara = new Map<string, string[]>();
const annotationItem = new Map<string, Item>();
/** signature of the issues last annotated in each paragraph, to avoid churn */
const paraSignature = new Map<string, string>();

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const isOn = (id: string) => $<HTMLInputElement>(id).checked;

function suggest(word: string): Promise<string[]> {
  let p = suggestionCache.get(word);
  if (!p) {
    p = engine.call("suggest", { word });
    suggestionCache.set(word, p);
  }
  return p;
}

function snippet(text: string, issue: Issue): string {
  const a = Math.max(0, issue.start - 30);
  const b = Math.min(text.length, issue.end + 30);
  return (a > 0 ? "…" : "") + text.slice(a, b).replace(/\s+/g, " ") + (b < text.length ? "…" : "");
}

function setStatus(text: string): void {
  $("status").textContent = text;
}

// ------------------------------------------------------------------ checking
async function checkDocument(): Promise<void> {
  if (checking) {
    recheckQueued = true;
    return;
  }
  checking = true;
  setStatus(UI.checking);
  try {
    await Word.run(async (ctx) => {
      const paras = ctx.document.body.paragraphs;
      paras.load(has16 ? "items/text,items/uniqueLocalId" : "items/text");
      await ctx.sync();
      const texts = paras.items.map((p) => p.text);
      const results = await engine.call("checkMany", { texts });
      items = [];
      results.forEach((issues, i) => {
        for (const issue of issues) {
          items.push({ paraIndex: i, paraId: has16 ? paras.items[i]!.uniqueLocalId : undefined, issue, context: snippet(texts[i]!, issue) });
        }
      });
      render();
      if (has17 && isOn("annotate")) await annotate(ctx, paras.items, results);
    });
    setStatus(items.length ? UI.errors(items.length) : UI.noErrors);
  } catch (e) {
    setStatus(`Алдаа: ${String(e)}`);
    console.error(e);
  } finally {
    checking = false;
    if (recheckQueued) {
      recheckQueued = false;
      void checkDocument();
    }
  }
}

async function annotate(ctx: Word.RequestContext, paras: Word.Paragraph[], results: Issue[][]): Promise<void> {
  const changed: { p: Word.Paragraph; id: string; list: Item[] }[] = [];
  const seen = new Set<string>();
  paras.forEach((p, i) => {
    const id = p.uniqueLocalId;
    seen.add(id);
    const sig = results[i]!.map((x) => `${x.start}:${x.text}`).join("|");
    if (paraSignature.get(id) === sig) return;
    paraSignature.set(id, sig);
    changed.push({ p, id, list: items.filter((it) => it.paraId === id) });
  });
  // Paragraphs that disappeared: forget their bookkeeping.
  for (const id of [...paraSignature.keys()]) if (!seen.has(id)) paraSignature.delete(id);
  if (changed.length === 0) return;

  // Remove only annotations this add-in created in the changed paragraphs.
  for (const { id } of changed) {
    for (const annId of annotationsByPara.get(id) ?? []) {
      ctx.document.getAnnotationById(annId).delete();
      annotationItem.delete(annId);
    }
    annotationsByPara.delete(id);
  }
  await ctx.sync().catch(() => undefined); // already-removed annotations are fine

  const inserted: { id: string; list: Item[]; ids: OfficeExtension.ClientResult<string[]> }[] = [];
  for (const { p, id, list } of changed) {
    if (list.length === 0) continue;
    const critiques: Word.Critique[] = [];
    for (const it of list) {
      const c: Word.Critique = {
        colorScheme: Word.CritiqueColorScheme.red,
        start: it.issue.start,
        length: it.issue.end - it.issue.start,
      };
      if (has18) {
        c.popupOptions = {
          brandingTextResourceId: "MN.Brand",
          subtitleResourceId: "MN.Subtitle",
          titleResourceId: "MN.Title",
          suggestions: (await suggest(it.issue.word)).slice(0, 3), // Word shows at most 3
        };
      }
      critiques.push(c);
    }
    inserted.push({ id, list, ids: p.insertAnnotations({ critiques }) });
  }
  await ctx.sync();
  for (const { id, list, ids } of inserted) {
    annotationsByPara.set(id, ids.value);
    ids.value.forEach((annId, j) => annotationItem.set(annId, list[j]!));
  }
}

async function clearAnnotations(): Promise<void> {
  if (!has17) return;
  await Word.run(async (ctx) => {
    for (const annId of annotationItem.keys()) ctx.document.getAnnotationById(annId).delete();
    await ctx.sync().catch(() => undefined);
  });
  annotationItem.clear();
  annotationsByPara.clear();
  paraSignature.clear();
}

// ------------------------------------------------------------------ locating / editing
async function locate(ctx: Word.RequestContext, it: Item): Promise<Word.Range | null> {
  let p: Word.Paragraph;
  if (it.paraId && has16) {
    p = ctx.document.getParagraphByUniqueLocalId(it.paraId);
  } else {
    const paras = ctx.document.body.paragraphs;
    paras.load("items");
    await ctx.sync();
    const found = paras.items[it.paraIndex];
    if (!found) return null;
    p = found;
  }
  p.load("text");
  await ctx.sync();
  const { start, end, text } = it.issue;
  if (p.text.slice(start, end) !== text) return null; // document changed since the check
  const k = occurrenceIndex(p.text, text, start);
  if (k < 0) return null;
  const hits = p.search(text, { matchCase: true });
  hits.load("items");
  await ctx.sync();
  return hits.items[k] ?? null;
}

async function replace(it: Item, replacement: string): Promise<void> {
  await Word.run(async (ctx) => {
    const r = await locate(ctx, it);
    if (!r) {
      setStatus("Баримт өөрчлөгдсөн байна — дахин шалгаж байна…");
      return;
    }
    // Where is the user's caret relative to the word? Real Word (16.0.20527) moves a
    // caret that was inside the replaced word to the word's START; we want it after
    // the corrected word (same rule as the browser extension). A caret elsewhere is
    // left exactly where it is.
    let relation: OfficeExtension.ClientResult<Word.LocationRelation> | null = null;
    try {
      relation = r.compareLocationWith(ctx.document.getSelection());
      await ctx.sync();
    } catch {
      relation = null; // e.g. selection in another story (header, comment): just replace
    }
    // Replaces only the characters of the word; Word keeps the run's formatting.
    const fresh = r.insertText(replacement, Word.InsertLocation.replace);
    if (relation && CARET_TOUCHES_WORD.has(relation.value)) fresh.getRange(Word.RangeLocation.end).select();
    await ctx.sync();
  });
  await checkDocument();
}

/** Word-vs-selection relations meaning the caret is inside or touching the word. */
const CARET_TOUCHES_WORD = new Set<string>([
  "Equal", "Contains", "ContainsStart", "ContainsEnd", "AdjacentBefore", "AdjacentAfter", "OverlapsBefore", "OverlapsAfter",
]);

async function selectInDocument(it: Item): Promise<void> {
  // Only on explicit user request (clicking the word in the list).
  await Word.run(async (ctx) => {
    const r = await locate(ctx, it);
    if (r) {
      r.select();
      await ctx.sync();
    }
  });
}

async function ignore(word: string): Promise<void> {
  await engine.call("ignore", { word });
  await checkDocument();
}

async function addWord(word: string): Promise<void> {
  personal.save([...personal.load(), word]);
  await engine.call("addWord", { word });
  await checkDocument();
}

// ------------------------------------------------------------------ UI
function render(): void {
  const list = $("issues");
  list.replaceChildren();
  for (const it of items) {
    const sugg = el("div", { className: "suggestions" }, UI.checking);
    const word = el("button", { className: "word", title: "Баримтаас олох (select in document)", type: "button" }, it.issue.text);
    word.addEventListener("click", () => void selectInDocument(it));
    const ignoreBtn = el("button", { className: "secondary", type: "button" }, UI.ignore);
    ignoreBtn.addEventListener("click", () => void ignore(it.issue.word));
    const addBtn = el("button", { className: "secondary", type: "button" }, UI.add);
    addBtn.addEventListener("click", () => void addWord(it.issue.word));
    list.append(
      el("li", {}, word, el("div", { className: "context" }, it.context), sugg, el("div", { className: "actions" }, ignoreBtn, addBtn)),
    );
    void suggest(it.issue.word).then((s) => {
      sugg.replaceChildren(
        ...(s.length
          ? s.map((x) => {
              const b = el("button", { className: "suggestion", type: "button" }, x);
              b.addEventListener("click", () => void replace(it, x));
              return b;
            })
          : [el("span", { className: "none" }, UI.noSuggestions)]),
      );
    });
  }
}

function scheduleRecheck(): void {
  if (!isOn("live")) return;
  clearTimeout(changeTimer);
  changeTimer = window.setTimeout(() => void checkDocument(), 800);
}

async function onPopupAction(args: Word.AnnotationPopupActionEventArgs): Promise<void> {
  const it = annotationItem.get(args.id);
  if (!it) return;
  if (args.action === "Accept" && args.critiqueSuggestion) {
    // Whether Word applies the suggestion itself is not documented; apply it
    // only if the original word is still in place (idempotent either way).
    await Word.run(async (ctx) => {
      const ann = ctx.document.getAnnotationById(args.id);
      const r = ann.critiqueAnnotation.range;
      r.load("text");
      await ctx.sync();
      if (r.text === it.issue.text) {
        r.insertText(args.critiqueSuggestion, Word.InsertLocation.replace);
        await ctx.sync();
      }
    }).catch((e) => console.warn("[mn-spell] accept", e));
  } else if (args.action === "Reject") {
    await engine.call("ignore", { word: it.issue.word });
  }
  scheduleRecheck();
}

Office.onReady(async (info) => {
  if (info.host !== Office.HostType.Word) {
    setStatus("Энэ хуудсыг Word дотор нээнэ үү.");
    return;
  }
  const req = Office.context.requirements;
  has16 = req.isSetSupported("WordApi", "1.6");
  has17 = req.isSetSupported("WordApi", "1.7");
  has18 = req.isSetSupported("WordApi", "1.8");
  $("caps").textContent = `WordApi: 1.6 ${has16 ? "✓" : "✗"} · 1.7 ${has17 ? "✓" : "✗"} · 1.8 ${has18 ? "✓" : "✗"}`;
  $<HTMLInputElement>("live").disabled = !has16;
  $<HTMLInputElement>("live").checked = has16;
  $<HTMLInputElement>("annotate").disabled = !has17;
  $<HTMLInputElement>("annotate").checked = has17;

  $("recheck").addEventListener("click", () => void checkDocument());
  $("annotate").addEventListener("change", () => {
    if (isOn("annotate")) {
      paraSignature.clear();
      void checkDocument();
    } else void clearAnnotations();
  });

  setStatus(UI.loadingEngine);
  await engine.call("setPersonalWords", { words: personal.load() });
  await checkDocument();

  if (has16) {
    await Word.run(async (ctx) => {
      ctx.document.onParagraphChanged.add(async () => scheduleRecheck());
      ctx.document.onParagraphAdded.add(async () => scheduleRecheck());
      ctx.document.onParagraphDeleted.add(async () => scheduleRecheck());
      if (has18) ctx.document.onAnnotationPopupAction.add(onPopupAction);
      await ctx.sync();
    });
  }
});

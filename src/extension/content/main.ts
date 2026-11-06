/**
 * Content script: finds the focused editable field, asks the extension's local
 * engine to check its text, draws underlines, and applies a correction only
 * when the user picks one from the suggestion card.
 *
 *  - Rich editors (contenteditable: Gmail, Outlook on the web, most CMSs):
 *    CSS Custom Highlight API. No DOM mutation, so formatting is untouched.
 *  - <textarea>/<input type=text|search>: transparent mirror overlay.
 *  - Replacements go through execCommand("insertText"), which fires the
 *    editor's own beforeinput/input events and keeps native undo working.
 */
import type { Issue } from "../../core/session.ts";
import {
  DEFAULT_SETTINGS, IGNORE_SPELLCHECK_ATTR_HOSTS, SPELLCHECK_ATTR_OVERRIDES, STORAGE_KEYS, send, type Settings,
} from "../messages.ts";
import { Card } from "./card.ts";
import { resolveTarget, type TargetPolicy, type TextControl } from "./editable.ts";
import LAYER_CSS from "./layer.css";
import { MirrorOverlay } from "./mirror.ts";
import { buildTextMap, offsetOf, rangeFor } from "./textmap.ts";

const HIGHLIGHT_NAME = "mn-spell-error";
const DEBOUNCE_MS = 350;
const MAX_CHARS = 200_000; // don't ship enormous documents across processes on every keystroke

interface Hit {
  issue: Issue;
  rect: DOMRect;
}

interface Controller {
  readonly el: HTMLElement;
  check(): Promise<void>;
  issueAtCaret(): Hit | null;
  apply(issue: Issue, replacement: string): void;
  destroy(): void;
}

// ---------------------------------------------------------------- state
let settings: Settings = DEFAULT_SETTINGS;
let running = false;
let layer: ShadowRoot | null = null;
let layerHost: HTMLElement | null = null;
let mirrors: HTMLDivElement | null = null;
let card: Card | null = null;
let active: Controller | null = null;
let engineReady: Promise<unknown> | null = null;
const controllers = new Map<HTMLElement, Controller>();
const timers = new Map<Controller, number>();
/** "Ignore all" applies to this page only and is never persisted. */
const ignored = new Set<string>();
const rangesBy = new Map<Controller, Range[]>();

const policy = (): TargetPolicy => ({
  respectSpellcheckFalse: !IGNORE_SPELLCHECK_ATTR_HOSTS.includes(location.hostname),
  spellcheckFalseOverride: SPELLCHECK_ATTR_OVERRIDES[location.hostname],
});

function ensureEngine(): Promise<unknown> {
  engineReady ??= send({ target: "sw", type: "ensureEngine" }).catch((e) => {
    engineReady = null;
    throw e;
  });
  return engineReady;
}

async function checkText(text: string): Promise<Issue[]> {
  if (!text.trim() || text.length > MAX_CHARS) return [];
  await ensureEngine();
  const issues = await send<Issue[]>({ target: "engine", method: "check", params: { text } });
  return issues.filter((i) => !ignored.has(i.word));
}

// ---------------------------------------------------------------- highlights
function paint(): void {
  if (typeof CSS === "undefined" || !("highlights" in CSS)) return;
  const all = [...rangesBy.values()].flat();
  if (all.length === 0) CSS.highlights.delete(HIGHLIGHT_NAME);
  else CSS.highlights.set(HIGHLIGHT_NAME, new Highlight(...all));
}

// ---------------------------------------------------------------- rich editors
class RichController implements Controller {
  readonly el: HTMLElement;
  private items: { issue: Issue; range: Range }[] = [];
  private version = 0;

  constructor(el: HTMLElement) {
    this.el = el;
  }

  async check(): Promise<void> {
    const v = ++this.version;
    const map = buildTextMap(this.el);
    const issues = await checkText(map.text);
    if (v !== this.version) return; // a newer check superseded this one
    this.items = [];
    for (const issue of issues) {
      const range = rangeFor(map, issue.start, issue.end);
      // Text may have changed while the engine worked; drop stale spans.
      if (range && range.toString() === issue.text) this.items.push({ issue, range });
    }
    rangesBy.set(this, this.items.map((x) => x.range));
    paint();
  }

  issueAtCaret(): Hit | null {
    const sel = getSelection();
    if (!sel || sel.rangeCount === 0 || !sel.isCollapsed) return null;
    const caret = sel.getRangeAt(0);
    if (!this.el.contains(caret.startContainer)) return null;
    for (const { issue, range } of this.items) {
      try {
        if (range.comparePoint(caret.startContainer, caret.startOffset) === 0 && range.toString() === issue.text) {
          return { issue, rect: range.getBoundingClientRect() };
        }
      } catch {
        /* range detached from the document */
      }
    }
    return null;
  }

  apply(issue: Issue, replacement: string): void {
    const item = this.items.find((x) => x.issue === issue);
    if (!item || item.range.toString() !== issue.text) {
      void this.check();
      return;
    }
    const sel = getSelection();
    if (!sel) return;
    // Remember the caret as a text offset so it can be restored afterwards.
    const before = buildTextMap(this.el);
    const caretRange = sel.rangeCount ? sel.getRangeAt(0) : null;
    const caret = caretRange ? offsetOf(before, caretRange.endContainer, caretRange.endOffset) : -1;
    const wordStart = offsetOf(before, item.range.startContainer, item.range.startOffset);
    const wordEnd = wordStart + issue.text.length;

    this.items = this.items.filter((x) => x !== item);
    rangesBy.set(this, this.items.map((x) => x.range));
    paint();
    sel.removeAllRanges();
    sel.addRange(item.range.cloneRange());
    const ok = document.execCommand("insertText", false, replacement);
    if (!ok) {
      const r = item.range.cloneRange();
      r.deleteContents();
      r.insertNode(document.createTextNode(replacement));
      this.el.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertReplacementText", data: replacement }));
    }

    // Caret outside the corrected word goes back where it was (shifted by the
    // length change); a caret inside the word ends up after the new word.
    if (caret >= 0 && wordStart >= 0 && (caret < wordStart || caret > wordEnd)) {
      const target = caret > wordEnd ? caret + replacement.length - issue.text.length : caret;
      const after = buildTextMap(this.el);
      const r = rangeFor(after, target, target);
      if (r) {
        sel.removeAllRanges();
        sel.addRange(r);
      }
    }
    void this.check();
  }

  destroy(): void {
    this.version++;
    rangesBy.delete(this);
    paint();
  }
}

// ---------------------------------------------------------------- textarea / input
class ControlController implements Controller {
  readonly el: TextControl;
  private readonly overlay: MirrorOverlay;
  private issues: Issue[] = [];
  private version = 0;

  constructor(el: TextControl, container: HTMLElement) {
    this.el = el;
    this.overlay = new MirrorOverlay(el, container);
  }

  async check(): Promise<void> {
    const v = ++this.version;
    const text = this.el.value;
    const issues = await checkText(text);
    if (v !== this.version || this.el.value !== text) return;
    this.issues = issues;
    this.overlay.setSpans(issues);
  }

  issueAtCaret(): Hit | null {
    const p = this.el.selectionStart;
    if (p === null || p !== this.el.selectionEnd) return null;
    const issue = this.issues.find((i) => p >= i.start && p <= i.end);
    if (!issue) return null;
    const rect = this.overlay.rectFor(issue);
    return rect ? { issue, rect } : null;
  }

  apply(issue: Issue, replacement: string): void {
    const el = this.el;
    const { start, end } = issue;
    const value = el.value;
    if (value.slice(start, end) !== issue.text) {
      void this.check();
      return;
    }
    this.issues = this.issues.filter((i) => i !== issue);
    const selStart = el.selectionStart ?? end;
    const selEnd = el.selectionEnd ?? end;
    const expected = value.slice(0, start) + replacement + value.slice(end);
    el.focus();
    el.setSelectionRange(start, end);
    const ok = document.execCommand("insertText", false, replacement);
    if (!ok || el.value !== expected) {
      if (el.value !== value) el.value = value; // undo a partial edit before falling back
      el.setRangeText(replacement, start, end, "end");
      el.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertReplacementText", data: replacement }));
    }
    const delta = replacement.length - (end - start);
    // Same rule as rich editors: a caret touching or inside the word ends up
    // after the corrected word; a caret elsewhere keeps its place (shifted).
    const fix = (p: number) => (p < start ? p : p > end ? p + delta : start + replacement.length);
    el.setSelectionRange(fix(selStart), fix(selEnd));
    void this.check();
  }

  destroy(): void {
    this.version++;
    this.overlay.destroy();
  }
}

// ---------------------------------------------------------------- orchestration
function deepActiveElement(): Element | null {
  let el = document.activeElement;
  while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
  return el;
}

function schedule(c: Controller, delay: number): void {
  clearTimeout(timers.get(c));
  timers.set(
    c,
    window.setTimeout(() => {
      timers.delete(c);
      c.check().catch((e) => console.debug("[mn-spell] check failed:", e));
    }, delay),
  );
}

function prune(): void {
  for (const [el, c] of controllers) {
    if (!el.isConnected) {
      c.destroy();
      controllers.delete(el);
      if (active === c) active = null;
    }
  }
}

function onFocusIn(): void {
  if (!running) return;
  prune();
  const t = resolveTarget(deepActiveElement(), policy());
  if (!t) return;
  let c = controllers.get(t.el);
  if (!c) {
    c = t.kind === "rich" ? new RichController(t.el) : new ControlController(t.el, mirrors!);
    controllers.set(t.el, c);
  }
  active = c;
  schedule(c, 0);
}

function onInput(e: Event): void {
  if (!running || !active) return;
  const target = e.composedPath()[0];
  if (target instanceof Node && (active.el === target || active.el.contains(target))) {
    card?.hide();
    schedule(active, DEBOUNCE_MS);
  }
}

const NAV_KEYS = new Set(["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"]);

function onCaretMaybeMoved(e: Event): void {
  if (!running || !active || !card) return;
  if (e instanceof KeyboardEvent && !NAV_KEYS.has(e.key)) return;
  // Clicks on our own card must not re-evaluate the caret.
  if (layerHost && e.composedPath().includes(layerHost)) return;
  const c = active;
  // Selection is updated after the event; read it on the next task.
  setTimeout(() => {
    const hit = c.issueAtCaret();
    if (!hit) {
      card!.hide();
      return;
    }
    const word = hit.issue.word;
    const suggestions = ensureEngine().then(() =>
      send<string[]>({ target: "engine", method: "suggest", params: { word } }),
    );
    card!.show(hit.rect, hit.issue.text, suggestions, {
      replace: (s) => c.apply(hit.issue, s),
      ignore: () => {
        ignored.add(word);
        recheckAll();
      },
      addToDictionary: () => {
        send({ target: "sw", type: "addWord", word }).then(recheckAll, (err) => console.debug("[mn-spell]", err));
      },
    });
  }, 0);
}

function recheckAll(): void {
  for (const c of controllers.values()) schedule(c, 0);
}

function createLayer(): void {
  const host = document.createElement("mn-spell-layer");
  layerHost = host;
  host.style.cssText =
    "all:initial;position:fixed;top:0;left:0;width:0;height:0;overflow:visible;z-index:2147483647;pointer-events:none;";
  layer = host.attachShadow({ mode: "open" });
  const style = document.createElement("style");
  style.textContent = LAYER_CSS;
  mirrors = document.createElement("div");
  layer.append(style, mirrors);
  card = new Card(layer);
  document.documentElement.append(host);
}

function onMouseDown(e: MouseEvent): void {
  if (card?.visible && !card.contains(e.composedPath()[0] ?? null)) card.hide();
}

function start(): void {
  if (running) return;
  running = true;
  if (!layer) createLayer();
  document.addEventListener("focusin", onFocusIn, true);
  document.addEventListener("input", onInput, true);
  document.addEventListener("click", onCaretMaybeMoved, true);
  document.addEventListener("keyup", onCaretMaybeMoved, true);
  document.addEventListener("mousedown", onMouseDown, true);
  window.addEventListener("scroll", () => card?.hide(), { passive: true, capture: true });
  onFocusIn();
}

function stop(): void {
  running = false;
  document.removeEventListener("focusin", onFocusIn, true);
  document.removeEventListener("input", onInput, true);
  document.removeEventListener("click", onCaretMaybeMoved, true);
  document.removeEventListener("keyup", onCaretMaybeMoved, true);
  document.removeEventListener("mousedown", onMouseDown, true);
  card?.hide();
  for (const c of controllers.values()) c.destroy();
  controllers.clear();
  rangesBy.clear();
  paint();
  active = null;
}

function applySettings(next: Settings): void {
  settings = { ...DEFAULT_SETTINGS, ...next };
  const on = settings.enabled && !settings.disabledSites.includes(location.hostname);
  if (on) start();
  else stop();
}

chrome.storage.local.get(STORAGE_KEYS.settings).then((r) => applySettings(r[STORAGE_KEYS.settings] as Settings));
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes[STORAGE_KEYS.settings]) {
    applySettings(changes[STORAGE_KEYS.settings]!.newValue as Settings);
  }
});

/**
 * Shared task-pane helpers for the Word and Outlook add-ins.
 */
import { RpcClient } from "../core/protocol.ts";

/** Start the engine worker (one per task pane). */
export function startEngine(): RpcClient {
  const worker = new Worker(new URL("../engine/worker.js", location.href), { type: "module" });
  const client = new RpcClient((m) => worker.postMessage(m));
  worker.onmessage = (e) => client.receive(e.data);
  worker.onerror = (e) => console.error("[mn-spell] engine worker error", e.message);
  return client;
}

const PERSONAL_KEY = "mn-spell.personalWords";

/**
 * Personal dictionary, stored in the task pane origin's localStorage (this
 * device only). Office documents that browser storage can be cleared, so the
 * list is a convenience, not a guarantee; it holds only words the user added.
 */
export const personal = {
  load(): string[] {
    try {
      const v = JSON.parse(localStorage.getItem(PERSONAL_KEY) ?? "[]");
      return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
    } catch {
      return [];
    }
  },
  save(words: string[]): void {
    try {
      localStorage.setItem(PERSONAL_KEY, JSON.stringify([...new Set(words)].sort()));
    } catch {
      /* storage unavailable: words stay for this session only */
    }
  },
};

export const UI = {
  checking: "Шалгаж байна…",
  noErrors: "Алдаа олдсонгүй.",
  errors: (n: number) => `${n} алдаа олдлоо`,
  ignore: "Алгасах",
  add: "Толинд нэмэх",
  noSuggestions: "Санал болгох үг алга",
  loadingEngine: "Толь ачаалж байна…",
};

/** Escape for safe insertion with textContent-free templating (we use DOM APIs, kept for completeness). */
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> & { className?: string } = {},
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  Object.assign(e, props);
  e.append(...children);
  return e;
}

/**
 * Index of the occurrence of `needle` (counting non-overlapping matches from
 * the start, the way Word's search reports them) that begins at `start`, or -1.
 */
export function occurrenceIndex(haystack: string, needle: string, start: number): number {
  let k = 0;
  let pos = 0;
  while (pos <= haystack.length) {
    const i = haystack.indexOf(needle, pos);
    if (i < 0 || i > start) return -1;
    if (i === start) return k;
    k++;
    pos = i + needle.length;
  }
  return -1;
}

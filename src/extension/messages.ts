/**
 * Messages exchanged inside the extension. All traffic stays within the
 * extension's own processes (content script <-> service worker <-> offscreen
 * document). There is no network transport anywhere in the extension.
 */
import type { Request } from "../core/protocol.ts";

/** Handled by the engine host (offscreen document in Chrome/Edge). */
export type EngineMessage = { target: "engine" } & Request;

/** Handled by the service worker. */
export type WorkerMessage =
  | { target: "sw"; type: "ensureEngine" }
  | { target: "sw"; type: "addWord"; word: string }
  | { target: "sw"; type: "removeWord"; word: string }
  | { target: "sw"; type: "getPersonalWords" };

export type Reply<T = unknown> = { ok: true; result: T } | { ok: false; error: string };

export interface Settings {
  enabled: boolean;
  /** Hostnames where checking is switched off by the user. */
  disabledSites: string[];
  ignoreUppercase: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  enabled: true,
  disabledSites: [],
  ignoreUppercase: true,
};

export const STORAGE_KEYS = {
  settings: "settings",
  personalWords: "personalWords",
} as const;

/**
 * Hosts whose compose editors set spellcheck="false" to hide the browser
 * checker in favour of their own proofing (which has no Mongolian). On these we
 * check rich editors regardless of that attribute. UNVERIFIED for Outlook on the
 * web — see docs/TEST_REPORT.md.
 */
export const IGNORE_SPELLCHECK_ATTR_HOSTS = [
  "outlook.office.com",
  "outlook.office365.com",
  "outlook.live.com",
  "outlook.cloud.microsoft",
];

/**
 * Hosts where only specific editors (CSS selector) get spellcheck="false"
 * ignored. Gmail marks its compose and reply body spellcheck="false" for its
 * own checker; verified in real Gmail 2026-11-06:
 * <div role="textbox" aria-label="Message Body" g_editable="true" contenteditable="true" spellcheck="false">.
 * Other spellcheck="false" fields on Gmail stay excluded.
 */
export const SPELLCHECK_ATTR_OVERRIDES: Record<string, string> = {
  "mail.google.com": '[g_editable="true"]',
};

export async function send<T>(msg: EngineMessage | WorkerMessage): Promise<T> {
  const reply = (await chrome.runtime.sendMessage(msg)) as Reply<T> | undefined;
  if (!reply) throw new Error("no response from extension");
  if (!reply.ok) throw new Error(reply.error);
  return reply.result;
}

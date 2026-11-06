/**
 * Service worker (Chrome/Edge MV3).
 *
 * Owns persistent state (settings, personal dictionary in chrome.storage.local)
 * and makes sure the offscreen document that hosts the engine exists. The
 * engine is NOT loaded here: MV3 service workers are stopped after ~30 s idle,
 * which would force re-loading the 18 MB dictionary repeatedly.
 */
import {
  DEFAULT_SETTINGS, STORAGE_KEYS, type Reply, type Settings, type WorkerMessage,
} from "./messages.ts";

const OFFSCREEN_PATH = "offscreen.html";
let creating: Promise<void> | null = null;

async function hasOffscreen(): Promise<boolean> {
  const url = chrome.runtime.getURL(OFFSCREEN_PATH);
  const contexts = await chrome.runtime.getContexts({
    contextTypes: [chrome.runtime.ContextType.OFFSCREEN_DOCUMENT],
    documentUrls: [url],
  });
  return contexts.length > 0;
}

async function engineCall(method: string, params: unknown): Promise<unknown> {
  const reply = (await chrome.runtime.sendMessage({ target: "engine", method, params })) as Reply | undefined;
  if (!reply) throw new Error("engine did not respond");
  if (!reply.ok) throw new Error(reply.error);
  return reply.result;
}

async function ensureEngine(): Promise<void> {
  if (await hasOffscreen()) return;
  creating ??= (async () => {
    await chrome.offscreen.createDocument({
      url: OFFSCREEN_PATH,
      reasons: [chrome.offscreen.Reason.WORKERS],
      justification: "Runs the Mongolian spellcheck engine (Hunspell compiled to WebAssembly) locally, so text never leaves the device.",
    });
    // Push persisted state into the fresh engine. These calls also wait for
    // the dictionary to finish loading.
    const { personalWords = [], settings } = await chrome.storage.local.get([
      STORAGE_KEYS.personalWords,
      STORAGE_KEYS.settings,
    ]);
    const s: Settings = { ...DEFAULT_SETTINGS, ...(settings as Partial<Settings> | undefined) };
    await engineCall("configure", { ignoreUppercase: s.ignoreUppercase });
    await engineCall("setPersonalWords", { words: personalWords });
  })().finally(() => {
    creating = null;
  });
  await creating;
}

async function personalWords(): Promise<string[]> {
  const r = await chrome.storage.local.get(STORAGE_KEYS.personalWords);
  return (r[STORAGE_KEYS.personalWords] as string[] | undefined) ?? [];
}

async function setPersonalWords(words: string[]): Promise<void> {
  const unique = [...new Set(words)].sort();
  await chrome.storage.local.set({ [STORAGE_KEYS.personalWords]: unique });
  if (await hasOffscreen()) await engineCall("setPersonalWords", { words: unique });
}

async function handle(msg: WorkerMessage): Promise<unknown> {
  switch (msg.type) {
    case "ensureEngine":
      await ensureEngine();
      return true;
    case "addWord":
      await setPersonalWords([...(await personalWords()), msg.word]);
      return true;
    case "removeWord":
      await setPersonalWords((await personalWords()).filter((w) => w !== msg.word));
      return true;
    case "getPersonalWords":
      return personalWords();
  }
}

chrome.runtime.onMessage.addListener((msg: unknown, _sender, sendResponse) => {
  const m = msg as { target?: string };
  if (m?.target !== "sw") return false; // engine messages are answered by the offscreen document
  handle(msg as WorkerMessage).then(
    (result) => sendResponse({ ok: true, result } satisfies Reply),
    (e: unknown) => sendResponse({ ok: false, error: String(e) } satisfies Reply),
  );
  return true;
});

chrome.storage.onChanged.addListener(async (changes, area) => {
  if (area !== "local" || !changes[STORAGE_KEYS.settings]) return;
  const s: Settings = { ...DEFAULT_SETTINGS, ...(changes[STORAGE_KEYS.settings]!.newValue as Partial<Settings>) };
  if (await hasOffscreen()) await engineCall("configure", { ignoreUppercase: s.ignoreUppercase });
});

chrome.runtime.onInstalled.addListener(async () => {
  const r = await chrome.storage.local.get(STORAGE_KEYS.settings);
  if (!r[STORAGE_KEYS.settings]) await chrome.storage.local.set({ [STORAGE_KEYS.settings]: DEFAULT_SETTINGS });
});

import { DEFAULT_SETTINGS, STORAGE_KEYS, send, type Settings } from "./messages.ts";

const ALL_SITES = ["https://*/*", "http://*/*"];
const ALL_SITES_SCRIPT_ID = "mn-spell-all-sites";
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

async function getSettings(): Promise<Settings> {
  const r = await chrome.storage.local.get(STORAGE_KEYS.settings);
  return { ...DEFAULT_SETTINGS, ...(r[STORAGE_KEYS.settings] as Partial<Settings> | undefined) };
}

async function saveSettings(patch: Partial<Settings>): Promise<void> {
  await chrome.storage.local.set({ [STORAGE_KEYS.settings]: { ...(await getSettings()), ...patch } });
}

async function currentHost(): Promise<string | null> {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    // tab.url is only visible for sites we already have access to; that's fine.
    return tab?.url ? new URL(tab.url).hostname || null : null;
  } catch {
    return null;
  }
}

async function renderSettings(): Promise<void> {
  const s = await getSettings();
  $<HTMLInputElement>("enabled").checked = s.enabled;
  $<HTMLInputElement>("ignoreUppercase").checked = s.ignoreUppercase;
  const host = await currentHost();
  if (host && location.search !== "?tab") {
    $("siteRow").hidden = false;
    $("siteName").textContent = host;
    $<HTMLInputElement>("siteEnabled").checked = !s.disabledSites.includes(host);
  }
  const granted = await chrome.permissions.contains({ origins: ALL_SITES });
  $("allSites").hidden = granted;
  $("revokeAll").hidden = !granted;
  $("allSitesStatus").textContent = granted ? "Бүх сайтад идэвхтэй. (Enabled on all websites.)" : "";
}

async function renderWords(): Promise<void> {
  const words = await send<string[]>({ target: "sw", type: "getPersonalWords" });
  const ul = $("words");
  ul.replaceChildren(
    ...words.map((w) => {
      const li = document.createElement("li");
      const span = document.createElement("span");
      span.textContent = w;
      const del = document.createElement("button");
      del.type = "button";
      del.textContent = "Устгах";
      del.title = "Remove";
      del.addEventListener("click", async () => {
        await send({ target: "sw", type: "removeWord", word: w });
        await renderWords();
      });
      li.append(span, del);
      return li;
    }),
  );
  $("emptyWords").hidden = words.length > 0;
}

$("enabled").addEventListener("change", (e) => saveSettings({ enabled: (e.target as HTMLInputElement).checked }));
$("ignoreUppercase").addEventListener("change", (e) =>
  saveSettings({ ignoreUppercase: (e.target as HTMLInputElement).checked }),
);
$("siteEnabled").addEventListener("change", async (e) => {
  const host = $("siteName").textContent ?? "";
  const s = await getSettings();
  const on = (e.target as HTMLInputElement).checked;
  const disabledSites = on ? s.disabledSites.filter((h) => h !== host) : [...new Set([...s.disabledSites, host])];
  await saveSettings({ disabledSites });
});

$("allSites").addEventListener("click", async () => {
  // Must be called from a user gesture; the browser shows its own consent prompt.
  const granted = await chrome.permissions.request({ origins: ALL_SITES });
  if (granted) {
    const existing = await chrome.scripting.getRegisteredContentScripts({ ids: [ALL_SITES_SCRIPT_ID] });
    if (existing.length === 0) {
      await chrome.scripting.registerContentScripts([
        {
          id: ALL_SITES_SCRIPT_ID,
          matches: ALL_SITES,
          excludeMatches: chrome.runtime.getManifest().content_scripts?.[0]?.matches ?? [],
          js: ["content.js"],
          css: ["content.css"],
          allFrames: true,
          runAt: "document_idle",
          persistAcrossSessions: true,
        },
      ]);
    }
  }
  await renderSettings();
});

$("revokeAll").addEventListener("click", async () => {
  await chrome.scripting.unregisterContentScripts({ ids: [ALL_SITES_SCRIPT_ID] }).catch(() => {});
  await chrome.permissions.remove({ origins: ALL_SITES });
  await renderSettings();
});

$("addForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const input = $<HTMLInputElement>("newWord");
  const word = input.value.trim();
  if (!word || /\s/.test(word)) return;
  await send({ target: "sw", type: "addWord", word });
  input.value = "";
  await renderWords();
});

void renderSettings();
void renderWords();

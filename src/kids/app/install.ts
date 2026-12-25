/** Web app only: an offline copy (sw.js) and, where the browser offers it, a "save to phone" button. */
type InstallPrompt = Event & { prompt(): Promise<unknown> };

/** Inside the Android app its WebView adds MnKidsApp to the user agent. */
export const inApp = /MnKidsApp/.test(navigator.userAgent) || new URLSearchParams(location.search).has("app");

export function setUpInstall(): void {
  let waiting: InstallPrompt | null = null;
  const show = (on: boolean) => document.documentElement.classList.toggle("can-install", on);
  if (inApp) document.documentElement.classList.add("app");
  // Published previews and file:// have no manifest or worker: ask for them only on a normal web site
  else if (/^https?:$/.test(location.protocol) && !document.documentElement.hasAttribute("data-preview")) {
    // Linked here, not in the HTML: from file:// the browser refuses to load it and logs errors
    const link = document.createElement("link");
    Object.assign(link, { rel: "manifest", href: "manifest.webmanifest" });
    document.head.append(link);
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => { /* the page still works online */ });
  }
  addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); waiting = e as InstallPrompt; show(true); });
  addEventListener("appinstalled", () => { waiting = null; show(false); });
  document.addEventListener("click", (e) => {
    if (!waiting || !(e.target as Element).closest(".install")) return;
    void waiting.prompt();
    waiting = null;
    show(false);
  });
}

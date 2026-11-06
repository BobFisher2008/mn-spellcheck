/**
 * Suggestion card shown when the caret enters an underlined word.
 * Lives in the extension's shadow root; buttons use mousedown.preventDefault so
 * the editor keeps focus and its selection while the user picks an action.
 */

export interface CardActions {
  replace(word: string): void;
  ignore(): void;
  addToDictionary(): void;
}

export const STRINGS = {
  noSuggestions: "Санал болгох үг олдсонгүй",
  ignore: "Алгасах",
  ignoreTitle: "Ignore all occurrences on this page",
  add: "Толинд нэмэх",
  addTitle: "Add to personal dictionary",
  loading: "…",
};

export class Card {
  private readonly root: ShadowRoot;
  private el: HTMLDivElement | null = null;
  private onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape") this.hide();
  };

  constructor(root: ShadowRoot) {
    this.root = root;
  }

  get visible(): boolean {
    return this.el !== null;
  }

  show(anchor: DOMRect, word: string, suggestions: Promise<string[]>, actions: CardActions): void {
    this.hide();
    const card = document.createElement("div");
    card.className = "card";
    card.setAttribute("role", "dialog");
    card.setAttribute("aria-label", `Үгийн алдаа: ${word}`);
    const list = document.createElement("div");
    list.className = "suggestions";
    list.textContent = STRINGS.loading;
    card.append(list);

    const actionsRow = document.createElement("div");
    actionsRow.className = "actions";
    actionsRow.append(
      this.button(STRINGS.ignore, STRINGS.ignoreTitle, "secondary", () => actions.ignore()),
      this.button(STRINGS.add, STRINGS.addTitle, "secondary", () => actions.addToDictionary()),
    );
    card.append(actionsRow);
    this.root.append(card);
    this.el = card;
    this.place(anchor);
    document.addEventListener("keydown", this.onKey, true);

    suggestions.then(
      (items) => {
        if (this.el !== card) return;
        list.replaceChildren();
        if (items.length === 0) {
          const none = document.createElement("div");
          none.className = "none";
          none.textContent = STRINGS.noSuggestions;
          list.append(none);
        }
        for (const s of items) list.append(this.button(s, "", "suggestion", () => actions.replace(s)));
        this.place(anchor);
      },
      () => {
        if (this.el === card) list.textContent = STRINGS.noSuggestions;
      },
    );
  }

  hide(): void {
    this.el?.remove();
    this.el = null;
    document.removeEventListener("keydown", this.onKey, true);
  }

  contains(target: EventTarget | null): boolean {
    return !!this.el && target instanceof Node && this.el.contains(target);
  }

  private button(label: string, title: string, cls: string, run: () => void): HTMLButtonElement {
    const b = document.createElement("button");
    b.type = "button";
    b.className = cls;
    b.textContent = label;
    if (title) b.title = title;
    // Keep focus/selection in the editor.
    b.addEventListener("mousedown", (e) => e.preventDefault());
    b.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.hide();
      run();
    });
    return b;
  }

  private place(anchor: DOMRect): void {
    const el = this.el;
    if (!el) return;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    let left = Math.min(anchor.left, window.innerWidth - w - 8);
    let top = anchor.bottom + 4;
    if (top + h > window.innerHeight - 8) top = Math.max(8, anchor.top - h - 4);
    left = Math.max(8, left);
    el.style.left = `${left}px`;
    el.style.top = `${top}px`;
  }
}

/** Small helpers for building the page without a framework. */
export const h = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", html = ""): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html) e.innerHTML = html; // only ever the app's own markup: no typed or loaded text reaches it
  return e;
};
/**
 * Browsers drop the click when a finger slides a little or taps just after a scribble, which is how
 * small children tap. So a touch acts when the finger lifts inside the button, and the click that may
 * follow is swallowed: by then another button can be under the finger.
 */
let handled = -1e4;
addEventListener("click", (e) => {
  if (!(e as MouseEvent).detail || !e.isTrusted || performance.now() - handled > 500) return; // a key press, or a real click
  handled = -1e4;
  e.stopPropagation();
  e.preventDefault();
}, true);
const touched = () => { handled = performance.now(); };

export const button = (cls: string, html: string, label: string, onClick: () => void): HTMLButtonElement => {
  const b = h("button", cls, html);
  b.type = "button";
  b.setAttribute("aria-label", label);
  b.addEventListener("click", onClick);
  let down = -1;
  b.addEventListener("pointerdown", (e) => { down = e.pointerType === "mouse" ? -1 : e.pointerId; });
  b.addEventListener("pointercancel", () => { down = -1; });
  b.addEventListener("pointerup", (e) => {
    if (e.pointerId !== down || b.disabled) return;
    down = -1;
    const r = b.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) return;
    touched();
    onClick();
  });
  return b;
};
export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
export const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
export const cap = (w: string) => w[0]!.toUpperCase() + w.slice(1);

export function replay(el: Element, cls: string) {
  el.classList.remove(cls);
  void (el as HTMLElement).offsetWidth;
  el.classList.add(cls);
}

/**
 * Drag with finger, pen or mouse, or simply tap: small hands often tap where adults drag, so both
 * work everywhere. `drop` returns true when the piece is accepted; otherwise it glides back.
 */
export function draggable(el: HTMLElement, o: { targets: () => HTMLElement[]; drop: (t: HTMLElement) => boolean; tap: () => void }) {
  let start: { x: number; y: number; id: number } | null = null, moved = false;
  const home = () => { el.style.transition = "transform .25s"; el.style.transform = ""; el.classList.remove("dragging"); };
  el.style.touchAction = "none";
  el.addEventListener("pointerdown", (e) => {
    if ((el as HTMLButtonElement).disabled || start) return;
    start = { x: e.clientX, y: e.clientY, id: e.pointerId };
    moved = false;
    el.setPointerCapture(e.pointerId);
  });
  el.addEventListener("pointermove", (e) => {
    if (!start || e.pointerId !== start.id) return;
    const dx = e.clientX - start.x, dy = e.clientY - start.y;
    if (!moved && Math.hypot(dx, dy) < 10) return;
    moved = true;
    el.classList.add("dragging");
    el.style.transition = "none";
    el.style.transform = `translate(${dx}px, ${dy}px) scale(1.08)`;
  });
  const end = (e: PointerEvent) => {
    if (!start || e.pointerId !== start.id) return;
    start = null;
    if (!moved) { if (e.type === "pointerup") { touched(); o.tap(); } return; }
    const near = o.targets().map((t) => {
      const b = t.getBoundingClientRect();
      return { t, d: Math.hypot(e.clientX - (b.x + b.width / 2), e.clientY - (b.y + b.height / 2)), r: Math.max(b.width, b.height) * 0.95 };
    }).filter((x) => x.d < x.r).sort((a, b) => a.d - b.d)[0];
    if (near && e.type === "pointerup" && o.drop(near.t)) { el.classList.remove("dragging"); el.style.transition = ""; el.style.transform = ""; }
    else home();
  };
  el.addEventListener("pointerup", end);
  el.addEventListener("pointercancel", end);
  // Keyboard and screen readers click without a pointer; the click after a finger or mouse is not needed
  el.addEventListener("click", (e) => { if (!e.detail) o.tap(); });
}

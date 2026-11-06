/**
 * Underlines for <textarea>/<input>. The CSS Custom Highlight API cannot reach
 * text inside form controls, so we draw a transparent "mirror" box over the
 * control that reproduces its text layout and underlines misspelled spans.
 *
 * The overlay never receives pointer events and never touches the control's
 * value, so caret, selection, undo and the page's own handlers are unaffected.
 */
import type { TextControl } from "./editable.ts";

const COPIED = [
  "boxSizing", "width", "height", "overflowX", "overflowY",
  "borderTopWidth", "borderRightWidth", "borderBottomWidth", "borderLeftWidth", "borderStyle",
  "paddingTop", "paddingRight", "paddingBottom", "paddingLeft",
  "fontStyle", "fontVariant", "fontWeight", "fontStretch", "fontSize", "fontFamily", "lineHeight",
  "fontFeatureSettings", "fontKerning", "letterSpacing", "wordSpacing", "textTransform", "textIndent",
  "textAlign", "direction", "tabSize",
] as const;

export interface Span {
  start: number;
  end: number;
}

export class MirrorOverlay {
  readonly control: TextControl;
  private readonly host: HTMLElement;
  private readonly box: HTMLDivElement;
  private spans: Span[] = [];
  private raf = 0;
  private readonly ro: ResizeObserver;
  private readonly onScroll = () => this.schedule();

  constructor(control: TextControl, layer: HTMLElement) {
    this.control = control;
    this.host = layer;
    this.box = document.createElement("div");
    this.box.className = "mirror";
    this.box.setAttribute("aria-hidden", "true");
    layer.appendChild(this.box);
    this.ro = new ResizeObserver(() => this.schedule());
    this.ro.observe(control);
    control.addEventListener("scroll", this.onScroll, { passive: true });
    window.addEventListener("scroll", this.onScroll, { passive: true, capture: true });
    window.addEventListener("resize", this.onScroll, { passive: true });
  }

  setSpans(spans: Span[]): void {
    this.spans = spans;
    this.render();
  }

  /** Viewport rect of the span that contains `index`, for placing the card. */
  rectFor(span: Span): DOMRect | null {
    const el = this.box.querySelector<HTMLElement>(`[data-s="${span.start}"]`);
    return el ? el.getBoundingClientRect() : null;
  }

  destroy(): void {
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    this.control.removeEventListener("scroll", this.onScroll);
    window.removeEventListener("scroll", this.onScroll, { capture: true });
    window.removeEventListener("resize", this.onScroll);
    this.box.remove();
  }

  private schedule(): void {
    cancelAnimationFrame(this.raf);
    this.raf = requestAnimationFrame(() => this.position());
  }

  private render(): void {
    const value = this.control.value;
    const frag = document.createDocumentFragment();
    let at = 0;
    for (const s of this.spans) {
      if (s.start < at || s.end > value.length) continue;
      frag.append(value.slice(at, s.start));
      const u = document.createElement("span");
      u.className = "err";
      u.dataset.s = String(s.start);
      u.textContent = value.slice(s.start, s.end);
      frag.append(u);
      at = s.end;
    }
    // trailing newline needs a character after it to keep the last line's height
    frag.append(value.slice(at) + "​");
    this.box.replaceChildren(frag);
    this.position();
  }

  private position(): void {
    const c = this.control;
    if (!c.isConnected) return;
    const cs = getComputedStyle(c);
    const st = this.box.style;
    for (const p of COPIED) st[p] = cs[p];
    st.borderColor = "transparent";
    const isInput = c instanceof HTMLInputElement;
    st.whiteSpace = isInput ? "pre" : "pre-wrap";
    st.overflowWrap = isInput ? "normal" : "break-word";
    // Match the control's content width (it excludes a visible scrollbar).
    const bl = parseFloat(cs.borderLeftWidth) || 0;
    const br = parseFloat(cs.borderRightWidth) || 0;
    const bt = parseFloat(cs.borderTopWidth) || 0;
    const bb = parseFloat(cs.borderBottomWidth) || 0;
    st.boxSizing = "border-box";
    st.width = `${c.clientWidth + bl + br}px`;
    st.height = `${c.clientHeight + bt + bb}px`;
    st.overflow = "hidden";
    const r = c.getBoundingClientRect();
    // Layer is position:fixed at 0,0, so viewport coordinates apply directly.
    st.left = `${r.left}px`;
    st.top = `${r.top}px`;
    st.visibility = r.width === 0 || r.height === 0 ? "hidden" : "visible";
    this.box.scrollTop = c.scrollTop;
    this.box.scrollLeft = c.scrollLeft;
  }
}

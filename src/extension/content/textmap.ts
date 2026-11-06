/**
 * Plain-text view of a contenteditable subtree with an offset map back to DOM
 * text nodes. The engine checks `text`; results come back as offsets and are
 * turned into live DOM Ranges with `rangeFor`. The DOM itself is never
 * modified by reading or highlighting, so page formatting is untouched.
 */

export interface Segment {
  node: Text;
  /** offset of node's first char in TextMap.text */
  start: number;
  end: number;
}

export interface TextMap {
  text: string;
  segments: Segment[];
}

const BLOCK_TAGS = new Set([
  "ADDRESS", "ARTICLE", "ASIDE", "BLOCKQUOTE", "BR", "DD", "DIV", "DL", "DT", "FIGCAPTION",
  "FIGURE", "FOOTER", "FORM", "H1", "H2", "H3", "H4", "H5", "H6", "HEADER", "HR", "LI", "MAIN",
  "NAV", "OL", "P", "PRE", "SECTION", "TABLE", "TD", "TH", "TR", "UL",
]);

/** Subtrees never checked: code, non-editable islands, quoted replies. */
export function isSkippedElement(el: Element): boolean {
  const tag = el.tagName;
  if (tag === "SCRIPT" || tag === "STYLE" || tag === "CODE" || tag === "PRE" || tag === "KBD" || tag === "SAMP") return true;
  if (el.getAttribute("contenteditable") === "false") return true;
  if (el.getAttribute("spellcheck") === "false") return true;
  if (el.getAttribute("data-mn-spell") === "off") return true;
  // Quoted text in replies (Gmail: .gmail_quote, Outlook web: #divRplyFwdMsg + following, generic <blockquote>)
  if (tag === "BLOCKQUOTE") return true;
  const cls = typeof el.className === "string" ? el.className : "";
  if (cls.includes("gmail_quote")) return true;
  if (el.id === "divRplyFwdMsg" || el.id === "appendonsend") return true;
  return false;
}

export function buildTextMap(root: Element): TextMap {
  let text = "";
  const segments: Segment[] = [];
  const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
    acceptNode(n) {
      if (n.nodeType === Node.ELEMENT_NODE && n !== root && isSkippedElement(n as Element)) {
        return NodeFilter.FILTER_REJECT; // skip whole subtree
      }
      return NodeFilter.FILTER_ACCEPT;
    },
  });
  const separate = () => {
    if (text.length > 0 && !text.endsWith("\n")) text += "\n";
  };
  let n: Node | null = walker.currentNode;
  while ((n = walker.nextNode())) {
    if (n.nodeType === Node.TEXT_NODE) {
      const data = (n as Text).data;
      if (data.length === 0) continue;
      segments.push({ node: n as Text, start: text.length, end: text.length + data.length });
      text += data;
    } else if (BLOCK_TAGS.has((n as Element).tagName)) {
      // Separator before a block's content so words never join across blocks.
      // (The matching separator after the block is added by the next block or
      // is harmless to omit: inline text after a block is rare in editors.)
      separate();
    }
  }
  return { text, segments };
}

/** Locate the text node + offset for a TextMap offset. */
export function pointAt(map: TextMap, offset: number, preferEnd = false): { node: Text; offset: number } | null {
  const segs = map.segments;
  let lo = 0;
  let hi = segs.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const s = segs[mid]!;
    if (offset < s.start) hi = mid - 1;
    else if (offset > s.end || (offset === s.end && !preferEnd && mid + 1 < segs.length && segs[mid + 1]!.start === offset)) lo = mid + 1;
    else return { node: s.node, offset: offset - s.start };
  }
  return null;
}

export function rangeFor(map: TextMap, start: number, end: number): Range | null {
  const a = pointAt(map, start, false);
  const b = pointAt(map, end, true);
  if (!a || !b) return null;
  const r = a.node.ownerDocument.createRange();
  r.setStart(a.node, a.offset);
  r.setEnd(b.node, b.offset);
  return r;
}

/** Inverse mapping: DOM point -> TextMap offset (or -1 if outside mapped text). */
export function offsetOf(map: TextMap, node: Node, offset: number): number {
  for (const s of map.segments) {
    if (s.node === node) return s.start + Math.min(offset, s.end - s.start);
  }
  return -1;
}

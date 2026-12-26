/** Letters drawn from their strokes (content/strokes.ts): the app's own lettering. */
import { strokesOf, VIEW, type Case } from "../content/strokes.ts";

export const glyph = (id: string, kase: Case, cls = ""): string =>
  `<svg viewBox="${VIEW}" class="glyph ${cls}" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="13" stroke-linecap="round" stroke-linejoin="round">${strokesOf(id, kase).map((d) => `<path d="${d}"/>`).join("")}</g></svg>`;

/** A word in reading type with one letter picked out in colour. */
export const wordWith = (word: string, id: string): string => {
  const shown = word[0]!.toUpperCase() + word.slice(1);
  const at = word.indexOf(id);
  return at < 0 ? shown : `${shown.slice(0, at)}<em>${shown[at]}</em>${shown.slice(at + 1)}`;
};

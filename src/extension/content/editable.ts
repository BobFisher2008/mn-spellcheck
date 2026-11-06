/**
 * Decide which focused elements may be spell-checked.
 *
 * Privacy rule: anything that may hold a secret or a machine identifier is
 * excluded before its value is ever read.
 */

export type TextControl = HTMLTextAreaElement | HTMLInputElement;
export type Target =
  | { kind: "control"; el: TextControl }
  | { kind: "rich"; el: HTMLElement };

/** Only free-text input types. password/email/url/number/tel/etc. are never read. */
const TEXT_INPUT_TYPES = new Set(["text", "search", ""]);

/** autocomplete tokens that signal sensitive or identifier fields. */
const SENSITIVE_AUTOCOMPLETE =
  /\b(current-password|new-password|one-time-code|cc-[a-z-]+|username|email|tel|webauthn)\b/i;

const SENSITIVE_NAME = /pass(word)?|pwd|secret|token|otp|pin|cvc|cvv|iban|card|ssn|регистр/i;

export interface TargetPolicy {
  /**
   * Honour spellcheck="false" set by the page. Default true: it usually marks
   * code editors or identifier fields. Mail clients that disable the browser's
   * checker in favour of their own (non-Mongolian) proofing can be overridden.
   */
  respectSpellcheckFalse: boolean;
  /** CSS selector for editors whose spellcheck="false" is ignored even when respectSpellcheckFalse is on. */
  spellcheckFalseOverride?: string | undefined;
}

export const DEFAULT_POLICY: TargetPolicy = { respectSpellcheckFalse: true };

export function isExcludedByAttributes(el: Element, policy: TargetPolicy = DEFAULT_POLICY): boolean {
  if (el.closest('[data-mn-spell="off"]')) return true;
  const overridden = policy.spellcheckFalseOverride !== undefined && el.matches(policy.spellcheckFalseOverride);
  if (policy.respectSpellcheckFalse && !overridden) {
    const sc = el.closest("[spellcheck]");
    if (sc && sc.getAttribute("spellcheck") === "false") return true;
  }
  const ac = el.getAttribute("autocomplete") ?? "";
  if (SENSITIVE_AUTOCOMPLETE.test(ac)) return true;
  const ident = `${el.getAttribute("name") ?? ""} ${el.id}`;
  if (SENSITIVE_NAME.test(ident)) return true;
  if (el.getAttribute("aria-hidden") === "true") return true;
  return false;
}

/** Resolve the spell-checkable target for an element that received focus. */
export function resolveTarget(el: Element | null, policy: TargetPolicy = DEFAULT_POLICY): Target | null {
  if (!el || !(el instanceof HTMLElement)) return null;
  if (el instanceof HTMLTextAreaElement) {
    if (el.readOnly || el.disabled || isExcludedByAttributes(el, policy)) return null;
    return { kind: "control", el };
  }
  if (el instanceof HTMLInputElement) {
    if (!TEXT_INPUT_TYPES.has(el.type.toLowerCase())) return null; // excludes password
    if (el.readOnly || el.disabled || isExcludedByAttributes(el, policy)) return null;
    return { kind: "control", el };
  }
  if (el.isContentEditable) {
    // Use the editing host (outermost contenteditable) as the root.
    let host: HTMLElement = el;
    while (host.parentElement && host.parentElement.isContentEditable) host = host.parentElement;
    if (isExcludedByAttributes(host, policy)) return null;
    return { kind: "rich", el: host };
  }
  return null;
}

/**
 * Whether this build speaks. build/build.mjs sets it: the normal build stays silent until a person has
 * recorded every line (docs/kids/VOICE.md). A silent build shows instructions in a speech bubble and
 * asks nothing that can only be answered by listening.
 */
declare const HAS_VOICE: boolean;
export const VOICE: boolean = typeof HAS_VOICE === "undefined" ? true : HAS_VOICE;

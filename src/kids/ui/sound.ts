/**
 * All sound: spoken recordings and short tones. One audio element is reused for speech, because
 * phones only allow sound from an element that was started by a touch.
 */
import { fileOf } from "../content/speech.ts";
import { VOICE } from "../content/voice.ts";

let muted = false;
export const setMuted = (m: boolean) => { muted = m; if (m) hush(); };
/** No speech to be heard: the instructions are shown instead. */
export const isSilent = () => muted || !VOICE;

let player: HTMLAudioElement | null = null;
let turn = 0;
/** Told when speech starts and stops, so the mascot's mouth moves with it. */
let onTalk: (talking: boolean) => void = () => {};
export const setTalker = (f: (talking: boolean) => void) => { onTalk = f; };

export function hush() { turn++; player?.pause(); finish(); onTalk(false); }

/** Where a recording is found. The narrator test (tools/kids/voice-test) plays two voices from one page. */
let source = (id: string): string => `audio/${fileOf(id)}.mp3`;
export const setSource = (f: (id: string) => string) => { source = f; };

/** Ends the recording being played, if any. Only one can be: they share the element. */
let finish: () => void = () => {};

function playOne(src: string): Promise<void> {
  return new Promise((done) => {
    const a = (player ??= new Audio());
    let guard = 0;
    // The element still sends events of the recording before this one: each may only end itself
    const mine = () => {
      if (finish !== mine) return;
      finish = () => {};
      clearTimeout(guard);
      a.onended = a.onerror = null;
      done();
    };
    finish();
    finish = mine;
    // Never leave a child waiting for a recording that is missing or blocked
    guard = window.setTimeout(mine, 8000);
    a.onended = a.onerror = mine;
    a.src = src;
    a.play().catch(mine);
  });
}

/** Says the recordings one after another. A new call stops the one before. Resolves when finished or stopped. */
export async function say(...ids: string[]): Promise<void> {
  const mine = ++turn;
  player?.pause();
  finish();
  if (isSilent()) return;
  onTalk(true);
  for (const id of ids) {
    if (mine !== turn) return;
    await playOne(source(id));
  }
  if (mine === turn) onTalk(false);
}

let ctx: AudioContext | null = null;
export function tones(freqs: number[], length = 0.12, type: OscillatorType = "sine", volume = 0.14) {
  if (muted) return;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === "suspended") void ctx.resume();
    freqs.forEach((f, i) => {
      const t = ctx!.currentTime + i * length * 0.8;
      const osc = ctx!.createOscillator(), gain = ctx!.createGain();
      osc.type = type;
      osc.frequency.value = f;
      gain.gain.setValueAtTime(volume, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + length);
      osc.connect(gain).connect(ctx!.destination);
      osc.start(t);
      osc.stop(t + length + 0.02);
    });
  } catch { /* no audio on this device */ }
}
export const sfx = {
  tap: () => tones([660], 0.07),
  ok: () => tones([660, 880, 1175], 0.11),
  /** Not a buzzer: a soft low "hm" that means "try another". */
  no: () => tones([330, 294], 0.14, "sine", 0.09),
  pop: () => tones([520, 780], 0.07),
  win: () => tones([523, 659, 784, 1047, 1319], 0.15),
};

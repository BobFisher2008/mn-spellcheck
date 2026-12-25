"""Letter sounds for the kids' app, cut from spoken syllables (run after record.py).

  python tools/kids/sounds.py clips.json src/kids/audio/generated

A speech model cannot say a lone consonant, so it says «ам», «ас» … and the end of the syllable is
cut out; sounds that can be held are held for about half a second. Stops (б, д, г …) keep a very short
vowel, because without one they cannot be heard. These are the least certain recordings in the app:
replace them first (docs/kids/VOICE.md).
"""
import runpy, sys
sys.argv = [sys.argv[0], sys.argv[1], sys.argv[2], "0"]
R = runpy.run_path(__file__.replace("sounds.py", "record.py"))
np, say, split, hear, keep, CLIPS = (R[k] for k in ("np", "say", "split", "hear", "keep", "CLIPS"))
LEAD = R["LEAD"]
SOUND = {c["text"][0]: c for c in CLIPS if c["kind"] == "sound"}
HELD, STOPS = "лмнрсшщвзжфх", "бгдйкптцч"

def rms(w, sr, ms=10):
    h = int(sr * ms / 1000)
    return h, np.array([np.sqrt(np.mean(w[i:i + h] ** 2)) for i in range(0, len(w) - h, h)])

def bright(w, sr, h):
    """Share of energy above 2 kHz, per 10 ms: high in с, ш; low in vowels."""
    out = []
    for i in range(0, len(w) - h, h):
        s = np.abs(np.fft.rfft(w[i:i + h] * np.hanning(h))) ** 2
        out.append(s[int(2000 / (sr / h)):].sum() / (s.sum() + 1e-9))
    return np.array(out)

def tail(w, sr):
    """The consonant after the vowel: where loudness has fallen from the vowel, or the hiss begins."""
    h, e = rms(w, sr); b = bright(w, sr, h)
    top = int(np.argmax(e)); start = None
    for i in range(top, len(e) - 2):
        if e[i] < e[top] * .55 or b[i] > .55: start = i + 1; break
    if start is None: start = int(len(e) * .6)
    end = len(e)
    while end > start + 3 and e[end - 1] < e[top] * .06: end -= 1
    return w[start * h:end * h]

def hold(x, sr, sec=.5):
    """Lengthens a steady sound by overlapping its middle with itself."""
    if len(x) >= sr * sec: return x[:int(sr * sec)]
    a, b = int(len(x) * .2), int(len(x) * .8)
    mid, f = x[a:b], max(32, int((b - a) * .35))
    out, up = x[:b].copy(), np.sqrt(np.linspace(0, 1, f))
    while len(out) < sr * sec and len(mid) > f:
        out[-f:] = out[-f:] * up[::-1] + mid[:f] * up
        out = np.concatenate([out, mid[f:]])
    return out

def head(w, sr):
    """A stop and the first 90 ms of its vowel, fading."""
    h, e = rms(w, sr)
    on = int(np.argmax(e > e.max() * .5)) * h
    x = w[:on + int(sr * .09)].copy(); f = int(sr * .06)
    x[-f:] *= np.linspace(1, 0, f)
    return x

best = {}
for letters, frame, cut in ((HELD, "а{}", lambda w, sr: hold(tail(w, sr), sr)), (STOPS, "{}э", head)):
    for seed in range(3):
        left = [c for c in letters if c not in best or best[c][0] > 0]
        for i in range(0, len(left), 5):
            g = left[i:i + 5]
            lead, words = LEAD.split(), [frame.format(c) for c in g]
            w, sr = say(LEAD + " " + ". ".join(x.capitalize() for x in words) + ".", .6, 40 + seed)
            for c, x in zip(g, split(w, sr, lead + words)[len(lead):]):
                if x and (c not in best or x[2] < best[c][0]): best[c] = (x[2], x[1], x[0])
            print(seed, [(c, best[c][1], round(best[c][0], 2)) for c in g if c in best], flush=True)
    for c in letters:
        if c not in best: print("not found:", c); continue
        y = cut(best[c][2], sr)
        print(c, "cut to", round(len(y) / sr, 2), "s", flush=True)
        R["Q"].pop(SOUND[c]["file"], None)
        keep(SOUND[c], y, sr, .5, "from «" + best[c][1] + "»")  # .5: always for a person to check
# Vowels sound like their names, which are recorded as names; й and ы are kinds of и
import json, os, shutil
Q = R["Q"]
for c in CLIPS:
    if c["kind"] == "sound" and len(c["text"]) == 1 and c["text"] not in HELD + STOPS:
        n = next(x for x in CLIPS if x["id"] == "name:" + {"й": "и", "ы": "и"}.get(c["text"], c["text"]))
        if n["file"] in Q:
            shutil.copy(os.path.join(R["OUT"], n["file"] + ".mp3"), os.path.join(R["OUT"], c["file"] + ".mp3"))
            Q[c["file"]] = dict(Q[n["file"]])
json.dump(dict(sorted(Q.items())), open(R["QF"], "w", encoding="utf-8"), ensure_ascii=False, indent=0)

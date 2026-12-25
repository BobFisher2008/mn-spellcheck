"""Makes the computer-voice recordings of the kids' app (docs/kids/VOICE.md).

  node tools/kids/clips.ts > clips.json
  python tools/kids/record.py clips.json src/kids/audio/generated [passes] [first pass]

Voice: OronTTS (huggingface.co/btsee/oron-tts), run on this machine; nothing is sent anywhere.
Every clip is listened to by a separate Mongolian speech recogniser, and the best of several tries is
kept. quality.json says how well each was understood (0 = every letter right). A recogniser is not a
teacher: a native speaker must still listen to them all. Safe to stop and start again.
Needs: pip install f5-tts transformers soundfile; ffmpeg.
"""
import json, os, random, re, subprocess, sys, time
import numpy as np, soundfile as sf, torch, torchaudio
from huggingface_hub import hf_hub_download as hub
from transformers import Wav2Vec2ForCTC, Wav2Vec2Processor
from f5_tts.api import F5TTS

CLIPS, OUT = json.load(open(sys.argv[1], encoding="utf-8")), sys.argv[2]
PASSES = int(sys.argv[3]) if len(sys.argv) > 3 else 2
FIRST = int(sys.argv[4]) if len(sys.argv) > 4 else 0  # go on from this pass: each pass tries different voices
WORK = os.path.join(os.path.dirname(os.path.abspath(sys.argv[1])), "wav")
os.makedirs(OUT, exist_ok=True); os.makedirs(WORK, exist_ok=True)
QF = os.path.join(OUT, "quality.json")
Q = json.load(open(QF, encoding="utf-8")) if os.path.exists(QF) else {}

ORON, EAR = "btsee/oron-tts", "bayartsogt/wav2vec2-large-xlsr-mongolian-v1"
tts = F5TTS(model="F5TTS_v1_Base", ckpt_file=hub(ORON, "model.safetensors"), vocab_file=hub(ORON, "vocab.txt"), use_ema=False, device="cpu")
_sample = tts.ema_model.sample
def _fast(*a, **k):  # 16-bit maths: twice as fast on newer processors
    with torch.inference_mode(), torch.autocast("cpu", dtype=torch.bfloat16):
        o = _sample(*a, **k)
        return (o[0].float(),) + tuple(o[1:])
tts.ema_model.sample = _fast
REF = (hub(ORON, "voices/female.wav"), open(hub(ORON, "voices/female.txt"), encoding="utf-8").read().strip())
proc, ear = Wav2Vec2Processor.from_pretrained(EAR), Wav2Vec2ForCTC.from_pretrained(EAR).eval()

def say(text, speed, seed):
    w, sr, _ = tts.infer(ref_file=REF[0], ref_text=REF[1], gen_text=text, nfe_step=16, cfg_strength=2.0, sway_sampling_coef=-1.0,
                         seed=seed, speed=speed, show_info=lambda *a: None, progress=None)
    return np.asarray(w, dtype=np.float32), sr

def hear(w, sr):
    x = torchaudio.functional.resample(torch.tensor(w), sr, 16000).numpy()
    pad = np.zeros(4000, np.float32)
    x = np.concatenate([pad, x / (np.abs(x).max() + 1e-6) * .8, pad])
    with torch.inference_mode():
        return proc.batch_decode(ear(proc(x, sampling_rate=16000, return_tensors="pt").input_values).logits.argmax(-1))[0].lower()

only = lambda s: re.sub("[^а-яёөү]", "", s.lower())
def miss(ref, got):
    a, b = only(ref), only(got)
    if len(a) < 4: a, b = (re.sub(r"(.)\1+", r"\1", x) for x in (a, b))  # said alone, a short vowel sounds long
    p = list(range(len(b) + 1))
    for i, c in enumerate(a, 1):
        q = [i]
        for j, e in enumerate(b, 1): q.append(min(q[-1] + 1, p[j] + 1, p[j - 1] + (c != e)))
        p = q
    return p[-1] / max(1, len(a))

def runs(w, sr):
    h = int(sr * .01)
    e = np.sqrt(np.convolve(w ** 2, np.ones(h * 2) / (h * 2), "same"))[::h]
    loud, out, s = e > max(.012, e.max() * .045), [], None
    for i, x in enumerate(np.append(loud, False)):
        if x and s is None: s = i
        if not x and s is not None: out.append([s, i]); s = None
    return h, [r for r in out if r[1] - r[0] >= 3]

LEAD = "Одоо чи надтай хамт хэлээрэй."  # said first and cut away: the voice is steadier after a sentence

def split(w, sr, words):
    """Finds each word of a spoken list by the recogniser's own timing over the whole recording: cut out
    and alone, short words are misheard even when they are right. A word may be heard as up to three
    pieces. Returns (sound, heard, miss) per word, or None for a word that was not found."""
    x = torchaudio.functional.resample(torch.tensor(w), sr, 16000).numpy()
    x = np.concatenate([np.zeros(4000, np.float32), x / (np.abs(x).max() + 1e-6) * .8, np.zeros(4000, np.float32)])
    with torch.inference_mode():
        ids = ear(proc(x, sampling_rate=16000, return_tensors="pt").input_values).logits.argmax(-1)
    said = [(o["word"].lower(), o["start_offset"] * .02 - .25, o["end_offset"] * .02 - .25)
            for o in proc.batch_decode(ids, output_word_offsets=True).word_offsets[0]]
    best = {(0, 0): (0., [])}
    def offer(key, cost, path):
        if key not in best or cost < best[key][0]: best[key] = (cost, path)
    for i in range(len(words) + 1):
        for j in range(len(said) + 1):
            if (i, j) not in best: continue
            c, path = best[i, j]
            if j < len(said): offer((i, j + 1), c + .8, path)          # something extra was said
            if i == len(words): continue
            offer((i + 1, j), c + 1.1, path + [None])                  # this word was not heard
            for n in range(1, 4):
                if j + n > len(said): break
                got = "".join(t for t, _, _ in said[j:j + n])
                offer((i + 1, j + n), c + min(1.2, miss(words[i], got)), path + [(j, j + n - 1, got)])
    h = int(sr * .01)
    e = np.array([np.sqrt(np.mean(w[k:k + h] ** 2)) for k in range(0, len(w) - h, h)])
    def quiet(a, b):  # the quietest moment between two times
        a, b = max(0, int(a * 100)), min(len(e) - 1, max(int(b * 100), int(a * 100) + 1))
        return a + int(np.argmin(e[a:b + 1]))
    out = []
    for word, m in zip(words, best[len(words), len(said)][1]):
        if not m: out.append(None); continue
        j, k, got = m
        a = quiet(said[j - 1][2], said[j][1]) if j else quiet(0, said[j][1])
        b = quiet(said[k][2], said[k + 1][1]) if k + 1 < len(said) else len(e) - 1
        loud = np.flatnonzero(e[a:b + 1] > e.max() * .02)              # soft first and last sounds stay
        if len(loud) < 6: out.append(None); continue
        out.append((w[max(a, a + loud[0] - 4) * h:min(b, a + loud[-1] + 6) * h], got, miss(word, got)))
    return out

# The model talks at a grown-up's pace; children need longer. Pitch stays the same.
PACE = {"line": .82, "word": .8, "name": .8, "syllable": .8, "sound": 1}

def encode(c):
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", os.path.join(WORK, c["file"] + ".wav"), "-af", f"rubberband=tempo={PACE[c['kind']]}:transients=crisp:window=short",
                    "-ac", "1", "-b:a", "48k", "-map_metadata", "-1", os.path.join(OUT, c["file"] + ".mp3")], check=True)

def keep(c, w, sr, score, heard):
    old = Q.get(c["file"])
    if old and old["miss"] <= score: return
    f = int(sr * .012)
    w = w / (np.sqrt(np.mean(w ** 2)) + 1e-6) * .11
    w = np.clip(w, -.97, .97)
    w[:f] *= np.linspace(0, 1, f); w[-f:] *= np.linspace(1, 0, f)
    sf.write(os.path.join(WORK, c["file"] + ".wav"), w, sr)
    encode(c)
    Q[c["file"]] = {"text": c["text"], "heard": heard.strip(), "miss": round(score, 2)}
    json.dump(dict(sorted(Q.items())), open(QF, "w", encoding="utf-8"), ensure_ascii=False, indent=0)

spoken = lambda c: c.get("say", c["text"])
todo = lambda kinds, limit: [c for c in CLIPS if c["kind"] in kinds and Q.get(c["file"], {"miss": 9})["miss"] > limit]
t0 = time.time()
for n in range(FIRST, FIRST + PASSES):
    for c in todo(("line",), .2 if n else 1):
        w, sr = say(c["text"], .85, n)
        h, r = runs(w, sr)
        if not r: continue  # now and then a take is empty
        w = w[max(0, r[0][0] * h - int(sr * .04)):r[-1][1] * h + int(sr * .1)]
        got = hear(w, sr); keep(c, w, sr, miss(c["text"], got), got)
        print(round(time.time() - t0), c["file"], Q[c["file"]]["miss"], flush=True)
    for kind in ("name", "syllable", "word"):
        rest = todo((kind,), .2)
        random.Random(n).shuffle(rest)
        for i in range(0, len(rest), 5):
            g = rest[i:i + 5]
            w, sr = say(LEAD + " " + ". ".join(spoken(c).capitalize() for c in g) + ".", (.6, .7, .5)[n % 3], n * 100 + i)
            if not np.isfinite(w).all() or np.abs(w).max() < .01: continue
            lead = LEAD.split()
            for c, x in zip(g, split(w, sr, lead + [spoken(c) for c in g])[len(lead):]):
                if x and x[2] < 1: keep(c, x[0], sr, x[2], x[1])
            print(round(time.time() - t0), n, kind, [(c["text"], Q.get(c["file"], {}).get("heard"), Q.get(c["file"], {}).get("miss")) for c in g], flush=True)

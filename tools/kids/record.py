"""Makes the computer-voice recordings of the kids' app (docs/kids/VOICE.md).

  node tools/kids/clips.ts > clips.json
  python tools/kids/record.py clips.json src/kids/audio/generated [passes]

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

def split(w, sr, n):
    """Cuts a list of words at its n-1 longest pauses; None when there are not enough."""
    h, r = runs(w, sr)
    while len(r) > n:
        i = int(np.argmin([r[i + 1][0] - r[i][1] for i in range(len(r) - 1)]))
        r[i] = [r[i][0], r.pop(i + 1)[1]]
    return [w[max(0, a * h - int(sr * .04)):b * h + int(sr * .08)] for a, b in r] if len(r) == n else None

def keep(c, w, sr, score, heard):
    old = Q.get(c["file"])
    if old and old["miss"] <= score: return
    f = int(sr * .012)
    w = w / (np.sqrt(np.mean(w ** 2)) + 1e-6) * .11
    w = np.clip(w, -.97, .97)
    w[:f] *= np.linspace(0, 1, f); w[-f:] *= np.linspace(1, 0, f)
    wav = os.path.join(WORK, c["file"] + ".wav")
    sf.write(wav, w, sr)
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", wav, "-ac", "1", "-b:a", "48k", "-map_metadata", "-1", os.path.join(OUT, c["file"] + ".mp3")], check=True)
    Q[c["file"]] = {"text": c["text"], "heard": heard.strip(), "miss": round(score, 2)}
    json.dump(dict(sorted(Q.items())), open(QF, "w", encoding="utf-8"), ensure_ascii=False, indent=0)

todo = lambda kinds, limit: [c for c in CLIPS if c["kind"] in kinds and Q.get(c["file"], {"miss": 9})["miss"] > limit]
t0 = time.time()
for n in range(PASSES):
    for c in todo(("line",), .12 if n else 1):
        w, sr = say(c["text"], .85, n)
        h, r = runs(w, sr)
        w = w[max(0, r[0][0] * h - int(sr * .04)):r[-1][1] * h + int(sr * .1)]
        got = hear(w, sr); keep(c, w, sr, miss(c["text"], got), got)
        print(round(time.time() - t0), c["file"], Q[c["file"]]["miss"], flush=True)
    for kind in ("word", "name", "syllable"):
        rest = todo((kind,), 0 if n else 1)
        random.Random(n).shuffle(rest)
        for i in range(0, len(rest), 6):
            g = rest[i:i + 6]
            w, sr = say(", ".join(c["text"].capitalize() for c in g) + ".", .6, n * 100 + i)
            parts = split(w, sr, len(g))
            if not parts: print(round(time.time() - t0), "no clear pauses:", [c["text"] for c in g], flush=True); continue
            for c, x in zip(g, parts):
                got = hear(x, sr); keep(c, x, sr, miss(c["text"], got), got)
            print(round(time.time() - t0), kind, [(c["text"], Q[c["file"]]["heard"]) for c in g], flush=True)

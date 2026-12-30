"""Keeps the recordings a speech model hears as their text: a check that the words can be made out.

    python3 verify.py <model dir> <language> <dir with picked.json> <audio extension>
Writes kept.json next to picked.json.
"""
import difflib, json, re, subprocess, sys, unicodedata
from faster_whisper import WhisperModel

model_dir, lang, d, ext = sys.argv[1:5]
model = WhisperModel(model_dir, device="cpu", compute_type="int8", cpu_threads=4)

def norm(text):
    text = unicodedata.normalize("NFKC", text).lower().replace("’", "'")
    return re.sub(r"[^\w' ]+", " ", text).split()

picked = json.load(open(f"{d}/picked.json", encoding="utf8"))
kept, dropped = [], []
for p in picked:
    path = f"{d}/{p.get('audio', p['id'])}.{ext}"
    try:
        segments, info = model.transcribe(path, language=lang, beam_size=3, condition_on_previous_text=False)
        heard = " ".join(s.text.strip() for s in segments)
    except Exception as error:
        dropped.append((p["text"], type(error).__name__)); continue
    a, b = norm(p["text"]), norm(heard)
    ratio = difflib.SequenceMatcher(None, a, b).ratio()
    p["seconds"] = round(info.duration, 1)
    # Short sentences must be heard exactly; longer ones may differ by a word (a spelling the model prefers).
    if a == b or (len(a) >= 6 and ratio >= 0.88):
        kept.append(p)
    else:
        dropped.append((p["text"], heard, round(ratio, 2)))
json.dump(kept, open(f"{d}/kept.json", "w", encoding="utf8"), ensure_ascii=False, indent=1)
json.dump(dropped, open(f"{d}/dropped.json", "w", encoding="utf8"), ensure_ascii=False, indent=1)
print(lang, "kept", len(kept), "of", len(picked))

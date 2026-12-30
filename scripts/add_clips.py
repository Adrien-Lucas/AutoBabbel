"""Adds checked recordings of another corpus to a language's recordings.

    python3 -I scripts/add_clips.py <app code, e.g. sv> <dir with kept.json and the audio> <audio extension> <levels.tsv>

`kept.json` lists the recordings a speech model heard as their text (see
scripts/clips/): id, text, words, seconds and, for Tatoeba, who recorded it
and under which licence. Each is re-encoded to Opus next to the others and
added to `public/audio/<code>/index.json` with its level.
"""
import json, os, subprocess, sys

lang, source, ext, levels_path = sys.argv[1:5]
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
out = os.path.join(root, "public", "audio", lang)
with open(levels_path, encoding="utf8") as f:
    levels = dict(line.split("\t") for line in f.read().splitlines() if "\t" in line)
with open(os.path.join(source, "kept.json"), encoding="utf8") as f:
    kept = json.load(f)
with open(os.path.join(out, "index.json"), encoding="utf8") as f:
    index = json.load(f)
known = {clip["id"] for clip in index}
added = 0
for clip in kept:
    if clip["id"] in known or clip["id"] not in levels:
        continue
    target = os.path.join(out, f"{clip['id']}.ogg")
    subprocess.run(
        ["ffmpeg", "-loglevel", "error", "-y", "-i", os.path.join(source, f"{clip.get('audio', clip['id'])}.{ext}"),
         "-ac", "1", "-ar", "16000", "-c:a", "libopus", "-b:a", "20k", target],
        check=True,
    )
    entry = {"id": clip["id"], "text": clip["text"], "words": clip["words"], "seconds": clip["seconds"], "level": levels[clip["id"]]}
    if clip.get("by"):
        entry["by"] = clip["by"]
        entry["licence"] = clip["licence"]
    index.append(entry)
    added += 1
with open(os.path.join(out, "index.json"), "w", encoding="utf8") as f:
    json.dump(index, f, ensure_ascii=False, separators=(",", ":"))
with open(os.path.join(root, "scripts", "clip_levels", f"{lang}.tsv"), "w", encoding="utf8") as f:
    f.write("".join(f"{clip['id']}\t{clip['level']}\n" for clip in index if clip.get("level")))
print(lang, "added", added, "total", len(index))

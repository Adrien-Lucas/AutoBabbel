"""Builds the recordings of one language from the FLEURS corpus (Google, CC BY 4.0).

    python3 -I scripts/fetch_clips.py <fleurs code, e.g. en_us> <app code, e.g. en> <work dir> <out dir>

Downloads the three splits, keeps one clear, short recording per
sentence, re-encodes it to Opus and writes `<out dir>/index.json` with the
transcripts. Needs ffmpeg and curl.
"""
import csv, json, os, subprocess, sys, tarfile

BASE = "https://huggingface.co/datasets/google/fleurs/resolve/main/data"
MAX_WORDS, MAX_SECONDS, MAX_CLIPS = 22, 14.0, 950


def main() -> None:
    fleurs, lang, work, out = sys.argv[1:5]
    os.makedirs(work, exist_ok=True)
    os.makedirs(out, exist_ok=True)
    rows = {}
    for split in ("dev", "test", "train"):
        tsv = os.path.join(work, f"{split}.tsv")
        tar = os.path.join(work, f"{split}.tar.gz")
        for url, path in ((f"{BASE}/{fleurs}/{split}.tsv", tsv), (f"{BASE}/{fleurs}/audio/{split}.tar.gz", tar)):
            if not os.path.exists(path):
                subprocess.run(["curl", "-sSfL", "--retry", "3", "-o", path, url], check=True)
        with open(tsv, encoding="utf8", newline="") as f:
            for row in csv.reader(f, delimiter="\t", quoting=csv.QUOTE_NONE):
                sid, name, text, samples = row[0], row[1], " ".join(row[2].split()), int(row[5])
                words, seconds = len(text.split()), samples / 16000
                if not sid.isdigit() or words > MAX_WORDS or words < 3 or seconds > MAX_SECONDS:
                    continue
                # One recording per sentence: the first one met.
                rows.setdefault(sid, (split, name, text, words, round(seconds, 1)))
        with tarfile.open(tar) as archive:
            wanted = {name: sid for sid, (s, name, *_rest) in rows.items() if s == split}
            for member in archive:
                base = os.path.basename(member.name)
                if not member.isfile() or base not in wanted:
                    continue
                sid = wanted[base]
                target = os.path.join(out, f"{sid}.ogg")
                if os.path.exists(target):
                    continue
                source = archive.extractfile(member)
                assert source is not None
                subprocess.run(
                    ["ffmpeg", "-loglevel", "error", "-y", "-f", "wav", "-i", "pipe:0", "-ac", "1", "-c:a", "libopus", "-b:a", "20k", target],
                    input=source.read(), check=True,
                )
    kept = sorted((sid for sid in rows if os.path.exists(os.path.join(out, f"{sid}.ogg"))), key=int)
    # Shorter sentences first when there are too many: every level needs short ones.
    kept = sorted(sorted(kept, key=lambda sid: rows[sid][3])[:MAX_CLIPS], key=int)
    for name in os.listdir(out):
        # Only this corpus's own recordings, whose names are numbers: the other corpora (scripts/add_clips.py) stay.
        if name.endswith(".ogg") and name[:-4].isdigit() and name[:-4] not in kept:
            os.remove(os.path.join(out, name))
    index = [{"id": sid, "text": rows[sid][2], "words": rows[sid][3], "seconds": rows[sid][4]} for sid in kept]
    # Each sentence's difficulty was judged once on its text (scripts/clip_levels): a new sentence has none yet.
    levels = {}
    try:
        with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "clip_levels", f"{lang}.tsv"), encoding="utf8") as f:
            levels = dict(line.split("\t") for line in f.read().splitlines() if "\t" in line)
    except OSError:
        pass
    for clip in index:
        if clip["id"] in levels:
            clip["level"] = levels[clip["id"]]
    try:
        with open(os.path.join(out, "index.json"), encoding="utf8") as f:
            index += [clip for clip in json.load(f) if not clip["id"].isdigit()]
    except OSError:
        pass
    with open(os.path.join(out, "index.json"), "w", encoding="utf8") as f:
        json.dump(index, f, ensure_ascii=False, separators=(",", ":"))
    print(lang, len(index), "recordings")


main()

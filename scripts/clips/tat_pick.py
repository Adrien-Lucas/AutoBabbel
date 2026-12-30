"""Picks Tatoeba recordings under a free licence, spread over speakers and lengths, and downloads them.

    python3 -I tat_pick.py <dir with exports> <swe|fra|eng> <out dir> <how many>
"""
import bz2, csv, collections, io, json, os, random, re, subprocess, sys, tarfile, time

d, lang, out, wanted = sys.argv[1], sys.argv[2], sys.argv[3], int(sys.argv[4])
# Licences that allow reuse with credit. NC is fine here: the app is not sold. ND is not: recordings are re-encoded.
FREE = {"CC BY 4.0", "CC BY-SA 4.0", "CC BY-NC 4.0", "CC0 1.0"}
os.makedirs(out, exist_ok=True)
audio = collections.defaultdict(list)
with tarfile.open(d + "/audio.tar.bz2") as t:
    f = io.TextIOWrapper(t.extractfile("sentences_with_audio.csv"), encoding="utf8")
    for row in csv.reader(f, delimiter="\t", quoting=csv.QUOTE_NONE):
        if row[3] in FREE:
            audio[row[0]].append((row[1], row[2], row[3]))
by = collections.defaultdict(list)
seen = set()
for line in bz2.open(f"{d}/{lang}.tsv.bz2", "rt", encoding="utf8"):
    sid, _, text = line.rstrip("\n").split("\t", 2)
    text = " ".join(text.split())
    words = len(text.split())
    if sid not in audio or not 3 <= words <= 14 or len(text) > 110 or text.lower() in seen:
        continue
    # Plain sentences only: no digits, quotes of names of the site, odd symbols.
    if re.search(r"[0-9@#/\\_*\[\]{}<>|]|Tatoeba|Tom\b|Mary\b|Marie\b", text):
        continue
    seen.add(text.lower())
    aid, who, lic = audio[sid][0]
    by[who].append({"id": "t" + aid, "audio": aid, "text": text, "words": words, "by": who, "licence": lic})
random.seed(11)
print({k: len(v) for k, v in by.items()})
# The same number from each speaker as far as possible, and within a speaker short sentences as much as long ones.
picked = []
lists = {k: random.sample(v, len(v)) for k, v in by.items()}
while len(picked) < wanted and any(lists.values()):
    for who in sorted(lists):
        if lists[who] and len(picked) < wanted:
            picked.append(lists[who].pop())
print(len(picked), collections.Counter(p["by"] for p in picked), collections.Counter(p["licence"] for p in picked))
done = []
for p in picked:
    path = f"{out}/{p['audio']}.mp3"
    if not os.path.exists(path) or os.path.getsize(path) < 1000:
        r = subprocess.run(["curl", "-sSfL", "--retry", "2", "-m", "40", "-A", "language-learning-app", "-o", path, f"https://tatoeba.org/audio/download/{p['audio']}"])
        time.sleep(0.4)
        if r.returncode != 0:
            continue
    done.append(p)
json.dump(done, open(f"{out}/picked.json", "w", encoding="utf8"), ensure_ascii=False, indent=1)
print("downloaded", len(done))

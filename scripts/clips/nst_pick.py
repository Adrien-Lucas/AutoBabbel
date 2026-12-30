"""Picks full sentences from files of the NST Swedish corpus (CC0), spread over speakers, and writes their recordings.

    python3 -I nst_pick.py <out dir> <how many> <file.arrow>...
"""
import collections, json, os, random, re, sys
import pyarrow as pa

out, wanted, files = sys.argv[1], int(sys.argv[2]), sys.argv[3:]
os.makedirs(out, exist_ok=True)
by = collections.defaultdict(list)
seen = set()
for path in files:
    for batch in pa.ipc.open_stream(path):
        speakers = batch.column("speaker_id").to_pylist()
        texts = batch.column("text").to_pylist()
        audio = batch.column("audio")
        for i, text in enumerate(texts):
            text = " ".join((text or "").split())
            words = len(text.split())
            # A full sentence: capital, final stop, no spelled-out letters or digits, of a length that can be kept in mind.
            if not 3 <= words <= 14 or len(text) > 110 or not re.match(r"^[A-ZÅÄÖ][^0-9]*[.!?]$", text) or re.search(r"\b[A-ZÅÄÖ] [A-ZÅÄÖ]\b|[\\_*()\[\]]", text):
                continue
            if text.lower() in seen:
                continue
            raw = audio[i].as_py()["bytes"]
            seconds = (len(raw) - 44) / 32000
            if not 1.2 <= seconds <= 11:
                continue
            seen.add(text.lower())
            by[speakers[i]].append((text, words, round(seconds, 1), raw))
random.seed(5)
print("speakers", len(by), "sentences", sum(len(v) for v in by.values()))
lists = {k: random.sample(v, len(v)) for k, v in by.items()}
picked, n = [], 0
while len(picked) < wanted and any(lists.values()):
    for who in sorted(lists):
        if lists[who] and len(picked) < wanted:
            text, words, seconds, raw = lists[who].pop()
            n += 1
            cid = f"n{n}"
            open(f"{out}/{cid}.wav", "wb").write(raw)
            picked.append({"id": cid, "text": text, "words": words, "seconds": seconds, "speaker": who})
json.dump(picked, open(f"{out}/picked.json", "w", encoding="utf8"), ensure_ascii=False, indent=1)
print(len(picked), "per speaker:", sorted(collections.Counter(p["speaker"] for p in picked).values())[-3:])

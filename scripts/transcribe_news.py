"""Transcribes the latest Klartext bulletins of Sveriges Radio.

Writes one JSON file per bulletin in public/news/, named after the id the app
uses (sr-<episode id>). Run without the speech model installed, it only says
whether there is anything to do (exit code 10) so the workflow can skip the
heavy steps on most runs.

    python transcribe_news.py check      -> exit 10 if a bulletin lacks a transcript
    python transcribe_news.py run MODEL  -> transcribe with the model in folder MODEL
"""

import json
import re
import sys
import tempfile
import time
import urllib.request
from pathlib import Path

API = "https://api.sr.se/api/v2/episodes/index?programid=493&format=json&size=10"
OUT = Path(__file__).resolve().parent.parent / "public" / "news"
MAX_AGE_DAYS = 8
MAX_PER_RUN = 3
MODEL_NAME = "KBLab/kb-whisper-small"


def get(url, timeout=60):
    request = urllib.request.Request(url, headers={"User-Agent": "news-transcriber"})
    with urllib.request.urlopen(request, timeout=timeout) as response:
        return response.read()


def episodes(raw, now):
    """Recent bulletins with audio, most recent first: (id, summary, audio url, published ms)."""
    out = []
    for e in raw.get("episodes", []):
        pod = e.get("listenpodfile") or {}
        url = pod.get("url", "")
        summary = (e.get("description") or "").strip()
        ms = re.search(r"\d{10,}", str(e.get("publishdateutc", "")))
        if not url.startswith("https://") or len(summary) < 30 or not ms:
            continue
        published = int(ms.group()) / 1000
        if published > now or now - published > MAX_AGE_DAYS * 86400:
            continue
        out.append({"id": f"sr-{e['id']}", "summary": summary, "audio": url, "published": published})
    return sorted(out, key=lambda e: -e["published"])


def existing():
    """Transcripts already written, by bulletin id."""
    found = {}
    for path in OUT.glob("sr-*.json"):
        try:
            found[path.stem] = json.loads(path.read_text(encoding="utf8"))
        except (OSError, ValueError):
            pass
    return found


def plan(eps, done):
    """What each missing bulletin needs: a copy of a twin's transcript, or a transcription."""
    by_summary = {t.get("summary"): t for t in done.values()}
    copies, todo, planned = [], [], set()
    for e in eps:
        if e["id"] in done:
            continue
        if e["summary"] in by_summary:
            copies.append((e, by_summary[e["summary"]]))
        elif e["summary"] in planned:
            # The same bulletin aired twice: the twin is copied on the next run.
            continue
        else:
            planned.add(e["summary"])
            todo.append(e)
    return copies, todo[:MAX_PER_RUN]


def write(e, segments, seconds, model):
    OUT.mkdir(parents=True, exist_ok=True)
    data = {
        "id": e["id"],
        "summary": e["summary"],
        "model": model,
        "seconds": round(seconds),
        "segments": segments,
    }
    (OUT / f"{e['id']}.json").write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf8")


def prune(eps, now):
    """Removes transcripts of bulletins that left the window the app looks at."""
    keep = {e["id"] for e in eps}
    for path in OUT.glob("sr-*.json"):
        if path.stem not in keep and now - path.stat().st_mtime > MAX_AGE_DAYS * 86400:
            path.unlink()


def transcribe(model, path):
    found, info = model.transcribe(str(path), language="sv", vad_filter=True, condition_on_previous_text=False)
    segments = [{"start": round(s.start, 1), "text": s.text.strip()} for s in found if s.text.strip()]
    return segments, info.duration


def main(argv):
    mode = argv[1] if len(argv) > 1 else "check"
    now = time.time()
    eps = episodes(json.loads(get(API)), now)
    copies, todo = plan(eps, existing())
    print(f"{len(eps)} recent bulletins, {len(copies)} to copy, {len(todo)} to transcribe")

    if mode == "check":
        return 10 if copies or todo else 0

    for e, twin in copies:
        write(e, twin["segments"], twin.get("seconds", 0), twin.get("model", MODEL_NAME))
    if todo:
        from faster_whisper import WhisperModel

        model = WhisperModel(argv[2], device="cpu", compute_type="int8")
        for e in todo:
            with tempfile.NamedTemporaryFile(suffix=".mp3") as audio:
                audio.write(get(e["audio"], timeout=300))
                audio.flush()
                started = time.time()
                segments, seconds = transcribe(model, audio.name)
            if len(segments) < 3:
                print(f"{e['id']}: nothing usable heard, skipped")
                continue
            write(e, segments, seconds, MODEL_NAME)
            print(f"{e['id']}: {len(segments)} passages, {round(seconds)} s of audio in {round(time.time() - started)} s")
    prune(eps, now)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))

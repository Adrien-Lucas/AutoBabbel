"""Lists, and where allowed transcribes, the daily news podcasts used for listening.

Sveriges Radio has its own script (transcribe_news.py). The other languages
use a podcast: its feed cannot be read from a web page, so this script
publishes what the app needs next to it.

    public/news/<language>/index.json   the latest bulletins: title, date, audio address, summary
    public/news/<bulletin id>.json      the automatic transcript, for sources that are transcribed

    python podcast_news.py check        -> exit 10 if a transcript is missing, 11 if only a list changed
    python podcast_news.py run [MODEL]  -> write the lists, and transcribe with the model in folder MODEL
"""

import hashlib
import html
import json
import os
import re
import sys
import tempfile
import time
import urllib.request
import xml.etree.ElementTree as ET
from email.utils import parsedate_to_datetime
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "public" / "news"
MAX_AGE_DAYS = 8
LISTED = 5
MAX_PER_RUN = 2
MIN_SECONDS, MAX_SECONDS = 120, 1200
MODEL_NAME = "Systran/faster-whisper-small"
ITUNES = "{http://www.itunes.com/dtds/podcast-1.0.dtd}"

# The feed address is asked from Apple's podcast directory, so a show that moves host is still found.
SOURCES = {
    # Radio France Internationale, « Journal en français facile »: ten minutes of news in plain French.
    "fr": [{"prefix": "rfi", "apple": "1573764973", "transcribe": True}],
    # « Simple English News Daily »: seven minutes of world news in plain English. Its makers sell the
    # transcripts, so none is published here: lessons work from the episode's own description.
    # NPR News Now: five minutes of American news at natural speed, renewed every hour, so only the
    # latest of each day is kept.
    "en": [
        {"prefix": "npr", "apple": "121493675", "transcribe": True, "hourly": True},
        {"prefix": "send7", "apple": "1505603790", "transcribe": False},
    ],
}


def get(url, timeout=60):
    request = urllib.request.Request(url, headers={"User-Agent": "news-transcriber"})
    with urllib.request.urlopen(request, timeout=timeout) as response:
        return response.read()


def feed_url(source):
    """The feed of a source. FEED_<PREFIX> overrides the lookup, for tests."""
    override = os.environ.get(f"FEED_{source['prefix'].upper()}")
    if override:
        return override
    found = json.loads(get(f"https://itunes.apple.com/lookup?id={source['apple']}&entity=podcast"))
    return found["results"][0]["feedUrl"]


def plain(text):
    """Feed text without markup, on one line."""
    return " ".join(html.unescape(re.sub(r"<[^>]+>", " ", text or "")).split())


def seconds_of(text):
    """« 425 », « 7:05 » or « 0:07:05 » as seconds."""
    parts = [p for p in (text or "").strip().split(":") if p.isdigit()]
    total = 0
    for part in parts:
        total = total * 60 + int(part)
    return total


def bulletins(xml, prefix, now, hourly=False):
    """Recent episodes with audio, most recent first."""
    out = []
    for item in ET.fromstring(xml).iter("item"):
        enclosure = item.find("enclosure")
        audio = enclosure.get("url", "") if enclosure is not None else ""
        guid = (item.findtext("guid") or audio).strip()
        summary = plain(item.findtext(f"{ITUNES}summary") or item.findtext("description"))
        try:
            published = parsedate_to_datetime(item.findtext("pubDate") or "").timestamp()
        except (TypeError, ValueError):
            continue
        title = plain(item.findtext("title"))
        seconds = seconds_of(item.findtext(f"{ITUNES}duration"))
        # The headline is often only in the title.
        if title and title.lower() not in summary.lower():
            summary = f"{title}. {summary}"
        if not audio.startswith("https://") or not guid or len(summary) < 30:
            continue
        # Only the daily bulletin: specials, quizzes and interviews run much longer.
        if seconds and not MIN_SECONDS <= seconds <= MAX_SECONDS:
            continue
        if published > now or now - published > MAX_AGE_DAYS * 86400:
            continue
        link = (item.findtext("link") or "").strip()
        out.append({
            "id": f"{prefix}-{hashlib.sha1(guid.encode('utf8')).hexdigest()[:10]}",
            "title": title,
            "date": time.strftime("%Y-%m-%d", time.gmtime(published)),
            "seconds": seconds,
            "audio": audio,
            "summary": summary[:1200],
            "link": link if link.startswith("https://") else "",
            "published": published,
        })
    out.sort(key=lambda b: -b["published"])
    if hourly:
        # One bulletin a day: the latest.
        days = set()
        out = [b for b in out if not (b["date"] in days or days.add(b["date"]))]
    return out[:LISTED]


def listed(lang):
    try:
        return json.loads((OUT / lang / "index.json").read_text(encoding="utf8"))
    except (OSError, ValueError):
        return []


def public(b):
    return {k: b[k] for k in ("id", "title", "date", "seconds", "audio", "summary", "link")}


def transcribe(model, path, lang):
    found, info = model.transcribe(str(path), language=lang, vad_filter=True, condition_on_previous_text=False)
    segments = [{"start": round(s.start, 1), "text": s.text.strip()} for s in found if s.text.strip()]
    return segments, info.duration


def main(argv):
    mode = argv[1] if len(argv) > 1 else "check"
    now = time.time()
    lists, todo, changed = {}, [], False
    for lang, sources in SOURCES.items():
        found = []
        for source in sources:
            before = [b for b in listed(lang) if b["id"].startswith(source["prefix"] + "-")]
            try:
                mine = bulletins(get(feed_url(source)), source["prefix"], now, source.get("hourly", False))
            except Exception as error:  # A source that is down keeps what it had, and must not stop the others.
                print(f"{lang}/{source['prefix']}: feed unavailable ({type(error).__name__})")
                found += before
                continue
            if source.get("hourly"):
                # An hourly bulletin is replaced once a day, not at every run: a listed one of today stays.
                today = time.strftime("%Y-%m-%d", time.gmtime(now))
                kept = [b for b in before if b["date"] == today and (OUT / f"{b['id']}.json").exists()]
                mine = kept or mine[:1]
            missing = [b for b in mine if source["transcribe"] and not (OUT / f"{b['id']}.json").exists()]
            todo += [(lang, b) for b in missing[:MAX_PER_RUN]]
            found += mine
            print(f"{lang}/{source['prefix']}: {len(mine)} recent bulletins, {len(missing)} without transcript")
        lists[lang] = found
        changed = changed or [public(b) for b in found] != listed(lang)

    if mode == "check":
        return 10 if todo else 11 if changed else 0

    for lang, found in lists.items():
        (OUT / lang).mkdir(parents=True, exist_ok=True)
        (OUT / lang / "index.json").write_text(json.dumps([public(b) for b in found], ensure_ascii=False, indent=1) + "\n", encoding="utf8")
    if todo and len(argv) > 2:
        from faster_whisper import WhisperModel

        model = WhisperModel(argv[2], device="cpu", compute_type="int8")
        for lang, b in todo:
            with tempfile.NamedTemporaryFile(suffix=".mp3") as audio:
                audio.write(get(b["audio"], timeout=300))
                audio.flush()
                started = time.time()
                segments, seconds = transcribe(model, audio.name, lang)
            if len(segments) < 3:
                print(f"{b['id']}: nothing usable heard, skipped")
                continue
            # A sponsor's message added after the bulletin is not part of it: the feed says how long the bulletin is.
            if b["seconds"] and seconds > b["seconds"] + 10:
                segments = [x for x in segments if x["start"] < b["seconds"] + 3]
            data = {"id": b["id"], "summary": b["summary"], "model": MODEL_NAME, "seconds": round(seconds), "segments": segments}
            (OUT / f"{b['id']}.json").write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf8")
            print(f"{b['id']}: {len(segments)} passages, {round(seconds)} s of audio in {round(time.time() - started)} s")
    # Transcripts of bulletins that left the lists are removed.
    keep = {b["id"] for found in lists.values() for b in found}
    for lang, sources in SOURCES.items():
        for source in sources:
            for path in OUT.glob(f"{source['prefix']}-*.json"):
                if lang in lists and path.stem not in keep:
                    path.unlink()
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))

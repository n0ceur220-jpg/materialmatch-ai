"""
Real photos of materials from Wikimedia Commons (free licenses, no API key).

find_image("aerated concrete block") -> {"url", "credit", "license", "page"} or None
Common materials use hand-picked photos (photo_catalog.py); others are searched.
Search results are cached in memory so each material is looked up only once.
"""

import asyncio
import re
from collections import OrderedDict

import httpx

import photo_catalog

API ="https://commons.wikimedia.org/w/api.php"
# Wikimedia asks every app to identify itself.
HEADERS = {"User-Agent": "MaterialMatchAI/1.0 (construction materials web app; github.com/n0ceur220-jpg)"}

# File names containing these words are usually not a photo of the material.
BAD_WORDS = re.compile(
    r"diagram|map|logo|plan|chart|drawing|scheme|icon|svg|pdf|plant|factory|museum|findid|dpla|stamp|coat of arms"
    r"|newspaper|advert|page|scan|poster|book|catalog|magazine|document|letter|text|label|manufactur",
    re.I,
)

# Old archive photos (years 1800-1969 in the file name) are rarely what we want.
OLD_PHOTO = re.compile(r"(18\d\d|19[0-6]\d)")

# Words that mean the same thing in photo captions.
SYNONYMS = {"steel": "metal", "roofing": "roof", "sheets": "sheet", "panels": "panel", "tiles": "tile", "blocks": "block"}

_cache = OrderedDict()
CACHE_SIZE = 500
# One Wikimedia request at a time, so a busy site isn't throttled.
_lock = asyncio.Lock()


def _stem(word):
    for end in ("ing", "es", "s"):
        if len(word) > 4 and word.endswith(end):
            return word[: -len(end)]
    return word


def _clean(html_text, limit=60):
    text = re.sub(r"<[^>]+>", " ", html_text or "")
    text = re.sub(r"\s+", " ", text).strip()
    return text[:limit]


def _score(title, words, width, height):
    """Higher is better. None = not a photo of this material, never use it."""
    name = title.lower()
    if BAD_WORDS.search(name) or OLD_PHOTO.search(name):
        return None
    matched = sum(1 for w in words if _stem(w) in name)
    # The file name must mention most of the search words, otherwise it's
    # probably something unrelated (better no photo than a wrong one).
    if matched < max(1, (len(words) + 1) // 2):
        return None
    score = matched * 3
    if width >= height:          # landscape photos fit the cards better
        score += 1
    if width < 800:
        score -= 2
    return score


async def find_image(query):
    """Hand-picked photo if the material is a common one (photo_catalog.py).
    Otherwise search: the full phrase, then shorter endings of it
    ("twin wall polycarbonate sheet" -> "polycarbonate sheet"; 1 word is too vague)."""
    picked = photo_catalog.pick(query.lower())
    if picked:
        return picked
    words = query.lower().split()
    tries = [" ".join(words[i:]) for i in range(0, max(1, len(words) - 1))]
    swapped = [SYNONYMS.get(w, w) for w in words]
    if swapped != words:
        tries.insert(1, " ".join(swapped))
    for q in tries:
        found = await _find_one(q)
        if found:
            return found
    return None


async def _find_one(query):
    key = query.lower().strip()
    if key in _cache:
        _cache.move_to_end(key)
        return _cache[key]

    params = {
        "action": "query", "format": "json", "generator": "search",
        "gsrsearch": f"{key} filetype:bitmap", "gsrnamespace": 6, "gsrlimit": 12,
        "prop": "imageinfo", "iiprop": "url|extmetadata|size|mime", "iiurlwidth": 800,
    }
    try:
        async with _lock:
            async with httpx.AsyncClient(timeout=15, headers=HEADERS) as client:
                response = await client.get(API, params=params)
            if response.status_code == 429:
                await asyncio.sleep(2)   # Wikimedia asked us to slow down
            response.raise_for_status()
            data = response.json()
    except (httpx.HTTPError, ValueError) as error:
        print(f"Wikimedia error: {type(error).__name__}")
        return None   # don't cache failures

    words = [w for w in re.findall(r"[a-z]+", key) if len(w) > 2]
    best, best_score = None, -99
    for page in (data.get("query") or {}).get("pages", {}).values():
        info = (page.get("imageinfo") or [{}])[0]
        if info.get("mime") not in ("image/jpeg", "image/png", "image/webp") or not info.get("thumburl"):
            continue
        s = _score(page.get("title", ""), words, info.get("width", 0), info.get("height", 0))
        if s is None:
            continue
        s -= page.get("index", 0) * 0.1   # Wikimedia's own ranking breaks ties
        if s > best_score:
            meta = info.get("extmetadata", {})
            best_score, best = s, {
                "url": info["thumburl"],
                "credit": _clean(meta.get("Artist", {}).get("value")).split(" (")[0].split(" I'd")[0] or "Wikimedia Commons",
                "license": _clean(meta.get("LicenseShortName", {}).get("value"), 30),
                "page": info.get("descriptionurl", ""),
            }

    _cache[key] = best
    if len(_cache) > CACHE_SIZE:
        _cache.popitem(last=False)
    return best

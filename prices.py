"""
Live material prices from Kazakh suppliers that publish a price list on their own website.

Very few do (most suppliers only quote on request), and the ones that do sell metal:
rebar, pipes, sheets, angles, channels. So:

- Their public price pages are read by this server, at most once every 6 hours.
  Each site's robots.txt allows these pages; requests say who we are (User-Agent).
- A price is shown exactly as the supplier wrote it, with the supplier's own price
  date (when it gives one), the time we read it and a link back to the page.
- Nothing is guessed. If a site changes or is down, its prices are simply left out
  (the last good copy is kept) and the page says so.
"""

import asyncio
import re
import time
from datetime import datetime
from html.parser import HTMLParser

import httpx

HEADERS = {"User-Agent": "MaterialMatchAI/1.0 (construction materials web app; github.com/n0ceur220-jpg)"}
TTL = 6 * 60 * 60   # seconds between reads of the suppliers' pages

IRON_GROUP = "https://iron-group.kz/prices"
METALLINVEST = "https://metallinvest.kz/price/"
# Sections of metallinvest's price list that matter for building (first page of each).
METALLINVEST_SECTIONS = ["armatura", "profnastil", "shveller", "ugolok-stalnoj", "truba-profilnaya"]

SOURCES = [
    {"id": "irongroup", "name": "Iron Group", "site": "iron-group.kz", "url": IRON_GROUP},
    {"id": "metallinvest", "name": "Metallinvest", "site": "metallinvest.kz", "url": METALLINVEST},
]

# A supplier's section name -> our product group (the page translates the groups).
# Checked in this order, so "профильная труба" is a profile pipe, not a plain pipe.
GROUPS = [
    ("rebar", ("арматур",)),
    ("profnastil", ("профнастил",)),
    ("pipe_profile", ("профил",)),
    ("pipe", ("труб",)),
    ("sheet", ("лист",)),
    ("angle", ("уголок",)),
    ("channel", ("швеллер",)),
    ("beam", ("балк", "двутавр")),
]

_cache = {"at": 0.0, "data": None}
_lock = asyncio.Lock()


# ---------------------------------------------------------------- reading tables
class _Tables(HTMLParser):
    """Collects the text of every table cell: tables -> rows -> cells."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.tables, self.row, self.cell, self.depth = [], None, None, 0

    def handle_starttag(self, tag, attrs):
        if tag == "table":
            self.tables.append([])
            self.depth += 1
        elif tag == "tr" and self.depth:
            self.row = []
        elif tag in ("td", "th") and self.row is not None:
            self.cell = []
        elif tag == "br" and self.cell is not None:
            self.cell.append(" ")

    def handle_endtag(self, tag):
        if tag in ("td", "th") and self.cell is not None and self.row is not None:
            self.row.append(" ".join("".join(self.cell).split()))
            self.cell = None
        elif tag == "tr" and self.row is not None:
            if any(self.row) and self.tables:
                self.tables[-1].append(self.row)
            self.row = None
        elif tag == "table" and self.depth:
            self.depth -= 1

    def handle_data(self, data):
        if self.cell is not None:
            self.cell.append(data)


def tables(html):
    parser = _Tables()
    parser.feed(html)
    return parser.tables


def money(text):
    """'от 295 000 ₸/т' -> (295000.0, 'т', True);  '263 ₸' -> (263.0, '', False);  no price -> None."""
    t = text.replace("\xa0", " ").replace(" ", " ").strip()
    m = re.search(r"(\d[\d ]*(?:[.,]\d+)?)\s*₸\s*(?:/\s*([^\s|]+))?", t)
    if not m:
        return None
    try:
        value = float(m.group(1).replace(" ", "").replace(",", "."))
    except ValueError:
        return None
    if value <= 0:
        return None
    return value, (m.group(2) or "").strip(), t.lower().startswith("от")


def group_of(section):
    s = section.lower()
    for key, words in GROUPS:
        if any(w in s for w in words):
            return key
    return "other"


def iso_date(text):
    """'16.11.2026' -> '2026-11-16' (None if it isn't a date)."""
    try:
        return datetime.strptime(text.strip(), "%d.%m.%Y").date().isoformat()
    except ValueError:
        return None


# ---------------------------------------------------------------- the two suppliers
def parse_iron_group(html):
    """Columns: name + GOST | size | price per tonne | length | kg per metre | price per metre / piece.
    A row with a single cell starts a new section (Арматура, Лист, ...)."""
    items, section = [], ""
    for table in tables(html):
        for row in table:
            if len(row) == 1:
                section = row[0]
                continue
            if len(row) < 6 or row[0].lower().startswith("наименование"):
                continue
            name_std, size, per_ton, length, _kg_m, per_unit = row[:6]
            ton, unit = money(per_ton), money(per_unit)
            if not ton and not unit:
                continue
            name, _, std = name_std.partition("ГОСТ")
            main, alt = (ton, unit) if ton else (unit, None)
            items.append({
                "src": "irongroup", "group": group_of(section or name), "section": section,
                "name": name.strip() or name_std, "std": ("ГОСТ " + std.strip()) if std.strip() else "",
                "size": size, "length": length if length not in ("—", "-") else "",
                "price": main[0], "unit": "т" if ton else "м / шт", "from": main[2],
                "price2": alt[0] if alt else None, "unit2": "м / шт" if alt else "",
                "date": None, "url": IRON_GROUP,
            })
    return items


def parse_metallinvest(html, url):
    """Columns: product | section | GOST/TU | size | length | weight | unit | price from | price date."""
    items = []
    for table in tables(html):
        for row in table:
            if len(row) < 9 or row[0] == "Товар":
                continue
            name, section, std, size, length, _mass, unit, price, date = row[:9]
            p = money(price)
            if not p:
                continue
            items.append({
                "src": "metallinvest", "group": group_of(section or name), "section": section,
                "name": name, "std": std if std not in ("—", "-") else "",
                "size": size if size not in ("—", "-") and size != name else "",
                "length": length if length not in ("—", "-") else "",
                "price": p[0], "unit": p[1] or unit, "from": p[2],
                "price2": None, "unit2": "",
                "date": iso_date(date), "url": url,
            })
    return items


async def _get(client, url):
    res = await client.get(url)
    res.raise_for_status()
    return res.text


async def _read_all():
    sources = {s["id"]: {**s, "ok": False, "count": 0} for s in SOURCES}
    items = []
    async with httpx.AsyncClient(timeout=20, headers=HEADERS, follow_redirects=True) as client:
        try:
            got = parse_iron_group(await _get(client, IRON_GROUP))
            items += got
            sources["irongroup"].update(ok=bool(got), count=len(got))
        except httpx.HTTPError as error:
            print(f"Prices: iron-group.kz: {error}")

        got_all = []
        for section in METALLINVEST_SECTIONS:   # one page after another, gently
            url = f"{METALLINVEST}?section={section}"
            try:
                got_all += parse_metallinvest(await _get(client, url), url)
            except httpx.HTTPError as error:
                print(f"Prices: metallinvest.kz {section}: {error}")
            await asyncio.sleep(0.4)
        items += got_all
        sources["metallinvest"].update(ok=bool(got_all), count=len(got_all))
    return items, list(sources.values())


async def prices():
    """{"updated": unix time, "sources": [...], "items": [...]} - read at most once every TTL seconds."""
    async with _lock:
        if _cache["data"] and time.time() - _cache["at"] < TTL:
            return _cache["data"]
        items, sources = await _read_all()
        old = _cache["data"]
        if old:
            # a supplier failed this time: keep its last good prices instead of showing nothing
            for s in sources:
                if not s["ok"]:
                    kept = [i for i in old["items"] if i["src"] == s["id"]]
                    if kept:
                        items += kept
                        s.update(ok=True, count=len(kept), stale=True)
        data = {"updated": int(time.time()), "sources": sources, "items": items}
        # retry sooner (10 min) if nothing at all could be read
        _cache.update(at=time.time() - (TTL - 600 if not items else 0), data=data)
        return data

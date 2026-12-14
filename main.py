"""
MaterialMatch AI - web app backend (FastAPI).

Run locally:   .venv\\Scripts\\python main.py   ->  http://localhost:8000
On Render:     started by render.yaml (uvicorn main:app)

The server keeps no data: history lives in each user's own browser,
so nothing is lost when a free host restarts the app.
"""

import html
import json
import os
import re
import time
from collections import defaultdict, deque
from decimal import Decimal, InvalidOperation
from pathlib import Path
from typing import Literal

import uvicorn
from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

import images
import prices
import prompts
import weather
from ai import VISION_MODEL, AIError, ask_ai, ask_ai_json

STATIC_DIR = Path(__file__).with_name("static")
LEGAL_DIR = Path(__file__).with_name("legal")

Lang = Literal["ru", "kk", "en"]

# Official climate numbers per town (the AI is given these, it does not invent them).
CITIES = {c["id"]: c for c in json.loads((STATIC_DIR / "climate.json").read_text(encoding="utf-8"))["cities"]}

app = FastAPI(title="MaterialMatch AI")
# Compress text responses (scripts, styles, cat animations, AI answers): much faster on phones.
app.add_middleware(GZipMiddleware, minimum_size=1000)


@app.middleware("http")
async def no_stale_pages(request: Request, call_next):
    """Make browsers re-check the page and scripts, so updates show up at once."""
    response = await call_next(request)
    if request.url.path == "/" or request.url.path.startswith("/static/"):
        response.headers["Cache-Control"] = "no-cache"
    return response


# The original site only: the API answers on its own address (and on this computer for
# development). A copy put up somewhere else gets "not_this_site" (the page checks too, app.js).
HOME_HOSTS = {"materialmatch-ai.onrender.com", "localhost", "127.0.0.1"}


@app.middleware("http")
async def only_this_site(request: Request, call_next):
    if request.url.path.startswith("/api/"):
        host = (request.headers.get("host") or "").rsplit(":", 1)[0].strip("[]").lower()
        if host not in HOME_HOSTS:
            return JSONResponse({"detail": "not_this_site"}, status_code=403)
    return await call_next(request)


# ==================================================
# USAGE LIMIT
# Protects your Groq key: each visitor (by IP address) can make at most
# AI_LIMIT AI requests per AI_WINDOW seconds. Change in Render's
# environment settings if needed.
# ==================================================

AI_LIMIT = int(os.getenv("AI_LIMIT", "30"))
AI_WINDOW = int(os.getenv("AI_WINDOW", "600"))   # 10 minutes
_recent_calls = defaultdict(deque)
_last_sweep = 0.0


def client_ip(request: Request):
    # Render (and most hosts) put the real visitor IP in X-Forwarded-For.
    forwarded = request.headers.get("x-forwarded-for", "")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


def _limit(request, bucket, limit, window):
    global _last_sweep
    now = time.monotonic()
    # Once a minute, forget visitors with no recent requests, so IP addresses
    # are only kept in memory for a short time (see the privacy policy).
    if now - _last_sweep > 60:
        _last_sweep = now
        oldest = now - max(AI_WINDOW, 600)
        for key in [k for k, c in _recent_calls.items() if not c or c[-1] < oldest]:
            del _recent_calls[key]
    calls = _recent_calls[(bucket, client_ip(request))]
    while calls and now - calls[0] > window:
        calls.popleft()
    if len(calls) >= limit:
        raise HTTPException(status_code=429, detail="too_many_requests")
    calls.append(now)


def ai_rate_limit(request: Request):
    _limit(request, "ai", AI_LIMIT, AI_WINDOW)


def image_rate_limit(request: Request):
    _limit(request, "img", 150, 600)


# ==================================================
# HELPERS
# ==================================================

def no_long_dashes(value):
    """'a — b' -> 'a - b'. The AI is told not to use long dashes; this catches the rest.
    Dashes inside number ranges ('5–10') are kept."""
    return re.sub(r"\s+[—–]\s+", " - ", value).replace("—", "-")


def text(value, limit=600):
    """Safe string from whatever the AI returned."""
    if value is None:
        return ""
    return no_long_dashes(str(value).strip())[:limit]


def text_list(value, limit=6):
    if isinstance(value, str):
        value = [value]
    if not isinstance(value, list):
        return []
    return [text(v, 300) for v in value if text(v)][:limit]


async def call_ai(messages, as_json=False, model=None, max_tokens=4096):
    """Call the AI and turn failures into a clean HTTP error for the browser."""
    try:
        if as_json:
            return await ask_ai_json(messages, model=model, max_tokens=max_tokens)
        return await ask_ai(messages, model=model, max_tokens=max_tokens)
    except AIError as error:
        print(f"AI error: {error}")
        raise HTTPException(status_code=502, detail="ai_unavailable")


def parse_number(value):
    """'12 000 тг/шт' -> Decimal('12000'); returns None if no number."""
    normalized = re.sub(r"\s+", "", str(value))
    match = re.search(r"\d+(?:[.,]\d+)?", normalized)
    if not match:
        return None
    try:
        return Decimal(match.group(0).replace(",", "."))
    except InvalidOperation:
        return None


def plain(answer):
    """Remove Markdown symbols the AI sometimes adds anyway (**bold**, # headings)."""
    answer = re.sub(r"\*\*(.+?)\*\*", r"\1", answer)
    answer = re.sub(r"^#{1,6}\s*", "", answer, flags=re.M)
    return no_long_dashes(answer)


def image_query(value):
    """Short English photo search words from the AI, letters and spaces only."""
    return re.sub(r"[^a-z ]", "", text(value, 60).lower()).strip()


def best_of(raw):
    best = raw.get("best") if isinstance(raw.get("best"), dict) else {}
    return {"name": text(best.get("name"), 100), "reason": text(best.get("reason"))}


# ==================================================
# REQUEST MODELS (input validation)
# ==================================================

class Project(BaseModel):
    building: str = Field(min_length=1, max_length=200)
    purpose: str = Field(min_length=1, max_length=200)
    area: str = Field(min_length=1, max_length=100)
    budget: str = Field(min_length=1, max_length=100)
    appearance: str = Field(min_length=1, max_length=300)


class SelectRequest(BaseModel):
    lang: Lang
    project: Project


class AnalogRequest(BaseModel):
    lang: Lang
    material: str = Field(min_length=1, max_length=200)
    preferences: str = Field(min_length=1, max_length=300)


class CompareRequest(BaseModel):
    lang: Lang
    project: Project
    materials: list[str] = Field(min_length=2, max_length=3)


class EstimateRequest(BaseModel):
    material: str = Field(min_length=1, max_length=200)
    quantity: str = Field(min_length=1, max_length=100)
    price: str = Field(min_length=1, max_length=100)


class ChatMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=4000)


class ChatRequest(BaseModel):
    lang: Lang
    messages: list[ChatMessage] = Field(min_length=1, max_length=30)
    # Short summary of the user's current project, so the cat can refer to it.
    context: str = Field(default="", max_length=3000)


class ClimateRequest(BaseModel):
    lang: Lang
    city: str = Field(min_length=1, max_length=40)
    materials: list[str] = Field(min_length=1, max_length=6)


class PhotoRequest(BaseModel):
    lang: Lang
    # The photo as a data URL (the browser shrinks it to ~1280 px first).
    image: str = Field(min_length=100, max_length=5_000_000)
    question: str = Field(default="", max_length=500)


# ==================================================
# API
# ==================================================

@app.post("/api/select", dependencies=[Depends(ai_rate_limit)])
async def select_materials(req: SelectRequest):
    """AI picks up to 3 materials for the project."""
    raw = await call_ai(
        [
            {"role": "system", "content": prompts.system_prompt(req.lang)},
            {"role": "user", "content": prompts.select_prompt(req.project.model_dump())},
        ],
        as_json=True,
    )

    options = []
    for item in (raw.get("options") or [])[:3]:
        if isinstance(item, dict) and text(item.get("name")):
            options.append({
                "name": text(item.get("name"), 100),
                "description": text(item.get("description")),
                "pros": text_list(item.get("pros")),
                "cons": text_list(item.get("cons")),
                "why": text(item.get("why")),
                "image_query": image_query(item.get("image_query")),
            })
    if not options:
        raise HTTPException(status_code=502, detail="ai_bad_answer")

    return {"options": options, "best": best_of(raw)}


@app.post("/api/analogs", dependencies=[Depends(ai_rate_limit)])
async def find_analogs(req: AnalogRequest):
    raw = await call_ai(
        [
            {"role": "system", "content": prompts.system_prompt(req.lang)},
            {"role": "user", "content": prompts.analogs_prompt(req.material, req.preferences)},
        ],
        as_json=True,
    )

    analogs = []
    for item in (raw.get("analogs") or [])[:3]:
        if isinstance(item, dict) and text(item.get("name")):
            analogs.append({
                "name": text(item.get("name"), 100),
                "differences": text(item.get("differences")),
                "pros": text_list(item.get("pros")),
                "cons": text_list(item.get("cons")),
                "when": text(item.get("when")),
                "image_query": image_query(item.get("image_query")),
            })
    if not analogs:
        raise HTTPException(status_code=502, detail="ai_bad_answer")

    return {"analogs": analogs, "best": best_of(raw)}


@app.post("/api/compare", dependencies=[Depends(ai_rate_limit)])
async def compare_options(req: CompareRequest):
    """Compare the options the browser sends (from the user's last selection)."""
    options = [{"name": m[:100]} for m in req.materials]
    answer = await call_ai([
        {"role": "system", "content": prompts.system_prompt(req.lang)},
        {"role": "user", "content": prompts.compare_prompt(req.project.model_dump(), options)},
    ])
    return {"answer": plain(answer), "materials": req.materials}


@app.post("/api/estimate")
async def estimate(req: EstimateRequest):
    """
    Simple cost estimate: quantity x unit price.
    Done with exact maths on the server (no AI), so numbers are never invented.
    """
    quantity = parse_number(req.quantity)
    price = parse_number(req.price)

    total = None
    if quantity is not None and price is not None:
        total = (quantity * price).quantize(Decimal("0.01"))

    return {
        "material": req.material,
        "quantity": req.quantity,
        "price": req.price,
        "total": str(total) if total is not None else None,
    }


@app.post("/api/climate", dependencies=[Depends(ai_rate_limit)])
async def climate_check(req: ClimateRequest):
    """AI checks the chosen materials against the official climate numbers of a city."""
    city = CITIES.get(req.city)
    if not city:
        raise HTTPException(status_code=400, detail="bad_city")
    materials = [m.strip()[:200] for m in req.materials if m.strip()]
    if not materials:
        raise HTTPException(status_code=422, detail="required")

    raw = await call_ai(
        [
            {"role": "system", "content": prompts.system_prompt(req.lang)},
            {"role": "user", "content": prompts.climate_prompt(city, materials)},
        ],
        as_json=True,
    )
    verdicts = []
    for item in (raw.get("verdicts") or [])[:6]:
        if isinstance(item, dict) and text(item.get("name")):
            verdict = str(item.get("verdict", "")).strip().lower()
            verdicts.append({
                "name": text(item.get("name"), 100),
                "verdict": verdict if verdict in ("ok", "check", "bad") else "check",
                "reason": text(item.get("reason")),
                "tip": text(item.get("tip")),
            })
    if not verdicts:
        raise HTTPException(status_code=502, detail="ai_bad_answer")
    return {"city": req.city, "verdicts": verdicts, "summary": text(raw.get("summary"), 700)}


@app.get("/api/weather", dependencies=[Depends(image_rate_limit)])
async def live_weather():
    """Weather right now + the next 3 days for every climate town (Open-Meteo, reused for 15 min)."""
    towns = [{"id": c["id"], "lat": c["lat"], "lon": c["lon"]} for c in CITIES.values()]
    try:
        return await weather.weather(towns)
    except RuntimeError as error:
        print(f"Weather error: {error}")
        # Not an error for the page: it asks Open-Meteo itself instead (fallback). "reason" says why,
        # e.g. 429 = Open-Meteo's limit for this server's shared internet address.
        status = re.search(r"'(\d{3}) ", str(error))
        reason = status.group(1) if status else type(error.__cause__).__name__ if error.__cause__ else "error"
        return {"fallback": True, "reason": reason}


@app.get("/api/prices", dependencies=[Depends(image_rate_limit)])
async def live_prices():
    """Prices from the suppliers' own price lists (read at most every 6 hours, see prices.py)."""
    return await prices.prices()


@app.post("/api/chat", dependencies=[Depends(ai_rate_limit)])
async def chat(req: ChatRequest):
    """Free-form conversation with the AI assistant."""
    messages = [{
        "role": "system",
        "content": prompts.system_prompt(req.lang) + prompts.CHAT_EXTRA
        + prompts.CAT_PERSONA + prompts.chat_context(req.context),
    }]
    # Only send the last 12 messages to keep requests small and fast.
    messages += [m.model_dump() for m in req.messages[-12:]]
    return {"answer": plain(await call_ai(messages))}


@app.post("/api/photo", dependencies=[Depends(ai_rate_limit)])
async def analyze_photo(req: PhotoRequest):
    """AI looks at a photo of a material / wall / defect and gives advice."""
    if not re.match(r"^data:image/(jpeg|png|webp);base64,", req.image):
        raise HTTPException(status_code=400, detail="bad_image")

    raw = await call_ai(
        [
            {"role": "system", "content": prompts.system_prompt(req.lang)},
            {"role": "user", "content": [
                {"type": "text", "text": prompts.PHOTO_PROMPT.format(question=req.question or "-")},
                {"type": "image_url", "image_url": {"url": req.image}},
            ]},
        ],
        as_json=True,
        model=VISION_MODEL,
        # The free Groq tier allows only ~1000 output tokens/min for this model.
        max_tokens=900,
    )
    result = {
        "material": text(raw.get("material"), 150),
        "description": text(raw.get("description")),
        "condition": text(raw.get("condition")),
        "problems": text_list(raw.get("problems")),
        "recommendations": text_list(raw.get("recommendations")),
        "answer": text(raw.get("answer"), 1200),
    }
    if not (result["material"] or result["description"]):
        raise HTTPException(status_code=502, detail="ai_bad_answer")
    return result


@app.get("/api/image", dependencies=[Depends(image_rate_limit)])
async def material_image(q: str):
    """A real photo of a material from Wikimedia Commons (or null)."""
    q = re.sub(r"[^a-z ]", "", q.lower()).strip()[:60]
    if len(q) < 3:
        raise HTTPException(status_code=400, detail="bad_query")
    return {"image": await images.find_image(q)}


@app.get("/healthz")
async def healthz():
    return {"ok": True}


# ==================================================
# WEB PAGE
# ==================================================

app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")


@app.get("/")
async def index():
    return FileResponse(STATIC_DIR / "index.html")


@app.get("/sw.js", include_in_schema=False)
async def service_worker():
    """The app's service worker (static/sw.js). Served from the root so it covers the whole site."""
    return FileResponse(STATIC_DIR / "sw.js", media_type="text/javascript", headers={"Cache-Control": "no-cache"})


@app.get("/manifest.webmanifest", include_in_schema=False)
async def manifest():
    """App name, colours and icons, so phones and PCs can install the site as an app."""
    return FileResponse(STATIC_DIR / "manifest.webmanifest", media_type="application/manifest+json",
                        headers={"Cache-Control": "no-cache"})


@app.get("/favicon.ico", include_in_schema=False)
async def favicon():
    return FileResponse(STATIC_DIR / "icons" / "favicon.ico", headers={"Cache-Control": "public, max-age=86400"})


# Privacy policy and terms (legal/*.html, each in 3 languages).
# The owner's contact comes from the CONTACT setting on Render (an email address
# or an https:// link), so it is not stored in Git. Without it, the contact lines are left out.
CONTACT = os.getenv("CONTACT", "").strip()[:200]


def contact_html():
    if not CONTACT:
        return ""
    safe = html.escape(CONTACT, quote=True)
    if re.fullmatch(r"[^@\s]+@[^@\s]+\.[A-Za-z]{2,}", CONTACT):
        return f'<a href="mailto:{safe}">{safe}</a>'
    if CONTACT.startswith("https://"):
        return f'<a href="{safe}" rel="noopener">{safe}</a>'
    return safe


def legal_page(name):
    page = (LEGAL_DIR / f"{name}.html").read_text(encoding="utf-8")
    contact = contact_html()
    if contact:
        page = page.replace("{{contact}}", contact)
    else:
        page = re.sub(r"<!--contact-->.*?<!--/contact-->", "", page, flags=re.S)
    return HTMLResponse(page, headers={"Cache-Control": "no-cache"})


@app.get("/privacy")
async def privacy():
    return legal_page("privacy")


@app.get("/terms")
async def terms():
    return legal_page("terms")


if __name__ == "__main__":
    print("MaterialMatch AI is running -> http://localhost:8000")
    uvicorn.run(app, host="127.0.0.1", port=int(os.getenv("PORT", "8000")))

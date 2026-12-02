"""
MaterialMatch AI - web app backend (FastAPI).

Start it with:   .venv\\Scripts\\python main.py
Then open:       http://localhost:8000
"""

import re
from contextlib import asynccontextmanager
from decimal import Decimal, InvalidOperation
from pathlib import Path
from typing import Literal

import uvicorn
from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

import database as db
import prompts
from ai import AIError, ask_ai, ask_ai_json

STATIC_DIR = Path(__file__).with_name("static")

Lang = Literal["ru", "kk", "en"]
# The browser makes a random id per device and stores it, so each visitor
# gets their own history without needing a login.
UserId = Field(min_length=8, max_length=64, pattern=r"^[A-Za-z0-9\-]+$")


@asynccontextmanager
async def lifespan(app):
    db.init_db()
    print("MaterialMatch AI is running -> http://localhost:8000")
    yield


app = FastAPI(title="MaterialMatch AI", lifespan=lifespan)


# ==================================================
# HELPERS
# ==================================================

def text(value, limit=600):
    """Safe string from whatever the AI returned."""
    if value is None:
        return ""
    return str(value).strip()[:limit]


def text_list(value, limit=6):
    if isinstance(value, str):
        value = [value]
    if not isinstance(value, list):
        return []
    return [text(v, 300) for v in value if text(v)][:limit]


async def call_ai(messages, as_json=False):
    """Call the AI and turn failures into a clean HTTP error for the browser."""
    try:
        if as_json:
            return await ask_ai_json(messages)
        return await ask_ai(messages)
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
    user_id: str = UserId
    lang: Lang
    project: Project


class ChooseRequest(BaseModel):
    user_id: str = UserId
    material: str = Field(min_length=1, max_length=200)
    project: Project


class AnalogRequest(BaseModel):
    user_id: str = UserId
    lang: Lang
    material: str = Field(min_length=1, max_length=200)
    preferences: str = Field(min_length=1, max_length=300)


class CompareRequest(BaseModel):
    user_id: str = UserId
    lang: Lang


class EstimateRequest(BaseModel):
    user_id: str = UserId
    material: str = Field(min_length=1, max_length=200)
    quantity: str = Field(min_length=1, max_length=100)
    price: str = Field(min_length=1, max_length=100)


class ChatMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=4000)


class ChatRequest(BaseModel):
    user_id: str = UserId
    lang: Lang
    messages: list[ChatMessage] = Field(min_length=1, max_length=30)


# ==================================================
# API
# ==================================================

@app.post("/api/select")
async def select_materials(req: SelectRequest):
    """AI picks up to 3 materials for the project."""
    project = req.project.model_dump()
    raw = await call_ai(
        [
            {"role": "system", "content": prompts.system_prompt(req.lang)},
            {"role": "user", "content": prompts.select_prompt(project)},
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
            })
    if not options:
        raise HTTPException(status_code=502, detail="ai_bad_answer")

    best = raw.get("best") if isinstance(raw.get("best"), dict) else {}
    result = {
        "options": options,
        "best": {"name": text(best.get("name"), 100), "reason": text(best.get("reason"))},
    }
    db.save_search(req.user_id, "select", project, result)
    return result


@app.post("/api/choose")
async def choose_material(req: ChooseRequest):
    """Save the material the user picked."""
    db.save_selection(req.user_id, req.material, req.project.model_dump())
    return {"ok": True}


@app.post("/api/analogs")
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
            })
    if not analogs:
        raise HTTPException(status_code=502, detail="ai_bad_answer")

    best = raw.get("best") if isinstance(raw.get("best"), dict) else {}
    result = {
        "analogs": analogs,
        "best": {"name": text(best.get("name"), 100), "reason": text(best.get("reason"))},
    }
    db.save_search(
        req.user_id, "analogs",
        {"material": req.material, "preferences": req.preferences}, result,
    )
    return result


@app.post("/api/compare")
async def compare_options(req: CompareRequest):
    """Compare the options from this user's latest material selection."""
    import json

    last = db.get_last_search(req.user_id, "select")
    if not last:
        raise HTTPException(status_code=404, detail="no_selection")

    project = last["query"]
    options = json.loads(last["answer"]).get("options", [])
    if len(options) < 2:
        raise HTTPException(status_code=400, detail="not_enough_options")

    answer = await call_ai([
        {"role": "system", "content": prompts.system_prompt(req.lang)},
        {"role": "user", "content": prompts.compare_prompt(project, options)},
    ])
    db.save_search(req.user_id, "compare", project, answer)
    return {"answer": answer, "materials": [o["name"] for o in options]}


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

    result = {
        "material": req.material,
        "quantity": req.quantity,
        "price": req.price,
        "total": str(total) if total is not None else None,
    }
    db.save_search(req.user_id, "estimate", req.model_dump(exclude={"user_id"}), result)
    return result


@app.post("/api/chat")
async def chat(req: ChatRequest):
    """Free-form conversation with the AI assistant."""
    messages = [{
        "role": "system",
        "content": prompts.system_prompt(req.lang) + prompts.CHAT_EXTRA,
    }]
    # Only send the last 12 messages to keep requests small and fast.
    messages += [m.model_dump() for m in req.messages[-12:]]

    answer = await call_ai(messages)
    db.save_search(req.user_id, "chat", {"question": req.messages[-1].content}, answer)
    return {"answer": answer}


@app.get("/api/history")
async def history(user_id: str):
    if not re.fullmatch(r"[A-Za-z0-9\-]{8,64}", user_id):
        raise HTTPException(status_code=400, detail="bad_user")
    return {"items": db.get_history(user_id)}


# ==================================================
# WEB PAGE
# ==================================================

app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")


@app.get("/")
async def index():
    return FileResponse(STATIC_DIR / "index.html")


if __name__ == "__main__":
    uvicorn.run(app, host="127.0.0.1", port=8000)

"""
Talks to the AI (Groq, OpenAI-compatible API).

Settings come from the .env file:
    GROQ_API_KEY = your key from https://console.groq.com/keys
    GROQ_MODEL   = model name (default: openai/gpt-oss-120b)
    VISION_MODEL = model that can read photos (default: qwen/qwen3.8-27b)
"""

import json
import os
import re

import httpx
from dotenv import load_dotenv

load_dotenv()

GROQ_URL = "https://api.groq.com/openai/v1/chat/completions"
GROQ_API_KEY = os.getenv("GROQ_API_KEY", "")
GROQ_MODEL = os.getenv("GROQ_MODEL", "openai/gpt-oss-120b")
VISION_MODEL = os.getenv("VISION_MODEL", "qwen/qwen3.8-27b")


class AIError(Exception):
    """Raised when the AI can't be reached or returns nothing useful."""


async def ask_ai(messages, as_json=False, temperature=0.4, model=None, max_tokens=4096):
    """
    Send a list of chat messages to the AI and return its reply text.
    messages = [{"role": "system"|"user"|"assistant", "content": "..."}]
    as_json=True asks the model to reply with a JSON object.
    """
    if not GROQ_API_KEY:
        raise AIError("GROQ_API_KEY is not set in the .env file.")

    payload = {
        "model": model or GROQ_MODEL,
        "messages": messages,
        "temperature": temperature,
        "max_tokens": max_tokens,
    }
    if as_json:
        payload["response_format"] = {"type": "json_object"}

    try:
        async with httpx.AsyncClient(timeout=60) as client:
            response = await client.post(
                GROQ_URL,
                headers={"Authorization": f"Bearer {GROQ_API_KEY}"},
                json=payload,
            )
    except httpx.HTTPError as error:
        raise AIError(f"Network error: {type(error).__name__}") from error

    if response.status_code != 200:
        # Log the details on the server, never send the key back to the browser.
        print(f"Groq error {response.status_code}: {response.text[:500]}")
        raise AIError(f"AI service returned status {response.status_code}.")

    try:
        text = response.json()["choices"][0]["message"]["content"] or ""
    except (KeyError, IndexError, ValueError) as error:
        raise AIError("Unexpected reply format from the AI.") from error

    # Some models "think out loud" inside <think> tags - drop that part.
    text = re.sub(r"<think>.*?</think>", "", text, flags=re.S).strip()
    if not text:
        raise AIError("The AI returned an empty reply.")
    return text


async def ask_ai_json(messages, model=None, max_tokens=4096):
    """Like ask_ai, but parses the reply as JSON. Returns a dict."""
    text = await ask_ai(messages, as_json=True, temperature=0.3, model=model, max_tokens=max_tokens)
    try:
        data = json.loads(text)
    except json.JSONDecodeError:
        # Fall back to the first {...} block if the model added extra words.
        match = re.search(r"\{.*\}", text, flags=re.S)
        try:
            data = json.loads(match.group(0)) if match else None
        except json.JSONDecodeError:
            data = None
        if data is None:
            raise AIError("The AI reply was not valid JSON.")
    if not isinstance(data, dict):
        raise AIError("The AI reply was not a JSON object.")
    return data

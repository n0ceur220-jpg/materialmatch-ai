"""
Live weather for the climate towns, from Open-Meteo (open-meteo.com).

- Free and without a key for non-commercial use; the data is CC BY 4.0
  (credited on the page next to the numbers).
- One request covers all 19 towns, and the answer is reused for 15 minutes,
  so the service is asked at most ~100 times a day, however many people visit.
- Visitors' browsers never talk to Open-Meteo, only this server does
  (so their IP addresses are not passed on).
"""

import asyncio
import time

import httpx

URL = "https://api.open-meteo.com/v1/forecast"
HEADERS = {"User-Agent": "MaterialMatchAI/1.0 (construction materials web app; github.com/n0ceur220-jpg)"}
TTL = 15 * 60   # seconds one answer is reused

CURRENT = ("temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,"
           "wind_speed_10m,wind_gusts_10m,precipitation,is_day")
DAILY = "weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,wind_gusts_10m_max"

_cache = {"at": 0.0, "data": None}
_lock = asyncio.Lock()


def _num(value, digits=1):
    try:
        return round(float(value), digits)
    except (TypeError, ValueError):
        return None


def _code(value):
    try:
        return int(value)
    except (TypeError, ValueError):
        return None


def _town(raw):
    """One town's answer -> the few numbers the page shows."""
    cur = raw.get("current") or {}
    daily = raw.get("daily") or {}

    def day_value(key, i):
        values = daily.get(key) or []
        return values[i] if i < len(values) else None

    days = [{
        "date": str(day),
        "code": _code(day_value("weather_code", i)),
        "max": _num(day_value("temperature_2m_max", i)),
        "min": _num(day_value("temperature_2m_min", i)),
        "rain": _num(day_value("precipitation_sum", i)),
        "gusts": _num(day_value("wind_gusts_10m_max", i)),
    } for i, day in enumerate((daily.get("time") or [])[:4])]

    return {
        "time": str(cur.get("time", "")),          # local time of the reading, e.g. 2026-12-13T12:45
        "temp": _num(cur.get("temperature_2m")),
        "feels": _num(cur.get("apparent_temperature")),
        "humidity": _num(cur.get("relative_humidity_2m"), 0),
        "code": _code(cur.get("weather_code")),     # WMO weather code (0 clear ... 99 storm)
        "wind": _num(cur.get("wind_speed_10m")),    # m/s
        "gusts": _num(cur.get("wind_gusts_10m")),   # m/s
        "rain": _num(cur.get("precipitation")),     # mm in the last hour
        "day": bool(cur.get("is_day", 1)),
        "days": days,                               # today + the next 3 days
    }


async def weather(towns):
    """towns: [{"id", "lat", "lon"}, ...]. Returns {"updated": unix time, "towns": {id: {...}}}.
    Raises RuntimeError if the service can't be reached and nothing is saved yet."""
    async with _lock:
        if _cache["data"] and time.time() - _cache["at"] < TTL:
            return _cache["data"]
        params = {
            "latitude": ",".join(str(t["lat"]) for t in towns),
            "longitude": ",".join(str(t["lon"]) for t in towns),
            "current": CURRENT,
            "daily": DAILY,
            "forecast_days": 4,
            "wind_speed_unit": "ms",
            "timezone": "auto",
        }
        try:
            async with httpx.AsyncClient(timeout=15, headers=HEADERS) as client:
                res = await client.get(URL, params=params)
                res.raise_for_status()
                raw = res.json()
        except (httpx.HTTPError, ValueError) as error:
            if _cache["data"]:   # the service hiccupped: keep showing the last answer
                return _cache["data"]
            raise RuntimeError(f"weather service: {error}") from error

        if isinstance(raw, dict):   # a single town comes back as one object, not a list
            raw = [raw]
        if not isinstance(raw, list) or len(raw) != len(towns):
            if _cache["data"]:
                return _cache["data"]
            raise RuntimeError("weather service: unexpected answer")

        data = {"updated": int(time.time()), "towns": {t["id"]: _town(r) for t, r in zip(towns, raw)}}
        _cache.update(at=time.time(), data=data)
        return data

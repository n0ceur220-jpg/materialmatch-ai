# MaterialMatch AI — web app

Web version of the MaterialMatch AI Telegram bot. Opens in any browser (PC or phone).

On first visit it asks for a language: **Қазақша / Русский / English**. The whole interface and every AI answer use that language. It can be changed any time in the top-right corner.

## Features
| Tab | What it does | Uses AI |
|---|---|---|
| Select | Picks up to 3 materials for a building/part, shows pros/cons, best option, "Choose" saves to history | yes |
| Analogs | Finds up to 3 analogs for a material | yes |
| Compare | Compares the options from your latest selection | yes |
| Estimate | Quantity × unit price, exact maths on the server | no (so numbers are never invented) |
| AI chat | Free conversation with a construction-materials assistant | yes |
| History | Materials you chose | no |

## Setup (once)
1. Get a free Groq API key: https://console.groq.com/keys (you can reuse the key from the bot's `ai.py`/`config.py`).
2. Open `.env` and paste it after `GROQ_API_KEY=`.

## Run
Double-click `run.bat`, or in PowerShell:
```
.venv\Scripts\python main.py
```
Then open http://localhost:8000

## Files
- `main.py` — web server and API (FastAPI)
- `ai.py` — talks to Groq
- `prompts.py` — all AI instructions (edit here to change how the AI answers)
- `database.py` — SQLite history (`materialmatch.db`, created automatically)
- `static/` — the web page: `index.html`, `style.css`, `app.js`, `i18n.js` (all interface texts)

## Notes
- Each browser gets a random anonymous id, so history is per device. There is no login yet.
- `.env` and the database are excluded from Git.

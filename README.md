# MaterialMatch AI — web app

Web version of the MaterialMatch AI Telegram bot. Opens in any browser (PC or phone).

On first visit it asks for a language: **Қазақша / Русский / English**. The whole interface and every AI answer use that language. It can be changed any time in the top-right corner.

## Features
| Tab | What it does | Uses AI |
|---|---|---|
| Select | Picks up to 3 materials for a building/part, shows pros/cons, best option, "Choose" saves to History | yes |
| Analogs | Finds up to 3 analogs for a material | yes |
| Compare | Compares the options from your latest selection | yes |
| Estimate | Quantity × unit price, exact maths on the server | no (numbers are never invented) |
| AI chat | Free conversation with a construction-materials assistant | yes |
| History | Materials you chose (stored in your own browser) | no |

## Online (Render, free)
The app is hosted on Render's free plan using `render.yaml`.
- Every push to GitHub (`main` branch) redeploys automatically.
- The Groq key is set in Render → service → **Environment** (`GROQ_API_KEY`), never in Git.
- Free plan: the app sleeps after ~15 min without visitors; the first visit after that takes ~30–60 s.
- Usage limit: 30 AI requests per visitor per 10 minutes (`AI_LIMIT`, `AI_WINDOW` env vars).

## Run on your PC
1. Put your Groq key in `.env` after `GROQ_API_KEY=` (get one at https://console.groq.com/keys).
2. Double-click `run.bat`, or run `.venv\Scripts\python main.py`, then open http://localhost:8000

## Files
- `main.py` — web server and API (FastAPI). Keeps no data.
- `ai.py` — talks to Groq (model set by `GROQ_MODEL`, default `openai/gpt-oss-120b`)
- `prompts.py` — all AI instructions (edit here to change how the AI answers)
- `static/` — the web page: `index.html`, `style.css`, `app.js`, `i18n.js` (all interface texts)
- `render.yaml` — hosting settings for Render

## Notes
- History lives in each browser (localStorage): it's per device and is cleared if the user clears site data.
- `.env` is excluded from Git.

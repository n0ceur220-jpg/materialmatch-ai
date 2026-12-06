# MaterialMatch AI — web app

Web version of the MaterialMatch AI Telegram bot. Opens in any browser (PC or phone).

On first visit it asks for a language: **Қазақша / Русский / English**. The whole interface and every AI answer use that language. It can be changed any time in the top-right corner.

## Features
| Tab | What it does | Uses AI |
|---|---|---|
| Select | Picks up to 3 materials for a building/part, pros/cons, best option; "Choose" adds it to the project | yes |
| Analogs | Finds up to 3 analogs for a material | yes |
| Compare | Compares the options from the current project's selection | yes |
| Climate | Pick one of 19 Kazakh towns: shows its official design temperatures, heating season, January wind and earthquake intensity (`static/climate.json`, from SP RK 2.04-01-2017 and SP RK 2.03-30-2017*), then the AI rates each material for that town (suits / with conditions / not advised). The AI is given the numbers and never invents them. Material types in the hero categories have a "Check climate" button | yes |
| Calculator | Quantities for masonry (blocks/bricks), plaster, insulation, tiles, paint, concrete; "To estimate" pre-fills the estimate | no (exact maths) |
| Estimate | Quantity × unit price | no (exact maths) |
| Photo | Photo of a material / wall / defect → what it is, condition, problems, recommendations | yes (vision model) |
| Projects | Everything you do is auto-saved into the current project; several projects; share a project as a link | no |
| 🐱 Cat | Floating chubby grey cat "Bricky": shakes maracas when idle, naps on his back after 90 s, sticks his tongue out when clicked. Opens an AI chat that knows your current project. Every "Ask Bricky" button opens it too | yes |

### Look and feel
- Dark + yellow design. Section tabs sit in a floating "dock" that stays at the top while scrolling; the yellow pill stretches over to the tab you pick.
- Every section has a banner with a real material photo and a "How it works" card (3 steps + "Ask Bricky").
- Result cards show real photos of each material. Photos come from Wikimedia Commons, with the author and licence on every photo.
- While the AI works, a loading card shows Bricky curled up into a spinning ring.
- Bricky's dance, nap and the loading ring are Lottie animations, recoloured to his grey and the site's yellow.
- Moving scenery (`scene.js`): a night sky with stars and drifting pixel clouds behind the page, and a small building site under the hero (a crane swinging a pallet of bricks, swaying trees, a pixel Bricky walking back and forth). The header is a floating pill that hides while you scroll down and comes back when you scroll up. Big blocks fade in once, and cards, tiles and buttons respond smoothly. Everything stays still if the system asks for reduced motion.
- Installable app (PWA): an "Install app" button in the header. Chrome, Edge and Android open their install window; on iPhone/iPad it shows how to use Share → Add to Home Screen. The installed app opens full screen with Bricky's icon. `static/sw.js` (served at `/sw.js`) saves the app's own files on the device: it always loads the newest version from the server first and uses the saved copy only without internet, so the calculator, categories, climate numbers and projects work offline (AI features show "No internet"). App name, colours and icons: `static/manifest.webmanifest` (served at `/manifest.webmanifest`); icons are made by `tools/make_icons.py`. If you ever change which files the app needs, bump `CACHE` in `sw.js`.
- Demo sign-in (`account.js`): a name and an avatar colour, no password. It is kept only in the browser (never sent to the server); Bricky then greets you by name.

### How sharing works
The whole project is compressed **into the link** (after `#p=`), so nothing is stored on the server and links keep working after the free host restarts. Opening a link shows the project with a "Save to my projects" button. Photos themselves are not included (only the analysis text).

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
- `ai.py` — talks to Groq (`GROQ_MODEL` default `openai/gpt-oss-120b`; photos use `VISION_MODEL` default `qwen/qwen3.8-27b`)
- `prompts.py` — all AI instructions (edit here to change how the AI answers)
- `images.py` — finds a real photo for a material: the hand-picked list first, then a Wikimedia Commons search
- `photo_catalog.py` — the hand-picked photos (about 28 common materials). To swap a photo, change its `url`, `credit`, `license` and `page`; the `RULES` list decides which words map to which photo
- `static/` — the web page: `index.html`, `style.css`, `i18n.js` (all interface texts), `app.js` (core, select/analogs/compare/estimate, project store), `calc.js`, `climate.js` + `climate.json`, `photo.js`, `projects.js`, `cat.js`, `scene.js` (sky, building site, floating header), `account.js` (demo sign-in)
- `static/anim/` — Bricky's Lottie animations: `cat-dance.json` (maracas), `cat-sleep.json` (nap), `cat-loader.json` (loading ring)
- `static/vendor/lottie_light.min.js` — the Lottie player (lottie-web 5.13.0, MIT licence, see `LICENSE-lottie-web.md`). Loads a moment after the page, so it doesn't slow the first view
- `tools/prepare_cat_animations.py` — turns a downloaded Lottie file into one of the above (removes After Effects expressions, recolours to Bricky's grey, shrinks the file). Run e.g. `.venv\Scripts\python tools\prepare_cat_animations.py dance "C:\...\maracas cat.json"`
- `render.yaml` — hosting settings for Render

## Notes
- Projects live in each browser (localStorage): per device, cleared if the user clears site data. Use a share link to move a project to another device.
- Groq free tier: the photo model allows ~1000 output tokens per minute, i.e. about one photo analysis per minute for all users together.
- `.env` is excluded from Git.

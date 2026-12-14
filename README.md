# MaterialMatch AI: web app

Web version of the MaterialMatch AI Telegram bot. Opens in any browser (PC or phone) and installs as an app.

On first visit it asks for a language: **Қазақша / Русский / English**. The whole interface and every AI answer use that language. It can be changed any time (top bar on computers, Profile on phones).

## Screens
Four main screens, in the top bar on computers and in a bottom tab bar on phones (the professor's mock-up: black + red, dark and light theme):

| Screen | What it shows |
|---|---|
| Home | Search ("What do you want to build?": tools, materials, projects and towns; Enter with no match asks Bricky; the scan button opens Photo), "Continue working on a project" cards (real photos tinted red, menu: open / share / delete), the 8 tools, quick tools (Bricky, live weather in your town, live prices) |
| Projects | The current project and all others; share as a link |
| Library | Material categories (6 tiles with photos, 60 types): what each is, where it's used, price level, "Find analogs" / "Check climate" / "Ask Bricky" |
| Profile | Account (sign in / create / sign out / delete), language, theme (auto / dark / light), install the app, data sources, privacy and terms |

## Tools
| Tool | What it does | Uses AI |
|---|---|---|
| Select | Picks up to 3 materials for a building/part, pros/cons, best option; "Choose" adds it to the project | yes |
| Analogs | Finds up to 3 analogs for a material | yes |
| Compare | Compares the options from the current project's selection | yes |
| Climate | A real map of Kazakhstan with 19 towns. Tap a town: the map zooms in and a floating bubble shows the **live weather** (now + 3 days, with site notes such as winter concreting) and the official climate numbers (design temperatures, heating season, January wind, earthquake intensity). Then the AI rates each material for that town (suits / with conditions / not advised). The AI is given the numbers and never invents them | yes |
| Calculator | Quantities for masonry, plaster, insulation, tiles, paint, concrete; "To estimate" pre-fills the estimate | no (exact maths) |
| Estimate | Quantity × unit price | no (exact maths) |
| Photo | Photo of a material / wall / defect: what it is, condition, problems, recommendations | yes (vision model) |
| Prices | **Live prices** from suppliers' own price lists (rebar, profile and round pipe, sheet, corrugated sheet, angle, channel), searchable, with the supplier's price date and link; "To estimate" fills in the price. Plus suppliers to ask for a quote for everything else | no |

When an answer is ready, the page scrolls to it and it glows red for a moment (`revealResult` in `app.js`).

The floating chubby grey cat **Bricky** stays: shakes maracas when idle, naps after 90 s, sticks his tongue out when clicked, and opens an AI chat that knows your current project. The red brick cube is the logo and app icon.

## Live data, and where it comes from
- **Climate numbers**: `static/climate.json`, from SP RK 2.04-01-2017 "Building climatology" (tables 3.1, 3.2) and SP RK 2.03-30-2017* annex B (earthquakes). Town coordinates from GeoNames; regions after the 2022 reform.
- **Map**: `static/kz-map.json`, Kazakhstan's outline and big lakes from Natural Earth 1:50m (public domain), Lambert conformal conic projection.
- **Weather**: `weather.py` asks Open-Meteo (free for non-commercial use, CC BY 4.0) for all 19 towns in one request and reuses the answer for 15 minutes. Free hosts share one internet address and Open-Meteo limits each address, so if the server is refused (`/api/weather` answers 502 with an `X-Weather-Error` header, e.g. 429), the browser asks Open-Meteo itself with the same request (`weatherFromBrowser` in `static/weather.js`).
- **Prices**: `prices.py` reads the public price pages of iron-group.kz and metallinvest.kz (5 sections) at most once every 6 hours, as their robots.txt allows. Only a few Kazakh suppliers publish prices, and they sell metal; cement, blocks, bricks, insulation and drywall suppliers (e.g. Alihan Company / stroyopt.kz, tvoydom.kz) only quote on request, so the page lists them. Nothing is guessed: prices are shown as published, with the supplier's own date. If a supplier changes its page layout, its prices simply drop out (the page says so) until the parser in `prices.py` is updated.

## Accounts (Firebase, free)
Signing in is optional. Signed in, every project is saved to the account automatically and opens on any device; changes on one device appear on the others. Projects made before signing in move into the account. Google's sign-in code loads only for people who open the sign-in window or are already signed in.

One-time setup (already described to the owner):
1. console.firebase.google.com → create a project (Analytics off).
2. Authentication → enable **Email/Password** and **Google**; Settings → Authorized domains → add `materialmatch-ai.onrender.com`.
3. Firestore Database → create (production mode), then Rules:
   ```
   rules_version = '2';
   service cloud.firestore {
     match /databases/{database}/documents {
       match /users/{uid}/{doc=**} {
         allow read, write: if request.auth != null && request.auth.uid == uid;
       }
     }
   }
   ```
4. Project settings → Your apps → Web app → copy `firebaseConfig` into `static/firebase-config.js` (`window.FIREBASE_CONFIG = {...}`). These values are public by design; the rules above keep each person's projects private. Until this is filled in, the site works as before and sign-in says it is being set up.

Data model: `users/{uid}/projects/{projectId}` with `{name, updated, json}` (the whole project as JSON, because Firestore can't store nested arrays).

## Online (Render, free)
The app is hosted on Render's free plan using `render.yaml`.
- Every push to GitHub (`main` branch) redeploys automatically.
- The Groq key is set in Render → service → **Environment** (`GROQ_API_KEY`), never in Git. `CONTACT` (an email or https link) adds a contact line to the privacy and terms pages.
- Free plan: the app sleeps after ~15 min without visitors; the first visit after that takes ~30–60 s.
- Usage limit: 30 AI requests per visitor per 10 minutes (`AI_LIMIT`, `AI_WINDOW` env vars).

## Run on your PC
1. Create a file `.env` with the line `GROQ_API_KEY=your-key` (get one at https://console.groq.com/keys).
2. Double-click `run.bat`, or run `.venv\Scripts\python main.py`, then open http://localhost:8000

## Files
- `main.py`: web server and API (FastAPI). Keeps no user data.
- `ai.py`: talks to Groq (`GROQ_MODEL` default `openai/gpt-oss-120b`; photos use `VISION_MODEL` default `qwen/qwen3.8-27b`)
- `prompts.py`: all AI instructions (edit here to change how the AI answers)
- `weather.py`: live weather (Open-Meteo), `prices.py`: live supplier prices
- `images.py` + `photo_catalog.py`: real material photos (hand-picked list first, then a Wikimedia Commons search)
- `static/index.html`, `style.css` (dark and light theme), `i18n.js` (all interface texts)
- `static/app.js`: core (screens and addresses like `#tool/climate`, search, theme, home, project store, select/analogs/compare/estimate)
- `static/library.js`: the Library (search, filters, sort, grid/list, favourite categories, material cards with measured values, colours and live steel prices); data in `materials.js` (169 building materials in 7 categories, in kk/ru/en), photos in `material-photos.js` (close-ups of each material from Wikimedia Commons, free licences, author shown on each photo)
- `static/climate.js` (map, bubble, climate check) + `climate.json` + `kz-map.json`, `weather.js`, `prices.js`, `calc.js`, `photo.js`, `projects.js`, `cat.js`
- `static/account.js` (accounts and project sync) + `firebase-config.js`
- `static/pwa.js`, `sw.js`, `manifest.webmanifest`: install as an app, offline copy (bump `CACHE` in `sw.js` when the list of files changes)
- `static/anim/`: Bricky's Lottie animations; `static/vendor/lottie_light.min.js`: the Lottie player (MIT, see `LICENSE-lottie-web.md`)
- `tools/make_icons.py`: draws the red cube logo and all icons; `tools/prepare_cat_animations.py`: prepares a Lottie file for Bricky
- `legal/privacy.html`, `legal/terms.html`: privacy policy and terms (3 languages)
- `render.yaml`: hosting settings for Render

## Notes
- Without an account, projects live in each browser (localStorage). Use an account or a share link to move them to another device.
- Groq free tier: the photo model allows ~1000 output tokens per minute, i.e. about one photo analysis per minute for all users together.
- `.env` is excluded from Git.

## Licence
All rights reserved (see `LICENSE`). The code is shown so it can be reviewed; copying or reusing it needs the author's permission.

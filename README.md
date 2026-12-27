# Krikbuzz Live

[Watch the demo](https://krikbuzz-pg-production.up.railway.app/) · [Architecture and walkthrough](ARCHITECTURE.md) · [API health](https://krikbuzz-pg-production.up.railway.app/api/health) · [Live state](https://krikbuzz-pg-production.up.railway.app/api/matches/demo/state)

Krikbuzz Live is a mobile-first match centre for a simulated India vs Australia T20. A new delivery arrives roughly every 2.4 seconds. You can follow the score, rewind a wicket, predict the next over and ask questions about the game in progress.

The demo runs continuously under match ID **`demo`**. Each match gets a new `cycle`. Delivery sequence numbers keep increasing across matches so a returning fan can catch up even if the game ended while they were offline.

| Layer | Implementation |
| --- | --- |
| [Web client](client/main.jsx) | React 19, Vite, browser speech APIs and a service worker |
| [API and simulator](server/index.js) | Node.js, Express 5 and the [cricket engine](server/cricket.js) |
| [Live updates](server/hub.js) | WebSockets via `ws`, optional Redis Pub/Sub |
| [Storage](server/store.js) | SQLite in WAL mode via `node:sqlite` |
| [AI](server/ai.js) | Local Qwen worker, optional Groq, [stored-data queries](server/questions.js) |

## Try it in two minutes

1. **Follow the last six balls.** Watch a new over start. The oldest row drops off and the other five stay visible. Tap a previous over to read all its deliveries, including extras. Choose **Back to live** to resume.
2. **Rewind a turning point.** Select a delivery or a bar in **Runs per over**. Play **Highlights only** to review boundaries and wickets while the live score keeps updating.
3. **Ask the match.** Try “How many wickets did Australia take?”, “Who was the most economical bowler?” or “How many runs did Sharma score off Hazlewood?” Each answer carries the delivery number used for the calculation.
4. **Make a prediction.** Sign up, choose `0-5`, `6-10` or `11+` before the over begins, then watch the leaderboard. An exact pick earns 10 points, an adjacent bucket earns 3 and the other bucket earns 0. Sign-in also enables fan chat.
5. **Try voice and offline mode.** **Listen** continues across tabs, announces the result and stops before the next match. The microphone in **Ask the match** is a separate voice input. Use the bell for wicket alerts. After a successful online visit, reload offline to see the last saved scorecard.

Speech and push depend on browser support and permissions. Web Push and service workers require HTTPS or localhost. The offline view is a saved snapshot. Posting, predicting and asking questions require a connection.

## Match tools

| Control | What it does |
| --- | --- |
| Partnership and forecast | Open the batter split, extras and first-innings projection or chase odds. The estimate uses 1,000 simulated finishes in the browser. |
| Chart menu | Switch between runs per over, cumulative scores and chase rates. Select a point to rewind. |
| Match settings | Choose English or Hindi commentary and enable wicket vibration on supported devices. Hindi playback needs a Hindi voice. |
| Focus and share | Hide side panels or save a 1080 × 1080 scorecard. The browser creates the image locally. |
| Prediction record | Check personal accuracy, streaks, rank and four achievement badges. |
| Match report | Review the result, both scores, three highlights, player of the match and your picks while the next game starts. |

The insight below the score is shared with all viewers. On a phone, scrolling beyond the scoreboard reveals a compact score bar. Tap it to return to the top.

## Feature Status

| Requirement | Status |
| --- | --- |
| M1 · Auth and roles | Implemented. Fans sign up and log in. Only admins can simulate a delivery. |
| M2 · Live feed and scorecard | Implemented. Match `demo` loops continuously and stores every delivery with its sequence number. Overs and run rate use legal balls. |
| M3 · WebSocket and reconnect | Implemented. A returning client replays missed deliveries before receiving live events. A Railway smoke test verified delivery and replay with 50 clients. |
| M4 · Predictions and leaderboard | Implemented. One pick per fan per over, locked at the first delivery. Points and the leaderboard update after settlement. |
| M5 · Fan chat | Implemented. Match chat is broadcast live, rate-limited and moderated. |
| M6 · AI commentary and Ask | Implemented. The score updates immediately, commentary follows asynchronously, and Ask calculates stats from the stored score and delivery history. |
| M7 · Product quality | Implemented. The match centre adapts to small screens and includes keyboard controls, loading and error states. |
| G1 · Two hubs with Redis | Verified locally with two hubs, Redis Pub/Sub and a shared SQLite file. The Railway smoke test used one replica. |
| G2 · Innings highlights | Implemented. Each completed innings gets three highlights from its recorded scorecard. |
| Bonus · Wicket push | Verified in Chrome with the match tab closed. Requires a supported browser and notification permission. |
| Bonus · Offline PWA scorecard | Verified. After an online visit, the last saved scorecard is available offline. |
| Bonus · Voice Ask | Verified with recorded speech in Chrome. Dictation requires browser support and microphone permission. |

## Run locally

Use Node.js 22.20 or newer and npm. These commands run from the project root. On Windows, use `npm.cmd` if PowerShell blocks `npm.ps1`.

```sh
npm ci
npm run model
npm run dev
```

Open [localhost:3000](http://localhost:3000). The server creates SQLite tables and seeds a new database with 52 simulated deliveries. No external database, Redis server or paid AI key is required for a single instance.

- `npm run model` downloads [Qwen2.5 0.5B Instruct Q4_K_M](https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF) (about 491 MB) and verifies its SHA-256 before saving `data/verified.gguf`. The local worker uses the optional `node-llama-cpp` dependency.
- `npm run dev` builds React with Vite once and starts Express. Run `npm run build` again after client changes. Use `npm start` for subsequent launches.
- For a lightweight scoring demo, skip the model download and set `LOCAL_AI=off`. Rule-based commentary and common fact queries still work. Chat that needs a model decision can return HTTP 503.

### Configuration

Copy [.env.example](.env.example) to `.env` for local overrides. `npm start` loads it. Keep credentials out of Git and client code.

| Setting | Purpose |
| --- | --- |
| `HOST`, `PORT` | Default `0.0.0.0:3000`. Use `127.0.0.1` for local-only access. |
| `DB_PATH` | SQLite file, default `data/live.sqlite`. Preserve the containing directory across deployments. |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Provision a new admin at startup. Use a unique email and strong password. Existing accounts are never promoted or overwritten. |
| `LOCAL_AI`, `MODEL_FILE` | Local inference is enabled when the model file exists unless set to `off`. Override its path with `MODEL_FILE`. |
| `GROQ_API_KEY` | Optional hybrid mode. Groq handles selected questions, ambiguous chat and summary ranking. Local inference handles commentary and fallback. |
| `LLM_BASE_URL`, `LLM_MODEL`, `LLM_API_KEY` | Alternative chat-completions provider when the Groq key is absent. Setting the URL and model replaces the local worker. Include the API version in the base URL where required. |
| `REDIS_URL` | Optional Redis Pub/Sub for processes sharing one local SQLite database. |
| `VAPID_SUBJECT` | Set an operator contact such as `mailto:ops@example.org` for Web Push. |
| `TRUST_PROXY` | Set to `1` behind a single trusted reverse proxy. The server also detects Railway. |

**Check AI routing.** Open `/api/matches/demo/state`. The `ai` field reports `local`, `provider` or `rules`. The separate `groq` field reports `off`, `configured`, `ready` or `fallback`. Try “Give me a quick rundown” to exercise question routing. A ready provider can still be skipped for a direct fact lookup or an exhausted request budget. See [AI routing and data boundaries](ARCHITECTURE.md#ai-routing-and-data-boundaries).

## Test Logins

The public match is viewable as a guest. For fan chat and predictions on Railway, create a fan account through **Sign up**.

For a local reviewer instance, copy [`.env.example`](.env.example) to `.env` and set the values below. Fill in `ADMIN_PASSWORD` with a password you choose before running `npm run dev`. Keep the password in your local `.env`.

```dotenv
HOST=127.0.0.1
DB_PATH=data/reviewer.sqlite
ADMIN_EMAIL=boss@example.org
ADMIN_PASSWORD=
```

| Role | Email | Password | How to provision |
| --- | --- | --- | --- |
| Fan | `user@example.org` | Choose one at signup | Sign up once, then use **Log in** for later visits. |
| Admin | `boss@example.org` | Your local `ADMIN_PASSWORD` | Start the local server with the settings above. Startup creates the admin from the environment variables. |

The [contract tests](tests/api.test.js) create separate fan and admin accounts in temporary storage and verify that the fan receives HTTP 403 when calling the simulator and the admin can advance the match.

## AI Usage Log

| App feature | Model and input | How Krikbuzz uses the output |
| --- | --- | --- |
| Delivery commentary | Local Qwen2.5 0.5B Instruct, given the recorded delivery and its score | Produces one line under a grammar limited to that ball's facts. The live score always has a rule-based line while inference runs. |
| Ask the match | Optional Groq `openai/gpt-oss-20b` or local Qwen, given the question and relevant player names | Selects a structured interpretation for questions that need it. Server code computes the answer and returns its delivery sequence. |
| Chat moderation | Groq or local Qwen, given an ambiguous message after initial rules | Selects whether to allow the message. When neither path can decide, the server asks the fan to retry. |
| Innings highlights and over insights | Groq or local Qwen for innings highlights. Local Qwen for over insights. Both receive computed match facts. | Ranks or selects a highlight. A deterministic fallback provides the fact when the model is unavailable. |

**Development use.** OpenAI Codex assisted with implementing and testing reconnect replay, grounded questions, commentary, moderation, and browser features. Verification included contract and regression tests, browser checks, and a live 50-client fan-out test.

See [AI routing and data boundaries](ARCHITECTURE.md#ai-routing-and-data-boundaries) for provider limits, inputs, and fallbacks. Run `npm run test:ai` to exercise local model inference.

## API and WebSocket

Send JSON request bodies. Protected endpoints require `Authorization: Bearer <token>`. The only supported match ID is `demo`. In the second table, paths are relative to `/api/matches/demo`.

| Method and path | Access | Request or response |
| --- | --- | --- |
| `GET /api/health` | Public | `{"status":"ok"}` |
| `POST /api/auth/signup` | Public | `{email,password,name}` → `{token,user}`. Password length 6–256, name 1–48. Creates a fan. |
| `POST /api/auth/login` | Public | `{email,password}` → `{token,user}` |
| `POST /api/auth/logout` | Signed in | Revokes the current session |
| `GET /api/matches` | Public | `{matches:[...]}` with scorecards, `seq`, `cycle` and the `next` prediction window |

| Match route | Access | Request or response |
| --- | --- | --- |
| `GET /state` | Public | Scorecard, up to 260 deliveries, chat, standings, summaries, AI status, push public key and any personal picks |
| `GET /balls?since=52` | Public | `{balls:[...]}` in ascending order, strictly after 52 |
| `POST /predictions` | Signed in | `{innings,over,bucket,cycle?}`. HTTP 409 for closed or duplicate picks |
| `GET /predictions` | Signed in | Up to 45 recent picks and a personal profile after the first settlement |
| `GET /leaderboard` | Public | Top 100 by total points, exact picks, then user ID across demo cycles |
| `GET /chat` | Public | Last 60 messages in chronological order |
| `POST /chat` | Signed in | `{text}`, 1–300 characters. Five attempts per user per 10 seconds. HTTP 422 for abuse and 429 for rate limits |
| `POST /ask` | Public | `{question}`, 1–240 characters → `{answer,seq}` |
| `POST /simulate` | Admin | Advances one random delivery. HTTP 401 without a session or 403 for a fan |
| `POST /push` | Public | Browser subscription `{endpoint,keys}` or `{endpoint,remove:true}` |

**WebSocket** — connect to `ws://localhost:3000/ws?matchId=demo&since=52` locally. Use `wss://` on the deployed Railway host. Omit `since` for the current snapshot and live events. Use `since=0` to replay the entire log. A `ball` advances the cursor. A `commentary` event updates an existing row by `seq`.

### Try the API from the browser console

Run this on the match page. It subscribes from a known sequence so deliveries arriving between the HTTP read and the socket opening are replayed.

```js
const base = '/api/matches/demo'
const { state } = await fetch(base + '/state').then(r => r.json())
const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
const socket = new WebSocket(protocol + '//' + location.host + '/ws?matchId=demo&since=' + state.seq)
socket.onmessage = ({ data }) => {
  const event = JSON.parse(data)
  if (event.type === 'ball') console.log(event.seq, event.label, event.score)
}
```

Run `socket.close()` when finished. For a prediction, read `matches[0].next` immediately before submitting and include its `cycle`, `innings` and `over` alongside your bucket. A wide or no-ball locks the over even before a legal delivery.

## Verification

Build the client before running browser checks. They use installed Chrome through Playwright. Set `CHROME_CHANNEL=msedge` for Edge. Export test settings in the shell because the test scripts run Node directly.

| Command | Coverage |
| --- | --- |
| `npm test` | Scoring, persistence, auth, roles, prediction settlement, rate limits, replay, grounded answers and mocked Groq routing |
| `npm run test:browser` | Signup, prediction, chat, Q&A, scorecard, keyboard, alert retry, offline reload and reconnect |
| `npm run test:rewind` | Rolling six-ball feed, over transitions, extras, filters, replay and both innings at eight widths |
| `npm run test:voice` | Simulated speech in Chrome, tab changes, manual stop, win margins, ties and report persistence |
| `npm run test:features` | Charts, partnerships, Hindi, simulated vibration, achievements, PNG export, focus mode and sticky score across nine widths |
| `npm run test:ai` | Actual model inference for commentary, summaries and moderation plus a scorer lookup |
| `npm run test:live` | Read-only checks against a running server with AI enabled. Validates refusals, wicket counts, seven new score snapshots, AI commentary and delivery intervals. |
| `npm run smoke` | 50 WebSocket clients, four live deliveries each, latency assertion and reconnect replay |
| `npm run test:redis` | Two local hubs sharing temporary SQLite storage. Use an isolated Redis via `TEST_REDIS_URL`, default `redis://127.0.0.1:6379`. |

Use the [Railway origin](https://krikbuzz-pg-production.up.railway.app/) for automated tests. Vercel redirects the homepage and proxies HTTP API requests only. The smoke test starts an isolated local server by default. To check a deployment you operate, set `LIVE_URL` to its **direct HTTP or HTTPS origin** without a trailing slash. The [measurement notes](ARCHITECTURE.md#latency-and-capacity) explain the clock adjustment and what this test establishes.

## Deploy

**Railway.** Run the [Dockerfile](Dockerfile) as an always-on service. Mount a persistent volume at `/srv/data` and set `DB_PATH=/srv/data/live.sqlite`. The image bundles the verified model at `/srv/models/verified.gguf`. Keep the volume across redeploys or the service will start with a fresh database. SQLite needs no SQL connection URL.

**Vercel.** [vercel.json](vercel.json) redirects the landing page to Railway and rewrites API requests. The browser opens the WebSocket on the Railway origin. The simulator runs in the Node service.

**Two processes on one Linux host.** The [Compose stack](compose.yaml) runs Caddy, Redis, `api` and `peer` with a shared local volume.

```sh
docker compose config --quiet
docker compose build api
docker compose up -d --no-build
docker compose ps
```

Open [localhost:8080](http://localhost:8080). For a public host configure `SITE_ADDRESS`, `HTTP_PORT=80` and `HTTPS_PORT=443`. The Docker build downloads the model. Each process loads its own worker by default. The supplied Compose environment forwards the generic `LLM_*` settings. To use hybrid mode there, also pass `GROQ_API_KEY` to both services through their shared environment.

## Further reading

- [Architecture, data model and scaling trade-offs](ARCHITECTURE.md)
- [Tests](tests/) and [environment template](.env.example)

The face-off artwork and cricket ball are AI-generated. Team portraits illustrate the simulation. Flag SVGs come from flag-icons, interface icons from Lucide, and the main typefaces are Manrope and Barlow Condensed.


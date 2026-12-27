# Krikbuzz Live

A simulated India vs Australia T20I with a persistent, sequenced delivery log. React and Vite build the mobile-first UI. Express and ws serve the UI, API and WebSocket on one origin. SQLite runs in WAL mode. Redis is optional for a second Node process on the same host.

## Start locally

Use Node.js 22.20+ or 24 and npm. On Windows, use npm.cmd if PowerShell blocks npm.ps1.

```sh
npm ci
npm run model
npm run dev
```

Open [localhost:3000](http://localhost:3000). The dev command builds the web client once and starts Node. After changing frontend files, run `npm run build`. For subsequent launches use `npm start`. The simulator starts automatically. Use `HOST=127.0.0.1` in .env to restrict a native server to this machine.

The model command downloads [Qwen2.5 0.5B Instruct Q4_K_M](https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF) (~491 MB), checks its SHA-256 and writes data/verified.gguf. It is already present in the original development workspace. The data folder, credentials and build artifacts are excluded from Git.

Optional configuration lives in `.env`. Copy `.env.example` and fill only what you need.

- **Admin** — set ADMIN_EMAIL and ADMIN_PASSWORD to provision a new account on startup. Use a strong unique password. Existing accounts are never promoted or overwritten this way. Signup only creates fans. Use the ordinary login endpoint for either role.
- **Hybrid AI** activates when you set GROQ_API_KEY on the Railway API service and deploy the change. Keep local inference enabled. This takes precedence over the LLM settings below. The server sends selected questions and player names, ambiguous chat text and innings highlights to Groq's openai/gpt-oss-20b. It validates structured choices and computes answers locally. Commentary stays local. The server falls back on timeout (3 seconds), invalid output, quota exhaustion or provider failure. Per-process rolling budgets allow 10 requests per minute and up to 70 Ask, 20 moderation and 10 summary requests per 24 hours. Restarts reset these counters. Groq enforces account-wide limits independently.
- **Check hybrid mode** by asking “Give me a quick rundown” and reading the groq field at /api/matches/demo/state. Values are off (no key), configured (awaiting first call), ready (last call validated) or fallback (provider error). A ready status does not imply every question uses Groq.
- **AI** — the local model runs in a separate CPU worker using node-llama-cpp. To use a hosted chat-completions API, set LLM_BASE_URL to its API root (including /v1 if applicable), LLM_MODEL and LLM_API_KEY. This sends delivery facts, questions and chat text to that provider. Model configuration stays server-side. With no model, a timeout or overload, the server uses deterministic score-based lines, fact queries and a basic moderation filter. Check `ai` on the state endpoint and `source` on each delivery.
- **Persistence** — DB_PATH defaults to data/live.sqlite. Preserve this folder across restarts. It also contains the server's Web Push keys. Use a local filesystem and SQLite-aware backups.
- **Push** — configure VAPID_SUBJECT with a real operator mailto address. A fan can opt in or out at the bell. Requires browser support and permission on HTTPS or localhost. Voice entry uses browser speech recognition where available. The browser may use a remote speech service.
- **Offline** — after a successful online visit, the service worker caches the shell and localStorage holds the last scorecard, summaries and 60 recent deliveries. An offline banner indicates stale data. Chat, predictions and questions require a connection.

## Verify

Try **Rewind** during play. Select an over to review each delivery, use the slider to scrub through the innings, or play the boundaries and wickets with **Highlights only**. The dialog holds a snapshot from the browser's recent delivery history. New live balls continue arriving while it is open. Select **Back to live** to see the latest score.

**Listen** reads short delivery calls in the commentary tab using browser speech synthesis. It is opt-in and depends on the voices available on that device.

| Command | Coverage |
| --- | --- |
| `npm test` | Legal balls, extras, wickets, innings, chase, loop, prediction uniqueness and settlement, persistent auth and roles, chat, Q&A guardrails and paginated replay |
| `npm run test:browser` | Built app in installed Chrome at five widths. Exercises signup, prediction, chat, Q&A, keyboard, offline reload and reconnect. Set CHROME_CHANNEL=msedge for Edge. |
| `npm run test:rewind` | Mobile and desktop replay, highlights, snapshots during live updates, switching innings and three-digit scores at eight widths |
| `npm run test:ai` | Actual local model or configured environment provider. Checks commentary, top scorer, highlights, friendly messages and abuse. |
| `npm run smoke` | 50 real WebSocket clients, four live balls each, 1 second latency assertion, disconnect, two missed balls and next live delivery |
| `npm run test:redis` | Two isolated app instances with one temporary SQLite file. Point TEST_REDIS_URL at a dedicated test Redis, default redis://127.0.0.1:6379. |

Smoke uses a fresh local server by default. To test your deployed origin, set LIVE_URL to the HTTPS origin without a trailing slash. Use synchronized clocks on the client and server since latency is measured from the server timestamp. Test with a dedicated Redis database and pub/sub namespace isolated from live users.

## Contract

All requests carrying bodies use JSON. Authenticated requests include `Authorization: Bearer <token>`. Passwords are derived with scrypt and a unique random salt. The server stores only a hash of the opaque session token. Sessions expire after seven days and logout revokes the current token.

| Route | Behaviour |
| --- | --- |
| GET /api/health | Returns `{"status":"ok"}` |
| POST /api/auth/signup | email, password (6–256 characters), name. Returns token and user |
| POST /api/auth/login | email and password. Returns token and user |
| POST /api/auth/logout | Authenticated session revocation |
| GET /api/matches | matches array with demo, current cards, seq and next prediction window |
| GET /api/matches/demo/state | UI snapshot with recent balls, cards, chat, leaderboard, summaries and the signed-in fan's picks |
| GET /api/matches/demo/balls?since=52 | All stored balls with seq greater than 52 in ascending order |
| WS /ws?matchId=demo&since=52 | Ordered replay followed by a state snapshot and live messages. Omit since for live only |
| POST /api/matches/demo/predictions | Auth required. Submit innings, over and bucket. Optional cycle prevents a stale pick in a new match. Returns 409 when closed or duplicated |
| GET /api/matches/demo/predictions | Signed-in fan's most recent 45 picks |
| GET /api/matches/demo/leaderboard | Top 100 ranked by total points then exact picks across demo loops |
| GET or POST /api/matches/demo/chat | Read recent messages or submit text (auth required). Five attempts in a sliding ten-second window per user. Abuse returns 422 and excess attempts return 429 |
| POST /api/matches/demo/ask | question returns answer and the source sequence |
| POST /api/matches/demo/simulate | Admin only. Advances the simulator by one random delivery |
| POST /api/matches/demo/push | Browser push subscription. Include remove=true to revoke |

The demo starts with 52 recorded simulated deliveries so the first screen has a scorecard. Each new ball arrives roughly every 2.5 seconds. Both innings and over are **one-based**. The label 8.3 means the third delivery of over 9. Wides and no-balls add one extra and consume no legal delivery. A wicket is a legal dot. The simulation uses a simplified outcome set without byes, fielding dismissals, free hits or DLS.

Example prediction when the next window is innings 1, over 10.

```json
{"innings":1,"over":10,"bucket":"6-10"}
```

Read `matches[0].next` just before submitting. The first delivery, including an extra, closes the window. A SQLite immediate transaction and a composite unique key serialize both writers. Exact buckets earn 10, adjacent 3, opposite 0. An innings-ending partial over settles on actual runs. Unstarted overs are void. No sequence number is reused when a new match begins.

## Walkthrough

**How does reconnect work?** Every accepted ball and its new scorecard commit together before any socket is notified. The client reconnects with its last contiguous sequence. The hub reads pages of 128 ordered records, excluding that socket from broadcasts until the final read. The last read and switch to live run synchronously. A state message restores the full scorecard. The browser checks for gaps, ignores duplicates and refreshes non-ball state on reconnect. Slow sockets are closed above 1 MiB of pending writes and can resume from disk. Chat and leaderboard messages represent live updates and are refreshed from the snapshot.

**How do you prevent invented stats?** Cricket arithmetic runs in server code. The model chooses from supported question intents and only validated intents can invoke a stored-data calculation. Unsupported requests get a refusal. All returned numbers come from the selected snapshot. Commentary begins with an immediate factual line. Constrained generation in the background can replace it with a validated sentence assembled from that delivery's facts. An update has type commentary and the same seq. There is no second ball. Summaries rank three computed facts. Moderation combines pattern checks and classification. A small model can still misclassify language or miss nuanced abuse.

**What breaks at 100,000 fans?** Bandwidth, open socket memory and synchronous fan-out become expensive. For example, 3 KB per update times 100,000 sockets is about 300 MB per delivery before transport overhead. SQLite serializes writes and the unbounded HTTP history query grows with uptime. Redis pub/sub coordinates hubs but provides no durable replay. The single-machine Compose example uses a shared SQLite volume and a database clock check to avoid duplicate ticks. For multi-host production use a durable central log and transactional database, a fenced single simulator leader, partitioned socket gateways, score deltas, cached snapshots, paged archive access, coalesced rankings and separate inference and push queues. Benchmark end-to-end with realistic latency and reconnect bursts.

## Deploy on an always-running machine

For the simplest setup, keep the native Node process running under a process supervisor, persist data/ and proxy HTTP and WebSocket upgrades through the same HTTPS hostname. This preserves the required /api and /ws paths. A sleeping backend pauses the ball clock. A static frontend alone cannot run this simulator.

For two hubs on one Linux VM with Docker Compose, use the included Caddy reverse proxy, Redis and named volume. The image excludes local secrets, databases and model files.

```sh
docker compose config --quiet
docker compose build api
docker compose run --rm --no-deps api node scripts/model.js
docker compose up -d --no-build
docker compose ps
```

Skip the model download when using a hosted LLM. By default open [localhost:8080](http://localhost:8080). For a public VM, point your domain to the VM and set SITE_ADDRESS to its hostname, HTTP_PORT=80 and HTTPS_PORT=443 in .env. Open ports 80 and 443 only for web traffic. Leave Redis private. Each API process needs memory for its own CPU model, so use a hosted provider on small hosts. Keep the live-data volume across deploys. To stop, use `docker compose down` without deleting volumes. The stack requires a single host with local storage, not a network share.

## Project map

- `server/cricket.js` handles scoring and prediction windows. `server/store.js` owns the transactional log and settlement.
- `server/hub.js` implements fan-out, replay and Redis repair. `server/index.js` hosts the simulator and HTTP routes.
- `server/ai.js`, `server/model.js` and `server/worker.js` implement validation and inference.
- `client/` contains the React UI. `public/sw.js` handles offline files and Web Push.
- The face-off artwork and cricket ball are AI-generated. The portraits represent the teams in this simulation. National flag SVGs use flag-icons. Icons use Lucide. The self-hosted typefaces are Manrope and Barlow Condensed.


# Krikbuzz Live architecture

[README and setup](README.md) · [Live demo](https://krikbuzz-pg-production.up.railway.app/) · [Test suite](tests/)

Krikbuzz runs one simulated match called `demo`. The most important design decision is the order of operations. **Commit the delivery and its scorecard together, publish the ball, then improve its commentary.** A fan can reconnect from the same stored sequence even if inference is slow or the process restarts.

## System map

```mermaid
flowchart LR
    Fan["React client"]
    API["Express API"]
    Hub["WebSocket hub"]
    Clock["Simulator"]
    Store["SQLite in WAL mode"]
    AI["Question and commentary logic"]
    Worker["Local Qwen worker"]
    Groq["Optional Groq"]
    Peer["Second hub"]
    Redis["Redis Pub/Sub"]
    Push["Browser push service"]

    Fan -->|HTTP| API
    Fan <-->|WebSocket| Hub
    Clock -->|transaction| Store
    Clock -->|after commit| Hub
    API <--> Store
    Store -->|ordered replay| Hub
    Clock -->|background jobs| AI
    API -->|questions and chat| AI
    AI --> Worker
    AI -.-> Groq
    AI -->|commentary and highlights| Hub
    Clock -->|wickets| Push
    Hub <--> Redis
    Redis <--> Peer
    Peer --> Store
```

[Express](server/index.js) serves the Vite build, REST routes and WebSocket upgrades on one HTTP server. The simulator shares that process. SQLite is the durable record. Redis is optional. The second hub in the diagram requires the same local database file. The model worker runs on a separate thread.

## One delivery from clock to screen

1. A one-shot timer uses the last committed timestamp plus 2,400 ms as its deadline. On restart an overdue delivery is scheduled immediately, while the Redis handshake runs. Fan connections wait for that handshake. The next deadline follows the actual delivery, so downtime cannot trigger a burst. [The store](server/store.js) checks the timestamp again when the timer fires. It repeats the check inside `BEGIN IMMEDIATE` so two processes competing for the same tick cannot both advance it. The admin simulation route can force a tick.
2. [The scorer](server/cricket.js) selects an outcome, updates player figures and the team card, and assigns the next `seq`. A fresh database starts with 52 seeded deliveries.
3. One transaction inserts the ball with a factual first line, replaces the state snapshot and settles predictions when an over or innings ends. A rollback leaves the previous state intact.
4. After commit, [the hub](server/hub.js) serializes the event once per local broadcast and sends it to eligible sockets. A normal live ball includes the updated `state`. The server publishes standings when needed and schedules commentary, push and summary work.
5. [The client](client/live.js) advances its cursor only for the next contiguous ball. [The feed](client/match.jsx) keys rows by `seq`. Once six deliveries exist, the next ball replaces the oldest row even across overs. A later commentary update changes the matching row without adding a delivery.

### Cricket identifiers

| Field | What it identifies | Example |
| --- | --- | --- |
| `matchId` | The shared demo stream | `demo` |
| `cycle` | One complete India vs Australia game in that stream | The first ball after a result starts the next cycle |
| `seq` | A stored delivery across all cycles, including extras | The only replay cursor |
| `innings` | The batting side's innings, starting at 1 | India bats first and Australia chases |
| `over` | One-based over used by predictions and history | Over 9 contains labels `8.1` through `8.6` |
| `label` | Completed overs and the next ball position | A wide and the following legal ball can both read `8.3` |

The scorer supports 0, 1, 2, 3, 4, 6, wicket, wide and no-ball. A wide or no-ball adds one extra and consumes no legal ball. A wicket consumes a legal ball and scores zero. Run rate is `6 × runs / legalBalls`, rounded to two decimals. For example, `8.3` means 51 legal balls. The display uses cricket notation, so treating `8.3` as a decimal over count would give the wrong rate.

An innings ends at ten wickets, 120 legal balls or a successful chase. The final event carries the result so voice playback can finish even if replay crosses the match boundary. The simplified simulator does not model named fielders, dismissal methods, byes, free hits or weather adjustments.

## Reconnect and replay

Suppose a phone last accepted delivery 52. It misses 53 and 54 while offline. Delivery 55 arrives as it reconnects.

```mermaid
sequenceDiagram
    participant C as Browser
    participant H as Hub
    participant D as SQLite
    C->>H: Connect with matchId=demo and since=52
    H->>D: Read seq greater than 52 in ascending order
    D-->>H: 53, 54
    H-->>C: ball 53, ball 54
    H->>D: Read current state
    H-->>C: state snapshot
    H-->>C: ball 55 live
```

If 55 has already committed when the hub reads the log, it can arrive in replay instead. In either case the client expects 53, 54, 55 in order.

- **Initial connection.** The browser loads `GET /api/matches/demo/state` and subscribes with its snapshot sequence. Missing or empty `since` on a direct WebSocket connection starts at the current head. Explicit `since=0` requests the full log.
- **Catch-up.** Each socket has a cursor and a replay flag. The hub reads up to 128 rows per page, skips replaying sockets in broadcasts and yields between full pages. It switches the socket to live processing synchronously after the final page. Replayed balls can omit the full state, so the final `state` message matters.
- **Client repair.** Duplicate sequences are ignored. A gap closes the socket and triggers a reconnect from the last contiguous sequence. Retry starts at 700 ms and backs off to 7 seconds. A 9-second watchdog detects stalled delivery streams. After the state message, the client refreshes chat, standings, summaries and picks over HTTP.
- **Slow connections.** The hub pauses replay above 256 KiB of buffered output. Its send guard closes a socket above 1 MiB with code 1013. The browser can recover from the durable log.
- **Delivery guarantee.** The cursor protects the ordering of balls. Chat, commentary edits, standings and summaries are separate events and do not advance that cursor. Reconnection refreshes their current values rather than replaying every intermediate change.

## Storage and consistency

[server/store.js](server/store.js) initializes the schema with Node's synchronous SQLite API, WAL journaling, foreign keys and a 3-second busy timeout.

| Tables | Contents and important constraints |
| --- | --- |
| `state`, `balls` | One current JSON snapshot and timestamp. Delivery JSON keyed by integer `seq`. Commentary can be updated under the same key. |
| `users`, `sessions` | Unique email, name, role and salted password digest. Sessions store the token hash, owner and expiry. |
| `predictions` | Primary key `(user, cycle, innings, num)` where `num` is the over. A null points value means pending. |
| `standings` | Indexed totals, accuracy counts, current and best streaks, and whether a fan has led after settlement |
| `chat`, `attempts` | Accepted messages and timestamps for the per-user sliding limit |
| `summaries` | Three highlights keyed by cycle and innings |
| `push`, `config` | Push subscriptions keyed by endpoint and the generated VAPID key pair |

Persist the database directory across restarts. A fresh file starts a fresh game history and loses existing login sessions, accounts and push keys. Use a SQLite-aware backup or stop writes before copying the database and associated WAL files. Keep backups private because they contain personal data and credentials.

### Prediction race

The client reads `next` from `GET /api/matches` and sends the same cycle, innings and over with its bucket. [The prediction window](server/cricket.js) advances as soon as the over contains any delivery, including a wide. During the final over it points to the next innings or cycle.

Both the prediction insert and simulator tick take an immediate write transaction. If a pick gets the lock first, it can enter the open over. If the first ball commits first, the server recomputes the window and rejects the stale pick with HTTP 409. The composite key prevents a second pick even when two requests arrive together. Including the optional `cycle` prevents an old request from matching the same over in a later game.

| Actual runs | Pick 0–5 | Pick 6–10 | Pick 11+ |
| --- | ---: | ---: | ---: |
| 0–5 | 10 | 3 | 0 |
| 6–10 | 3 | 10 | 3 |
| 11+ | 0 | 3 | 10 |

A partial final over settles on runs actually scored. Unstarted picks for the ended innings are removed. Standings aggregate points across all cycles and break ties by exact picks, then user ID.

The first startup with the standings table builds it from historical settlements in order. Each future settlement updates only participating users in the same transaction as the ball. A streak counts consecutive exact picks among submitted predictions. Badges record three consecutive exact picks, ten lifetime exact picks, first place after settlement and 100 points.

### Authentication and chat

Signup creates a fan. Startup can provision a new admin through environment variables. The admin route checks the role loaded from the database on the server. Passwords use scrypt with a random 16-byte salt. The API issues a random 32-byte opaque token and stores its SHA-256 digest. Sessions expire in seven days or on logout. The browser keeps its token in local storage, so scripts running on the origin must be trusted.

For each valid-length chat submission the server records an attempt before moderation. A transaction enforces five attempts per user per sliding ten seconds across processes sharing the file. Blocked messages count. HTTP 429 means the limit was reached, 422 means abuse was detected and 503 means no moderation decision was available. Only approved messages are stored and broadcast.

## AI routing and data boundaries

The server owns the score. A model can choose how to interpret a question or which computed fact to emphasize. It cannot enter a run total, change the match or execute a query supplied by a fan.

| Feature | Decision | How the output is grounded |
| --- | --- | --- |
| Ball commentary | Qwen generates a complete line token by token. The grammar combines outcome-specific openings with optional score or over details. Each ball has its own generation request. | [ai.js](server/ai.js) checks the complete output against the valid combinations for that ball. A timeout or invalid line leaves the immediate factual fallback intact. A conditional update replaces a `rules` line and emits `commentary` with the same `seq`. |
| Ask the match | [questions.js](server/questions.js) resolves the roster before inference. It checks subjects and matchup opponents for unknown names before selecting a team, time range, role and metric. Selected questions can use a Groq plan or local classification. | The server calculates counts, rankings, rates and matchups from the scorecards and deliveries at the answer sequence. It can request clarification for ambiguous names or refuse unsupported questions. |
| Moderation | Abuse checks run first. Complete observations about play, including negative reviews of an over, can pass directly. The classifier distinguishes criticism of play from attacks on people. | Only a recognized allow decision permits publication. A missing decision fails closed. |
| Innings summary | The model selects which of three facts leads. | The scorer supplies batting figures, wicket figures and the most productive over. All three facts remain available if inference fails. |
| Proactive insight | One local choice per completed nonfinal over, with a deterministic fallback. | The server computes candidate facts, saves the latest selection and publishes one shared `insight` event. No per-viewer model calls. |

**Example.** For “How many wickets did Australia take?” the relevant card is India's batting innings. For “How many wickets did Australia lose?” it is Australia's batting innings. Before Australia bats, the latter question reports that the innings has yet to begin. [The regression tests](tests/ask.test.js) cover both directions.

The API captures the current `cycle` and `seq` before awaiting inference. `matchBalls` walks backwards through the primary key in pages of 128 until the cycle changes, then restores ascending order. The UI's six visible balls and its 260-ball buffer never limit that server calculation. A new delivery during inference can make an answer a few seconds old, so the UI displays its source sequence.

### Provider choices and failures

- **Local default.** [model.js](server/model.js) starts a [CPU worker](server/worker.js) for the verified Qwen model. A grammar constrains choices. Startup, timeouts and load can leave an immediate factual line in place. An idle recovery task checks every 1.2 seconds for a recent unresolved delivery.
- **Hybrid.** With `GROQ_API_KEY`, [groq.js](server/groq.js) asks `openai/gpt-oss-20b` for strict JSON choices. Selected question text and player names, ambiguous chat messages and summary facts can leave the server. Ball commentary stays on the local path. The server validates returned fields and values before using them.
- **Limits.** The Groq adapter permits three simultaneous calls and ten attempts per rolling minute. Per-process rolling daily budgets are 70 question plans, 20 moderation decisions and 10 summaries. These are application limits. Provider limits apply independently, and restarts clear the local counters. A 3-second timeout, invalid response, exhausted budget or provider failure routes work to the local path. A 429 also starts a cooldown.
- **Alternative provider.** With no Groq key, setting both `LLM_BASE_URL` and `LLM_MODEL` directs base model choices to the configured chat-completions service, including delivery facts. This mode skips the local worker.

A valid classification can still select the wrong statistic. The guardrails constrain the source of the figures. They cannot guarantee correct interpretation of every phrasing or perfect moderation.

## Browser state, replay and alerts

[Client calculations](client/metrics.js) reuse the simulator's weighted draw list. Each new score sequence triggers 1,000 seeded finishes. The first innings shows the mean final score. In the chase the client compares simulated totals with the target to estimate wins and ties. It can simulate beyond the winning run because the score never decreases. These estimates describe the demo and ignore real-world player form.

The current partnership starts after the most recent wicket. Extras count toward the stand and stay separate from batter contributions. The final report freezes the completed scorecards. Player of the match uses one point per run and 25 per wicket, with runs breaking ties. The [image exporter](client/share.js) loads on demand and uses a browser canvas. Hindi delivery descriptions use local templates and browser speech synthesis.

| Component | Responsibility |
| --- | --- |
| [main.jsx](client/main.jsx) and [match.jsx](client/match.jsx) | Hash navigation, scoreboard, current-match rolling feed and selectable over history. A pinned over includes all extras. The voice session belongs to the match page, continues across tabs, and stops on manual cancellation or after the spoken result. |
| [rewind.jsx](client/rewind.jsx) | Fixed snapshot for scrubbing or playing highlights. Live messages continue updating the underlying page. |
| [fans.jsx](client/fans.jsx) | Login, predictions, leaderboard, chat, Ask, microphone input and alert registration. Speech recognition can use a browser-managed external service. |
| [live.js](client/live.js) and [sw.js](public/sw.js) | Cache the shell and save the score, summaries and last 60 deliveries locally. The worker skips API requests. Offline data can be stale. |

A wicket schedules Web Push outside the scoring transaction. The server sends batches of up to 16 subscriptions and removes expired endpoints on 404 or 410. The service worker displays notifications using a shared wicket tag, so a newer alert can replace an earlier one. Delivery depends on browser permission, the push service and device settings.

## Two hubs on one host

The [Compose example](compose.yaml) runs two API containers, a Redis service and [Caddy](Caddyfile). Both API containers mount the same local SQLite volume. Caddy balances HTTP requests and WebSocket upgrades. Each socket stays with the process that accepted it.

Both hubs publish on `krikbuzz:demo` and ignore their own messages. A peer receiving a ball notification reads missing rows from SQLite after its own high-water mark. A 400 ms repair poll also checks for gaps when Redis is configured. Non-ball events are forwarded through Pub/Sub. A dropped publication can therefore delay a ball, but SQLite still contains the committed delivery.

This layout requires a shared local filesystem suitable for SQLite WAL. Redis alone cannot synchronize independent SQLite files on different hosts. The [two-hub test](tests/redis.js) uses a temporary shared file and a dedicated Redis instance.

## Latency and capacity

[The smoke test](tests/fanout.js) opens 50 sockets, waits for all to complete initial replay, then checks four consecutive deliveries per client. One client disconnects, misses two deliveries and must receive them in order before the following live delivery.

The following sample covers the local release candidate and the Railway deployment of `6a9a65f`. Both runs used the same development machine.

| Target | Events | Raw p95 | Raw maximum | Estimated client clock offset | Adjusted maximum |
| --- | ---: | ---: | ---: | ---: | ---: |
| Local process | 200 | 9 ms | 9 ms | 0 ms | 9 ms |
| Railway origin | 200 | 203 ms | 211 ms | +49.5 ms | 161.5 ms |

Both runs passed ordered reconnect. For the remote run the script sampled five health requests and used the fastest round trip (233 ms). It estimated the clock difference as the client request midpoint minus `X-Server-Time`. Subtracting that offset from the raw maximum gives 161.5 ms. The test asserts an adjusted maximum below one second. Asymmetric network paths can bias that estimate. This measures server timestamp to WebSocket receipt, excluding browser rendering, and is not a latency guarantee.

### Verification notes for 6a9a65f

- The deployment check verified seven consecutive stored scores and local model lines through delivery 9760. The largest gap in that sample was 2,401 ms. During container replacement the interval between 9735 and 9736 reached 4,695 ms. A single process with a mounted volume cannot simulate balls while the process is stopped.
- Ask refused requests for absent players including Sachin Tendulkar and MS Dhoni. Australia’s wicket count and the Sharma–Hazlewood matchup matched the delivery history. A separate test found that a provider could turn a ranking into a count. The follow-up regression checks “Who has cleared the ropes the most?” against a fixture with multiple batters.
- Both the Groq path and the local fallback allowed ordinary criticism of play and blocked personal attacks in a private seven-message test. No test messages were sent to public chat.
- Chrome restored the offline scorecard and reconnected. The speech recognizer transcribed a recorded score question and the live answer referenced delivery 9761. With the match tab closed, the worker received and displayed the wicket at 149/4 on delivery 9788. Registration can depend on the browser's notification service.
- The isolated Redis test ran two application processes against one temporary SQLite file. The deployed service ran one replica.

To repeat the public check in PowerShell from the repository root, use an origin you operate.

```powershell
$env:LIVE_URL = 'https://krikbuzz-pg-production.up.railway.app'
npm.cmd run smoke
npm.cmd run test:live
Remove-Item Env:LIVE_URL
```

### What would break first at 100,000 fans?

The first things to measure are outbound bandwidth, per-socket memory, compression CPU and event-loop delay. At an illustrative 3 KB per live event, 100,000 recipients require about 300 MB per delivery, or 125 MB/s at the 2.4-second cadence before compression and transport overhead. A reconnect burst adds database reads and large replay queues. The 50-client result does not establish capacity at this scale.

| Pressure point | Current constraint | Next engineering step |
| --- | --- | --- |
| Fan-out | One loop walks each hub's sockets and sends full state | Partition gateways by match, send deltas and serve cached snapshots |
| Persistence and replay | Synchronous SQLite writes and unbounded HTTP history after `since` | Move to a transactional shared database and durable ordered stream, page archive reads and control replay rates |
| Duplicate simulation | Local database locking coordinates writers on one host | Elect one simulator per match with fencing to reject stale writers |
| Leaderboard | Indexed totals with individual rank queries and top-100 broadcasts | Cache ranks, coalesce broadcasts and stagger client refreshes |
| AI and notifications | Per-process budgets, worker queues and push batches | Share quotas, isolate background work and monitor queue age |

## Walkthrough checkpoints

1. **Disconnect a fan.** Follow `cursor.current` in [live.js](client/live.js) and `replay()` in [hub.js](server/hub.js). Show that an extra and a legal delivery can share a label but have distinct sequences.
2. **Explain one answer.** Compare wickets taken with wickets lost, then trace the returned `seq` to [matchBalls](server/store.js). Show why the model never supplies a numeric score.
3. **Race a prediction against the first ball.** Trace the immediate transactions, window check and unique key in [store.js](server/store.js).
4. **Discuss scale.** Run the smoke test, explain the clock estimate, then separate the measured 50-client result from the capacity plan above.

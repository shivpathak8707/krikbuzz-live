# Architecture

```mermaid
flowchart LR
  UI[React dashboard] -->|HTTP and bearer JWT| API[Express]
  API -->|read and write| DB[(MongoDB)]
  Clock[2500 ms interval] --> Writer[Serialized simulation]
  API -->|predict or admin tick| Writer
  Writer -->|insert scored ball| DB
  Writer -->|after insert| Hub[ws replay and broadcast]
  DB -->|ordered history| Hub
  Hub -->|ball, commentary, chat, leaderboard| UI
  Writer -->|async| Worker[Commentary]
  Worker --> DB
  Worker --> Hub
  Worker --> Groq[Optional Groq]
  API -->|moderation and recap| Groq
```

## Ownership and data

One Express process owns one match named demo. Each T20 innings ends at 120 legal deliveries, ten wickets or a successful chase. The model simulates singles, doubles, triples, boundaries, wickets, wides and one-run no-balls. It excludes byes, run-outs, free-hit rules and weather adjustments. Wides and no-balls contribute extras and do not advance the over. No-balls count as balls faced in this simulator. Bowling rotates through five bowlers. The next delivery after the result starts a new round.

- **User** stores unique normalized email, display name, bcrypt hash and fan/admin role.
- **Ball** stores a unique global seq, round, innings, one-based over, delivery event, complete resulting score snapshot and subsequent line/source. Matching snapshots and events share one atomic insert. The latest document restores all cricket state on startup.
- **Prediction** stores user, name, round, innings, over, bucket and nullable points. The compound unique index on round, innings, over and user makes duplicates impossible for demo. Each delivery and prediction insertion enters the same in-process queue. The next available over is one beyond the last started over. Any delivery, including an extra, locks its over. The UI also sends round to prevent stale submissions across resets.
- **Chat** stores match, author, text and timestamps. The latest 50 messages are read using descending MongoDB IDs and displayed oldest first.

Closing an over or ending an innings settles all outstanding picks for that over using its actual total, including extras. Bucket distance zero, one or two yields 10, 3 or 0 points. Repeating settlement only updates null points. A failed settlement is retried before advancing. On restart a closing tail event is settled again before the next tick. The leaderboard aggregates settled scores across rounds, returns the top 50 and refreshes on an invalidation event.

## Replay

1. The client fetches /api/matches and recent history. GET /api/matches/demo/balls?since=N streams an ascending JSON array inside a balls object through the latest committed high-water mark. The UI retains 240 recent deliveries. MongoDB retains full history unless bounded retention is configured.
2. The WebSocket at /ws?matchId=demo&since=N snapshots that mark and starts buffering broadcasts synchronously. It streams matching persisted balls through the mark in batches of 100.
3. It drains the buffered events before switching to direct sends. Only ball events advance the cursor. Later commentary patches use the same seq. Reconnect refreshes chat, standings and recent commentary.
4. The browser discards duplicates, reconnects on gaps and resumes with its last accepted seq. Ping/pong detects inactive clients. Slow consumers exceeding queue or buffer thresholds disconnect and recover from storage.

Broadcast follows the insert, before commentary and settlement. The timer targets 2.5 seconds. Database stalls, event loop congestion and network failures can violate the latency target. A crashed writer resumes at the last committed seq. Missing commentary is scanned and repaired on restart. Run a supervisor for fatal tick failures.

## AI and security

Groq calls have a 6.5 second timeout and at most six distinct jobs may be active per process. The provider honors Retry-After on 429 responses and backs off after failures. Ball broadcasts never await Groq. Commentary must contain precisely the stored matchup, outcome and score in model-composed order with punctuation. Recaps require three distinct valid indices into computed facts. Deterministic defaults carry a rule-based label. Recaps are cached for the latest completed innings. The Ask endpoint maps supported queries to computations on the latest persisted snapshot. It rejects unknown inputs and never forwards questions to a model, database query language or executable interpreter.

JWTs are HS256, expire after 12 hours and are stored in tab session storage. Every protected request checks the signature and reloads the user. Signup never takes a role. Passwords use bcrypt cost 12 with a 72-byte limit. Helmet, bounded JSON, server-side field checks and React escaping limit exposure. Public sockets are read-only. Authentication has an IP limit and chat has a process-local sliding window. Restart clears both. Chat filtering is heuristic and cannot guarantee semantic safety. See README for fallback behavior and provider data sharing.

## Scaling limits

At 100,000 connected users, socket memory, network fan-out and per-over leaderboard refresh bursts are likely to saturate a single Node process first. Reconnect storms multiply MongoDB history reads. Each full score snapshot trades disk space for simple recovery. Unbounded history grows continuously. The global ranking currently scans settled predictions, and the single prediction queue can delay deliveries under contention. The 50-client local test does not establish capacity at larger scale.

Before horizontal scaling, move generation to an elected writer with fencing and enforce over locks transactionally. Separate stateless API and WebSocket gateways, partition by match, distribute ordered events through a durable stream, and preserve database replay for gaps. Materialize standings, share rate limits, queue AI work durably, compress event payloads, checkpoint snapshots periodically and archive older deliveries behind the same history interface. Monitor write latency, replay depth, sequence gaps, connection churn and provider failures.


## Offline, speech and push

Vite emits a versioned service worker with a specific list of static shell files. Installation caches those files before activation and activation removes earlier shells. API requests, credentials and private chat are excluded. The browser separately stores 32 recent public ball snapshots in localStorage. Each includes both scorecards and the delivery timestamp. An offline launch renders these snapshots. The online event reopens the WebSocket using the saved cursor. The client recovers gaps and shows a saved label until connected. Browser storage eviction and a first visit without connectivity cannot provide a scorecard.

SpeechRecognition or webkitSpeechRecognition returns final transcripts. The text follows the same validation and auth path as a typed question. Speech synthesis is an explicit action on an answer. The application does not store microphone audio.

GET /api/matches/demo/push/key returns only the public VAPID key. Authenticated POST /api/matches/demo/push registers or removes an endpoint. The Subscription collection stores a unique HTTPS endpoint, owner, encryption keys and last claimed sequence. The endpoint host allowlist covers FCM, Mozilla, Windows and Apple push services. Treat subscription details as private capabilities. After live broadcast, a separate queue processes new wicket events in order. Replay emits no pushes. Each endpoint uses a conditional sequence claim before encrypted VAPID delivery with a two-minute TTL. HTTP 404 and 410 remove stale subscriptions. Claims favor at-most-once delivery. Crashes, temporary network failure or a large queue can lose alerts. The worker serializes duplicate checks, retains 128 recent sequence markers and tags notifications by sequence. At scale use a durable outbox and parallel per-device workers.

## Commentary throughput

Only valid open demo sockets count as viewers, including guests. The first connection schedules one warmup after 1.2 seconds for up to three unenhanced deliveries. Later groups flush at 11 deliveries or 28 seconds. The last disconnect cancels queued calls. The live writer emits the persisted ball immediately. Local lines remain available while a serialized queue requests model output. It checks audience presence again before sending. Per-sequence tracking suppresses overlaps. Each validated line conditionally replaces a fallback, and an existing Groq line cannot be overwritten by repair. The rolling replay path reads saved commentary without issuing new model calls.

The same key serves Qwen commentary, GPT-OSS 120B answer phrasing and recaps, and legacy-model moderation. Missing overrides inherit GROQ_MODEL. The provider never switches model on failure. Ask never sends user questions to Groq. It sends two server-computed phrasings and accepts only a choice of index.

The groq_budgets collection holds one revisioned document per model. Each reservation atomically compares and increments the revision before a network request. Concurrent callers retry conflicts and fail closed. Recent reservations use a 24-hour rolling window (90 requests, 180,000 tokens) and a nested minute window (8 requests, 7,000 tokens). Unspent Ask and recap slots retain a 1,000-token allowance each. Estimates include UTF-8 message bytes, 256 overhead tokens and the completion cap (768 commentary, 256 otherwise). Ambiguous failures remain charged. The bounded ledger stores hashes and validated results, never request credentials or raw chat. Exact requests share a local promise. The database suppresses duplicate in-flight reservations for 15 seconds and reuses validated responses within the window.

Provider remaining-request and remaining-token headers further constrain local budgets until reset. HTTP 429 honors Retry-After and exhausted bucket resets. Cooldowns survive restarts. Diagnostics report task, status, time and numerical balances only. If the provider or budget store fails, existing deterministic fallbacks apply. The ledger cannot atomically coordinate other applications sharing the organization.

## Archived paid Render topology and handoff

The separate render.paid.yaml Blueprint runs the non-root production web image behind Render HTTPS/WSS ingress, plus one MongoDB private service in the same workspace and region. Both API and WebSocket upgrades use the web process port. The database binds internally to 27017, authenticates the dedicated readWrite user in krikbuzz and persists /data/db on a 10 GB disk. Web startup waits up to 60 seconds for a private database. The root credential stays with MongoDB. Internal MongoDB traffic has no application-layer TLS. Service secrets belong in Render environment settings. Stable VAPID key pairs are checked at startup on Render.

A brief rolling web revision overlap can produce an attempted insert at the same sequence. The unique index chooses the stored event. A losing tick adopts and broadcasts the persisted suffix, without duplicate push dispatch. This protects continuity during handoff. It does not coordinate chat, in-memory limits, commentary broadcasts or prediction writes across multiple workers. Keep the steady-state replica count at one. Single-disk maintenance can interrupt the feed. Health checks are liveness probes and operators must monitor actual sequence progression.

## Free submission topology

The default render.yaml builds one Docker web service on Render Free. The same Express process serves the Vite bundle, HTTP API and WebSocket upgrades over Render HTTPS/WSS. It uses a TLS Atlas SRV URI from MONGODB_URI, a ten-connection application pool on Render and a 30-second server selection timeout. Atlas contains all durable match and account state. JWT and VAPID material lives in persistent Render environment settings. The app uses no Render disk. No simulated time advances during idle sleep. On wake the latest persisted ball, pending settlement and unfinished commentary repair restore processing.

## History retention and reconnect

BALL_RETENTION_COUNT defaults to 36000 in the free Blueprint only. An absent or zero setting preserves legacy history. A valid nonzero setting protects at least 240 and at most 36000 recent sequence positions. On startup, round completion and every 120 deliveries a background job finds the last terminal result at or before the protected boundary, strictly before the latest round. It deletes only the older prefix ending at that result. No generic TTL index expires individual deliveries. Active HTTP and socket history readers can defer pruning within the process. Cleanup failures are retried at the next scheduled opportunity. No user, chat, prediction, ranking or push records are deleted by this job.

Requests inside the window get complete ordered replay. For an older cursor, the server returns the retained suffix in ascending sequence. On a gap the browser resets its cursor and loads a current scorecard and recent history. Deleted history cannot be replayed. The API never renumbers deliveries. The free tier bounds simulator storage but unrelated write volume and index growth still require monitoring. See README for operational limits.

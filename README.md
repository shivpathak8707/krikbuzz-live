# Krikbuzz Live

A simulated India vs Australia T20 match for AccioJob India AI Open Round 2. All play, results and lineups are fictional. React, Vite and Tailwind run on top of Express, native ws and Mongoose.

## Evaluator login

Open [Krikbuzz Live](https://krikbuzz-live-21lz.onrender.com) and select **Sign in**. This public, disposable fan account is for the hosted demo only. It has no administrator privileges.

| Field | Value |
|---|---|
| Email | `krikbuzz-evaluator-cb477e881c@example.com` |
| Password | `gLyohvc43gqXoRcuCWxzZ4o1` |

1. Choose a runs bucket in **Predict the over** and select **Lock prediction**. If another judge has already predicted, wait for the next over.
2. Open **Fan chat** and send a short cricket message.
3. In **Ask the Match**, try "Who is the top scorer?" or "What is the current run rate?"

The account, predictions and chat history are shared. Keep personal information out of chat and never reuse this password.

See the [AI usage log](AI_USAGE.md) for development assistance and verification details.

## Submit today with Render Free and Atlas Free

The default [render.yaml](render.yaml) defines **one Free Docker web service**. No private service, disk, managed Render database, worker or scheduled job is included. The separate [render.paid.yaml](render.paid.yaml) is an archived paid alternative. Do not apply it for this setup.

1. In MongoDB Atlas create a project and a **Free (M0)** cluster. Choose Singapore if offered or a nearby free region. Skip sample data. Under Database Access create a dedicated password user with only readWrite on the krikbuzz database. Save the password privately. Use Connect → Drivers → Node.js and copy the SRV URI. Set the database path to /krikbuzz before the query string, keep the options supplied by Atlas and percent-encode special characters in the user and password. The URI should start with mongodb+srv:// and use the actual cluster hostname. Keep TLS enabled.
2. From the repository root with Node 24 and dependencies installed, generate a dedicated VAPID pair once using the private file command under Install and use the bonus features below. Keep it outside Git. Use the same keys after restarts. Have an existing free-quota Groq key ready. Use no paid add-ons or billing upgrades.
3. In a Render Hobby workspace without a payment method, choose New → Blueprint and connect shivpathak8707/krikbuzz-live, branch main, file render.yaml. Review that exactly one web service appears on **Free** before applying. If using the manual New → Web Service flow, select Docker, Singapore, Free, root repository context, ./Dockerfile, no command overrides, health check /api/health and auto-deploy Off. Use a unique name if krikbuzz-live is unavailable. Never select a paid plan to resolve a name conflict.
4. Supply MONGODB_URI, GROQ_API_KEY, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY and VAPID_SUBJECT (mailto: followed by a monitored address) in the Render secrets UI. The Blueprint generates JWT_SECRET once. For manual setup generate and save a random 48-byte secret in a password manager. Set PORT=10000, NODE_ENV=production, TRUST_PROXY_HOPS=1, GROQ_MODEL=openai/gpt-oss-20b, GROQ_COMMENTARY_MODEL=qwen/qwen3.8-27b, GROQ_ASK_MODEL=openai/gpt-oss-120b and BALL_RETENTION_COUNT=36000. Leave MONGO_HOST, MONGO_APP_PASSWORD, MONGO_INITDB_ROOT_*, LOCAL_ONLY and GROQ_RETRY_AT_MS unset. Never upload the local .env file.
5. As soon as the web service exists, open Connect → Outbound. Add **all** displayed IP ranges to Atlas Network Access → IP Access List. These addresses are shared regionally. Avoid universal access. If the first deploy cannot reach Atlas before the allowlist is active, use Manual Deploy → Deploy latest commit after Atlas reports the rules active.
6. Open the assigned HTTPS URL and check /api/health for {"status":"ok"}. Confirm the sequence at /api/matches advances and browser DevTools shows a secure /ws connection. Use the evaluator login above for judging. An external uptime monitor may issue unauthenticated GET /api/health. This repository has no login pinger or keep-awake job.

**Cold starts and limits.** Render Free sleeps after 15 minutes without inbound traffic. Incoming HTTP requests or WebSocket messages count. A new visit wakes the process and can take about a minute. While asleep no deliveries or notifications are produced. On startup Atlas supplies the last stored state. The simulator continues from the next sequence without inventing deliveries for elapsed downtime. Open the app shortly before judging. Keep within Render's shared free hours, bandwidth and build minutes, Atlas limits and Groq free quotas. Without billing, quota exhaustion can suspend service or builds. Free hosting has no always-on guarantee.

**Storage.** Atlas Free limits combined uncompressed BSON and indexes to 0.5 GB. The Blueprint retains at least 36,000 recent deliveries (about 25 hours of normal running), the active round and any round crossing the boundary. A development sample of 1,000 simulated deliveries measured about 3 KB per document at the high end, roughly 108 MB for 36,000 before indexes. This is an estimate. Set BALL_RETENTION_COUNT to 240–36000 to adjust the protected window. A blank value or 0 disables cleanup for legacy installations. Lowering it permanently removes eligible older completed rounds. Export history first if required. Chat, accounts, predictions, scores and subscriptions are preserved. Monitor Atlas data and index usage, especially beyond 350 MB. No finite storage limit can guarantee indefinite retention of unlimited fan activity. Use a dedicated empty Free cluster for the demo.

See [Render Free limits](https://render.com/docs/free), [Render outbound addresses](https://render.com/docs/outbound-ip-addresses), [Atlas Free setup](https://www.mongodb.com/docs/atlas/tutorial/deploy-free-tier-cluster/) and [Atlas limits](https://www.mongodb.com/docs/atlas/reference/free-shared-limitations/).

## Run locally with Node 24

From the repository root in PowerShell, run

```powershell
npm.cmd ci
npm.cmd run build
npm.cmd run local
```

Open http://127.0.0.1:3000. No keys are required. The local launcher uses a real MongoDB 7.0.24 process bound to loopback, downloads its binary on first use (about 600 MB on Windows), and stores the database and generated JWT secret in ignored .local/. Stop with Ctrl+C. Keep .local private. This launcher overrides MONGODB_URI and is for local use only.

Select **Sign in → New fan? Create an account**. Use a separate test address you control, a non-sensitive display name and a unique password of 8 or more characters (72 bytes maximum). The hosted evaluator account is not seeded in local databases. To exercise the admin endpoint in a managed development database, create an account first, then as database operator run the following in mongosh against the app database using that account's normalized email.

```js
db.users.updateOne({email:"your-account@example.org"},{$set:{role:"admin"}})
```

Use the returned login token as `Authorization: Bearer <token>`. The server reloads roles on each authenticated request.

## Managed MongoDB and hot reload

Copy .env.example to .env and set the following values. Generate a random JWT signing secret in a password manager. Keep it out of source control.

| Variable | Purpose |
|---|---|
| JWT_SECRET | Required for start/dev and Compose. Use a random secret of at least 32 characters. |
| MONGO_HOST and MONGO_APP_PASSWORD | Private MongoDB hostname without port and app password. Take precedence over MONGODB_URI outside local mode. |
| MONGO_INITDB_ROOT_USERNAME and MONGO_INITDB_ROOT_PASSWORD | Database bootstrap only. Never provide the root password to Express. |
| MONGODB_URI | Persistent MongoDB URI including database name. Defaults to mongodb://127.0.0.1:27017/krikbuzz. Use authentication and TLS for externally hosted MongoDB. See the private network limitations below. |
| PORT | Express port, default 3000. Compose maps this host port to 3000. |
| GROQ_API_KEY | Optional. Enables Groq moderation and grounded commentary and highlight selection. |
| GROQ_COMMENTARY_MODEL | qwen/qwen3.8-27b for live commentary, reasoning disabled. |
| GROQ_ASK_MODEL | openai/gpt-oss-120b for grounded answer selection and innings recaps. |
| GROQ_MODEL | Legacy model and moderation model, default openai/gpt-oss-20b. An unset workload model inherits this setting. |
| VAPID_PUBLIC_KEY | Public application server key used by the browser. |
| VAPID_PRIVATE_KEY | Matching secret signing key for Web Push. Keep server-side only. |
| VAPID_SUBJECT | Contact URI such as mailto:ops@example.org. Set a monitored address. |
| GROQ_RETRY_AT_MS | Optional Unix timestamp in milliseconds to preserve a provider cooldown during a restart. |
| TRUST_PROXY_HOPS | Optional fixed count of trusted proxy hops for IP limits. Leave empty for direct connections. Restrict origin access before enabling. |

Run `npm run dev` with MongoDB available and PORT=3000. Vite proxies /api and /ws. For a different backend port, adjust vite.config.js. Use `npm run build` followed by `npm start` for the same-origin production server.

## Verification and status

- [x] Persistent match, innings reset, batting/bowling, extras, replay, commentary and fan UI.
- [x] Fan/admin authorization, chat, Ask, predictions and all-round leaderboard.
- [x] Optional three-highlight innings recap. Commentary and recap use constrained selection or labeled rules. Ask computes supported statistics locally and can use Groq to choose between verified phrasings.
- [x] `npm test` runs scoring tests, API integration, restart, reconnect and 50-client checks using an isolated temporary MongoDB and injected mock providers. It never connects to your configured database.
- [x] `npm run build` then `npm run smoke` uses installed Microsoft Edge and a temporary database. It checks three viewport widths and fan flows.
- [x] Production deployment is complete on Render Free. Full production capacity testing remains pending. Redis is omitted.

Chat is public. With Groq configured, the provider receives message text for moderation and generated match facts for selections. A local normalized blocklist runs first. If the provider fails, times out, returns an invalid verdict or is disabled, the server applies that blocklist and restricts characters. Blocked messages return 422. The filter may miss obfuscated or multilingual abuse and may reject innocent terms. Five attempts per fan per rolling ten seconds include blocked submissions. Review moderation before public use.

## Deployment

For a local container stack, set JWT_SECRET in .env and run `docker compose up --build`. Open http://127.0.0.1:3000. Compose keeps MongoDB private on the project network with a named volume. Use `docker compose down` to stop and retain data.

For hosting, build with `docker build -t krikbuzz-live .` and configure a single always-on container with a persistent managed MongoDB, JWT_SECRET and platform PORT. The non-root image serves dist, /api and /ws on 0.0.0.0. Terminate TLS at the ingress, forward WebSocket upgrades, set idle timeout above 40 seconds, use /api/health for liveness and configure restart on failure. Disable scale-to-zero and overlapping replicas. Back up MongoDB and monitor disk capacity and delivery lag. See ARCHITECTURE.md for scaling and failure modes.


## Groq diagnostics

Both server launchers resolve the root .env by module path. Existing process variables take precedence. Restart after changing configuration. Use node verify-groq.js for an opt-in integration check that spends a few Groq requests with synthetic chat and an isolated MongoDB. It validates grounded Ask responses locally, two moderation verdicts, recap selection, and a persisted commentary update over WebSocket. No real fan history is needed.

For an **existing Render service**, set GROQ_COMMENTARY_MODEL=qwen/qwen3.8-27b and GROQ_ASK_MODEL=openai/gpt-oss-120b in Environment. Keep the existing key, GROQ_MODEL, database URI, JWT and VAPID entries. Leave GROQ_RETRY_AT_MS blank unless deliberately applying a global pause. Save changes without deploying, then manually deploy the latest main commit on the same service. No database migration or reset is needed.

A valid guest or signed-in demo WebSocket enables commentary. Health checks, startup repair and an empty audience use no Groq commentary calls. Scores and local lines appear immediately. After a short connection debounce, up to three recent deliveries can receive a Groq upgrade. Subsequent batches cover 11 deliveries or 28 seconds, whichever happens first. Only validated model lines receive the Groq label. Disconnecting the last viewer discards pending work.

The MongoDB ledger caps each model at 90 requests and 180,000 estimated tokens per rolling day, 8 requests and 7,000 estimated tokens per rolling minute. It holds back 15 question slots and 10 recap slots per day and one each per minute. With only commentary on a model this permits up to 65 batches per rolling day, roughly 29 minutes of continuous viewing at full batch size. Smaller batches, safety margins and other organization traffic can reduce coverage. The first deployment cannot infer previous consumption until Groq returns headers. Rate limits pause only the affected model. Never rotate keys to work around a limit. The simulator and deterministic answers continue.

The opt-in verification script consumes real organization quota outside the deployed ledger. Run it sparingly. Regular tests use no external Groq calls. See [Groq limits](https://console.groq.com/docs/rate-limits) and [reasoning controls](https://console.groq.com/docs/reasoning).

## Install and use the bonus features

Run `npm run build` and `npm run local`, then visit http://127.0.0.1:3000. Use HTTPS on other devices. The production build enables service workers. Vite development mode keeps them off.

- **Offline scorecard**. Visit online once and wait for the live score. Install from the browser menu or the Install button when offered. On iOS use Share → Add to Home Screen. Reload offline to see the saved scorecard, delivery time and offline status. Reconnection resumes from the saved sequence. The app stores the last 32 public deliveries locally. Clearing site storage removes the cache. Chat, authentication, predictions and Ask require connectivity.
- **Voice**. Sign in, select Ask the Match and press the microphone. A final English transcript submits automatically to the same authenticated Ask endpoint. Listen reads a response aloud when speech synthesis is available. Recognition can use the browser vendor’s cloud service. Text entry remains available without microphone support or permission.
- **Wicket alerts**. Sign in, choose Wicket alerts and grant notification permission on a supported browser. Turn off wicket alerts unsubscribes the device. Alerts continue across logout until switched off or browser permission is revoked. On iOS use the installed Home Screen app. The local launcher creates a persistent VAPID pair in ignored .local/vapid.json and uses a development contact. Set VAPID_SUBJECT to a real contact for delivery testing.
- **Hosted setup**. Generate a dedicated pair once with the installed web-push library using the following command in a private terminal. It writes an ignored file without printing keys and refuses to overwrite it. Transfer the two values to your hosting secret manager and set VAPID_SUBJECT. Keep the same keys across restarts. Key rotation requires users to resubscribe. Push remains disabled on managed servers without configuration.

```powershell
node --input-type=module -e "import {generateVAPIDKeys} from 'web-push';import {writeFileSync} from 'node:fs';writeFileSync('.env.vapid',JSON.stringify(generateVAPIDKeys()),{flag:'wx',mode:0o600})"
```

To verify actual device delivery, enable alerts and background the app for a simulated wicket. Check for one notification showing the dismissed batter and updated team score. Disable alerts and check the next wicket. Automated tests use a local transport and synthetic browser events, so they do not certify remote push delivery or microphone hardware.

## Archived paid Render alternative

[render.paid.yaml](render.paid.yaml) is an unapplied paid Blueprint. Applying it provisions paid resources. Use only after deployment approval. Keep the repository root as the build context for both services, branch main, workspace shared, region Singapore, one instance per service, auto-deploy off. Do not connect pull request previews to the production database.

| Setting | Web | Database |
|---|---|---|
| Type and name | Web Service, krikbuzz-live | Private Service, krikbuzz-mongo |
| Instance | Starter | Standard |
| Runtime | Docker, ./Dockerfile | Docker, ./Dockerfile.mongo |
| Start | Image CMD, no override | Image CMD, no override |
| Port | 10000 | 27017, private only |
| Health | /api/health | Private TCP port |
| Disk | None | mongo-data, 10 GB at /data/db |

1. Review the Blueprint or use its exact values manually. The official MongoDB 8.0 entrypoint creates the administrator and a dedicated krikbuzz readWrite user on the first **empty** disk. Keep generated MONGO_INITDB_ROOT_PASSWORD and MONGO_APP_PASSWORD distinct and backed up in a secret manager. Changing Render variables alone does not change credentials already stored on disk. Coordinate rotations with MongoDB user updates.
2. For manual setup start the database first. Copy its Internal hostname without the port to MONGO_HOST. Supply only the application password as MONGO_APP_PASSWORD on the web service. The Blueprint links both through fromService. Leave MONGODB_URI and LOCAL_ONLY unset. Use NODE_ENV=production, PORT=10000, TRUST_PROXY_HOPS=1 and a persistent random JWT_SECRET. Confirm the trusted proxy count through the actual ingress before relying on IP limits.
3. Supply GROQ_API_KEY, GROQ_MODEL=openai/gpt-oss-20b and a dedicated persistent VAPID pair and subject following the key instructions above. The Render startup path checks the pair and contact. Never paste secrets into the Blueprint, browser, issue tracker or Git. Never regenerate VAPID on each boot.
4. After approval and launch, check the assigned HTTPS hostname, GET /api/health, the demo sequence over several seconds, and wss://<assigned-host>/ws?matchId=demo&since=<latest-seq>. Verify replay, signup and chat with a disposable fan account. Keep admin testing in an isolated development database. Do not promote a public test login. Check push registration on the final origin.
5. Keep one paid web instance always on. A database restart interrupts scoring. The web process exits on tick failure and resumes the last durable sequence when restarted. Test authenticated backups and restores, track disk utilization and alert on stalled sequences. The 10 GB volume has finite retention with continuous full snapshots. Private MongoDB uses authentication on the internal network without MongoDB-level TLS. Do not expose port 27017 publicly.

Render references include [MongoDB disks](https://render.com/docs/deploy-mongodb), [private networking](https://render.com/docs/private-network), [WebSocket transport](https://render.com/docs/websocket) and [Blueprint fields](https://render.com/docs/blueprint-spec).

## Round 2 contract audit

| Route | Behavior |
|---|---|
| GET /api/health | Returns {"status":"ok"} for process liveness |
| POST /api/auth/signup and /api/auth/login | email and password, plus name at signup. Return token and user. Signup ignores role. |
| GET /api/matches | Includes demo with live scorecards and next target |
| GET /api/matches/:id/balls?since=N | All retained later deliveries in ascending order under balls |
| WS /ws?matchId=demo&since=N | Replay followed by live ball messages with integer seq. Commentary follows separately. |
| POST /api/matches/:id/predictions | Bearer, innings, over and bucket. Optional round protects against stale picks. Unique until reset. Awards 10/3/0. |
| GET /api/matches/:id/leaderboard | Top 50 settled totals across rounds |
| POST /api/matches/:id/chat | Bearer and text, persisted and broadcast. 422 for blocked content and 429 after five attempts per ten seconds. |
| POST /api/matches/:id/ask | Bearer and question, verified answer or refusal |
| POST /api/matches/:id/simulate | Admin bearer only, advances one delivery |

Use demo for :id. Browser features include scorecards, batting and bowling, over totals, latest-first commentary, connection status, loading and empty states, chat, predictions, rankings and Ask. The simulator covers the documented cricket subset. Desktop and mobile viewport checks do not replace a manual accessibility audit.

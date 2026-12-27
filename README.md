# VMS Security

**Architecture (one line):** Browser **Next.js** console → **NestJS** control plane (PostgreSQL, Redis, Socket.IO) → **MediaMTX** RTSP/HLS/WebRTC ingest → **Python AI worker** (stub today; ONNX next).

Self-hosted CCTV VMS with per-camera RTSP, live multi-tile view, and AI anomaly alerts.

## Quick start (Docker Compose)

```bash
cp .env.example .env   # set a unique MTX_API_PASSWORD; replace all development secrets
docker compose up --build
```

| Service | URL |
|---------|-----|
| Web UI | http://localhost:3000 |
| API | http://localhost:3001/health |
| MediaMTX HLS | http://localhost:8888 |
| AI worker | http://localhost:8000/health |

**Seed logins** (dev only): `admin@vms.local` / `admin123` (Admin), `operator@vms.local` / `operator123` (Operator).

**Troubleshooting:** Login or API errors in the browser? Use either `http://localhost:3000` or `http://127.0.0.1:3000` (both work); the UI calls `/api/*` on the same host. After changing `API_INTERNAL_URL` or `CORS_ORIGIN`, rebuild: `docker compose up --build web api`.

**Host autostart (systemd):** [`docs/ops-autostart.md`](docs/ops-autostart.md)

## Dev without Docker

Prerequisites: Node 20+, PostgreSQL 16, Redis 7, [MediaMTX](https://github.com/bluenviron/mediamtx) binary.

```bash
# Infrastructure
docker compose up postgres redis mediamtx -d   # or run locals yourself

cp .env.example .env
# Point DATABASE_URL, REDIS_URL, MTX_API_URL at localhost

cd apps/api && npm install && npx prisma migrate deploy && npx tsx prisma/seed.ts && npm run dev
cd apps/web && npm install && npm run dev

# Optional stub AI worker
cd services/ai-worker && pip install -e . && uvicorn app.main:app --reload --port 8000
```

Web: http://localhost:3000 · API: http://localhost:3001

## Adding a camera

### Via ONVIF (recommended on LAN)

1. Sign in as Admin → **Cameras** → **Add camera** → **Add via ONVIF**.
2. Enter camera **IP**, **ONVIF port** (default `80`), **username**, **password** → **Discover**.
3. Pick a media profile (main stream is pre-selected when possible) → name → **Save**.
4. API stores the resolved **RTSP URL**, encrypts credentials, and provisions MediaMTX path `cam-<id>`.

**API (same as UI):**

```bash
TOKEN=$(curl -sS -X POST http://localhost:3001/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"admin@vms.local","password":"admin123"}' | jq -r .accessToken)

curl -sS -X POST http://localhost:3001/cameras/onvif/discover \
  -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"host":"192.168.1.50","port":80,"username":"admin","password":"your-pass"}' | jq

curl -sS -X POST http://localhost:3001/cameras/onvif/add \
  -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"host":"192.168.1.50","username":"admin","password":"your-pass","name":"Front door"}' | jq
```

**Testing without hardware:** [ONVIF Device Manager](https://sourceforge.net/projects/onvifdm/) or a camera simulator that exposes `http://<ip>/onvif/device_service` with media profiles. Ensure the API container/host can reach the camera IP (same VLAN or port-forward). Wrong credentials return **401** with a clear message.

**Unit test (profile picker / error mapping):** `cd apps/api && npm run test:onvif-util`

### Manual RTSP

1. **Cameras** → **Add camera** → **Manual RTSP**.
2. Paste **RTSP URL** and optional stream credentials.
3. Save — MediaMTX path is provisioned as above.

**Demo RTSP (no secrets):**  
`rtsp://wowzaec2demo.streamlock.net/vlc/mp4:BigBuckBunny_115k.mp4`

If a tile shows “Stream unavailable”, confirm MediaMTX is running and the camera URL is reachable from the MediaMTX container/host.

## Stream Health & incident response

**Upgrading Compose:** add a unique `MTX_API_PASSWORD` to your existing `.env` before starting the updated API and MediaMTX together. Keep `ENCRYPTION_KEY` unchanged. The API container applies the Prisma migration on start. It resets unverified MVP status flags, not camera registrations. The control API is bound to host loopback; Compose grants the Nest service a dedicated `vms` API account. Standalone MediaMTX defaults to local API access; configure the same account on both sides when using remote access. Protect the media network separately: a VMS login does not secure direct media ports.

1. Check **Live View** or **Cameras**. Open the camera's status to see its filtered **Stream Health** log. The player reports actual browser playback separately from server ingest.
2. Filter by camera, incident state and response. Filters survive reload. Fleet counters always cover all cameras; **Awaiting response** counts only open, unacknowledged incidents. The log also allows review of unacknowledged past outages. Times are WITA (Asia/Makassar).
3. **Acknowledge** records the first responder and time without closing the outage. Check the preview, camera power, network and credentials. New incoming data closes the same incident automatically; a later outage creates a new record. Camera removal preserves history and marks open records removed, not recovered.

The API polls MediaMTX v3 approximately every five seconds, even with no console open. It provisions only registered RTSP/ONVIF sources, including after a MediaMTX restart. **Continuous ingest replaces on-demand pulling**: budget camera connections, bandwidth and HLS remuxing for all configured cameras. No network discovery or probes beyond configured devices. The existing AI worker is a random-score stub and is unrelated to stream incidents.

- Streaming requires a ready RTSP path with increasing received bytes. Not-ready paths and stalled traffic must persist for at least ten seconds across checks. This measures ingest, not camera power, video content, frozen images or end-to-end playback.
- Checking / unverified / setup errors do not create outages. Samples older than 15 seconds expire; loss of MediaMTX telemetry does not close existing incidents. Check the control API credentials and path configuration if unverified status persists. Gaps in monitoring are not backfilled.
- Admin and Operator JWTs can read `GET /incidents?cameraId=<uuid>&state=open&ack=pending&page=1` and `PATCH /incidents/:id/ack`. Optional state: `open|recovered|removed`; response: `pending|acknowledged`. Results are paged in groups of 20. Only admins can configure cameras. There is no client-side outage or recovery injection endpoint.
- Source URLs are write-only and encrypted on new writes. Existing plaintext MVP URLs remain readable by the service; re-enter them to encrypt them. Replacing an address clears old credentials unless re-entered. The worker receives `mtxPath`, not source credentials.

Tests: in `apps/api`, run `npm run test:streams` and `npm run test:onvif-util` after generating Prisma. For the full database test, provision an **empty disposable PostgreSQL database**, run `DATABASE_URL="$TEST_DATABASE_URL" npx prisma migrate deploy` and `npm run test:streams` with `TEST_DATABASE_URL` exported.

## Environment variables

See [`.env.example`](.env.example). Important:

| Variable | Purpose |
|----------|---------|
| `DATABASE_URL` | PostgreSQL |
| `REDIS_URL` | Queues / future BullMQ |
| `JWT_SECRET` | API auth |
| `ENCRYPTION_KEY` | 32-char key for RTSP password encryption at rest |
| `MTX_API_PASSWORD` | Required for Compose; API-only MediaMTX account |
| `WORKER_API_KEY` | Shared secret for AI worker → API |
| `NEXT_PUBLIC_*` | Browser API + MediaMTX public URLs |
| `ONVIF_TIMEOUT_MS` | Optional ONVIF SOAP timeout in ms (default `15000`) |

## Repo layout

```
apps/web          Next.js operator UI
apps/api          NestJS REST + WebSocket
services/ai-worker  FastAPI stub scorer
infra/mediamtx    Base MediaMTX config (dynamic paths via :9997 API)
docs/             AI worker contract
```

## Stub vs complete (MVP)

| Area | Status |
|------|--------|
| Monorepo + Compose | ✅ |
| Auth (JWT, Admin/Operator) | ✅ |
| Camera CRUD + MediaMTX provision API | ✅ |
| Live grid (HLS via hls.js) | ✅ |
| Stream monitoring and persistent incidents | ✅ |
| AI alerts + WebSocket push | ✅ |
| AI inference (ONNX/YOLO) | 🔶 Stub random scores |
| ONVIF discovery (IP + credentials) | ✅ |
| Recording / playback | ✅ Opt-in per camera; smart search indexes stored clips |
| Smart search (clothing / hat / markings) | ✅ One natural phrase, local visual attributes, not identity |
| User management UI | 🔶 Settings stub |

## Smart recording search

Recording is **opt-in per camera** (`recordEnabled`). The API writes short MP4 segments from the MediaMTX restream into `RECORDINGS_DIR`. The Python worker samples those files and stores local visual attributes: upper clothing color (black, red, blue, …), hat, and markings such as dark/light upper or hi-vis. Search never claims identity.

1. Admin → **Cameras** → enable **Record this camera**.
2. Open **Smart Search**. Type one phrase such as `topi` or `pake topi putih` (Indonesian or short English). Optional advanced filters stay collapsed.
3. Results are chronological across up to 16 cameras, with thumbnails. **Jump to clip** opens the stored file at the matched offset.

Tests:

- Model (synthetic frames, not search fixtures): `cd services/ai-worker && python -m unittest tests.test_attributes_model`
- Search fixtures (filter, chronology, dedupe, empty result, 16-camera cap): `cd apps/api && npm run test:search-fixture`
- Phrase parser (Indonesian + English intent): `cd apps/api && npm run test:search-intent`

ONNX pipeline: see [`docs/ai-worker-contract.md`](docs/ai-worker-contract.md).

## License

TBD — add before production deploy.
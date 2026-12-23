# SanRemes growth service (Vercel, cron-driven)

Separate bounded-autonomy service: daily reel/content drafts, claim-checking,
approval queue, Buffer-ready export, metrics ingest, weekly experiment
proposals, fundraising lead CRM (research/score/draft only).

**Honest "always running":** Vercel functions are serverless — nothing runs
between requests. Vercel Cron wakes `/api/cron/daily` (09:00 IST) and
`/api/cron/weekly` (Mon 09:00 IST); each run is idempotent and state lives in
Upstash Redis. That feels always-on for a daily content loop without a server.
Hobby cron is limited (daily); commercial use needs Vercel Pro or another host.

**Human gates:** this service never posts, sends email/DMs, or pays.
Approve = export-ready for Buffer; a human schedules/sends. AI-generated
voice/visuals must be labelled on publish.

## Deploy (user steps)

1. Import this repo in Vercel, set **Root Directory** to `growth-service`.
2. Add Upstash Redis (Vercel Marketplace) — sets `UPSTASH_REDIS_REST_URL/TOKEN`
   (or `KV_REST_API_URL/TOKEN`). Without it, state is in-memory and lost.
3. Env vars: `GROWTH_ADMIN_TOKEN` (long random), `CRON_SECRET` (long random),
   optional free LLM keys `OPENROUTER_API_KEY` / `GROQ_API_KEY` / `GEMINI_API_KEY`
   (template drafts are used when no key is set). Never commit keys.
4. Deploy, open `/` for the approval page, `/api/export?health=1` to verify.
5. In SanRemes Company Overview → Growth panel, paste the service URL + token.

## API

- `GET /api/drafts` · `POST /api/drafts {id, action: approve|reject}` (admin)
- `GET/POST /api/metrics` (POST admin) · `GET/POST /api/leads` (POST admin)
- `GET /api/export` (admin, Buffer-ready JSON) · `GET /api/export?health=1`
- `GET /api/cron/daily|weekly` (CRON_SECRET bearer; Vercel sends it)

Tests: `npm test` (idempotency, approval gate, claim checker, lead scoring).
Reel rendering stays local: see `reel/` (Kokoro + FFmpeg/Remotion pipeline).

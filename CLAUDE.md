# Misheard — CLAUDE.md

## What we're building
**"How badly does AI mishear you?"** is a one-page voice web app built on Speko, a voice-AI router that benchmarks speech-to-text (STT), LLM and text-to-speech (TTS) providers per language and routes each call to the best one.

1. The user **types** a short phrase: their name, college or hometown, and one local word. Example: "Brijesh from IIT Jodhpur, chai near Sardarpura". Or they tap a preset tongue-twister. Max 70 chars.
2. They pick an accent chip: english (my accent) → en-IN, hinglish → hi-IN, hindi → hi-IN, tamil → ta-IN, telugu → te-IN, marathi → mr-IN, kannada → kn-IN. There's also an optional "your state" dropdown, which only groups the leaderboard's state strip and never changes the tag.
3. They hold the mic and say it once (≤ 6 s).
4. The same clip goes **in parallel** to 4 pinned models from 4 different vendors (picked by `scripts/sync-lanes.ts` from Speko's own benchmark board for the tag, always including deepgram nova-3), plus **one Speko auto-routed call**. Each lane shows its Speko benchmark rank badge.
5. A live race shows each provider's transcript as it arrives. Misheard words get a red strike-through and correct ones turn green. Each lane shows its accuracy % and ms.
6. **Speko's pick** is shown as a badge on whichever provider the auto-routed call chose, and its result is shown as is. If Speko's pick wasn't the best lane on this clip, show that too. Never rig or exaggerate a result.
7. The verdict screen shows the funniest mishearing in huge text ("IIT Jodhpur" → "eye it Georgia"), the best and worst lane, and Speko's pick.
8. The share card is the funniest mishearing plus a mini lane chart, with Post to X / Post to LinkedIn / Copy link buttons.
9. The leaderboard shows only aggregates: average accuracy per accent and per provider ("which Indian accent breaks AI the most?").

There's **no TTS and no login**. The only LLM use is one cheap judge call per run.

## Non-negotiables
1. **Never guess Speko API shapes.** Use the `speko-docs` MCP for every base URL, endpoint, header, body, response, language code and audio format. If something isn't documented, stop and ask me.
2. Keep the Speko key on the server only. All Speko calls go through Next.js route handlers.
3. **Honest results only.** Never hardcode, rig or embellish scores or Speko's pick. Show `—` for any field Speko doesn't return.
4. **Privacy:** never store user audio. Typed phrases and transcripts live only in the user's own result record (`/r/[id]`). The public leaderboard and ticker show aggregates only, never names or phrases. Put a one-line notice under the mic: "audio isn't stored. your text is only visible if you share it."
5. Commit after each milestone. Keep things deployable on Vercel.

## Speko facts (verified in M0 on 2026-11-26; details in `docs/speko-notes.md`)
- **Base URL: `https://router.speko.dev`** (the Router) for all STT and LLM calls. `https://api.speko.dev` is only used for `GET /v1/usage` (the `balanceUsd` field) and the public `POST /v1/benchmarks`. `api.speko.ai/v1` does not exist. One `sk_live_` key works on both hosts.
- Auth: `Authorization: Bearer <key>`. **`Idempotency-Key` (≤ 256 bytes, a UUID) is required on every Router POST.**
- **STT:** `POST /v1/stt/transcriptions` is multipart with exactly two parts, in order:
  1. `request`: JSON, `{routing, language}`.
  2. `audio`: WAV, PCM s16le.
  - The response is JSON: `{text, segments?, route:{provider, model, region, attempt_id}, usage:{duration_ms}}`.
  - Headers `Speko-Provider` and `Speko-Model` repeat the route.
  - There is **no** `/v1/transcribe` SSE on the Router and **no** `/v1/audio/transcriptions` anywhere. The `X-Speko-Objective/Language/Allow/Deny/Max-Price` headers don't exist.
- **Pinning works:** `routing: {"mode":"explicit","provider":"deepgram","model":"nova-3"}`. It never substitutes and never fails over.
- **Auto routing:** `routing: {"mode":"auto","objective":"quality"}`. `route` names the pick, so "SPEKO PICK" is knowable. Failover is not reported (one `attempt_id`, no count).
- **Audio:** WAV/PCM s16le only. WebM, MP4 and MP3 return `415`. **OpenAI STT accepts only 24 kHz mono**, so the browser encodes **24 kHz mono 16-bit WAV** and the server never converts.
- **Catalogs:**
  - `GET /v1/models?kind=stt&path=batch` lists routable models with `audio_formats`, but not per language.
  - `POST api.speko.dev/v1/benchmarks {language, modalities:["stt"], path:"batch", objective:"quality"}` gives per-language ranks. `-IN` tags fall back to the base-language boards.
  - `openai:gpt-4o-transcribe` is **not routable**.
- **Supported tags (verified):** en-IN, hi-IN, ta-IN, te-IN, mr-IN, kn-IN.
- **Judge LLM:** `POST /v1/llm/responses` with:
  - `routing {"mode":"auto","objective":"cost"}`
  - `"reasoning_effort":"none"` (**required**: without it, this returns 503)
  - `response_format {"type":"json_schema","name","schema","strict":true}`
  - `max_output_tokens: 250`

  The result is in `output[]` as an item `{type:"structured_json", json}`.
- **Limits:** no published request rate. Expect `429 concurrency_exhausted`/`rate_limited` and `402 insufficient_credit`. STT is billed per second of audio, rounded up.

## Stack
Next.js (App Router, TypeScript), Tailwind, Framer Motion, Web Audio API with MediaRecorder, Upstash Redis (`@upstash/redis`, `@upstash/ratelimit`), `next/og`, Vercel.

## Env vars (`.env.local` and `.env.example`)
```
SPEKO_API_KEY=
SPEKO_BASE_URL=https://router.speko.dev
UPSTASH_REDIS_REST_URL=
UPSTASH_REDIS_REST_TOKEN=
NEXT_PUBLIC_SITE_URL=
MAX_RUNS_PER_DAY=400
RUNS_PER_IP_PER_DAY=4
DEMO_MODE=live          # live | replay (kill switch)
ADMIN_TOKEN=
LOW_CREDIT_USD=2        # flip to replay when Speko balanceUsd (GET api.speko.dev/v1/usage) drops below this
```
In production the app stays in replay mode until Upstash Redis is configured, because the caps need a shared store.

## Folder structure
```
app/
  page.tsx                 # type → pick accent → speak → race → verdict
  r/[id]/page.tsx          # shared result; generateMetadata → og + twitter tags
  leaderboard/page.tsx
  stats/page.tsx           # admin funnel (?token=ADMIN_TOKEN)
  api/run/route.ts         # POST audio + reference → SSE lane events
  api/og/[id]/route.tsx
  api/status/route.ts
  api/event/route.ts
lib/
  speko.ts  race.ts  score.ts  judge.ts  guard.ts  presets.ts  accents.ts  funnel.ts
components/
  PhraseInput.tsx  AccentPicker.tsx  HoldButton.tsx  Waveform.tsx  Lane.tsx  Verdict.tsx  ShareCard.tsx  PresetClips.tsx
public/presets/            # pre-recorded clips + cached results (zero-credit demo)
docs/speko-notes.md
scripts/run-cli.ts         # full run on a local audio file + reference text
```

## Scoring (`lib/score.ts` + `lib/judge.ts`)
1. **Deterministic first pass:** normalize both strings (lowercase, strip punctuation, collapse spaces, simple digits→words), then do a word-level Levenshtein alignment to get per-word correct/substituted/missing flags and a raw accuracy figure.
2. **One LLM judge call per run** (Router `/v1/llm/responses`, objective `cost`, `reasoning_effort: "none"`, strict `json_schema`, `max_output_tokens` 250). Input: the reference text plus all lane transcripts. Output, strict JSON:
   `{lanes:[{provider, accuracy:0-100, wrongWords:[...]}], funniest:{provider, said, heard}}`
   The judge prompt says to treat transliteration (Devanagari vs Roman), number formats and spelling variants of names as **correct**, and to judge only whether each word was heard right.
3. Final per-lane accuracy is the judge's number. If the judge fails or times out (8 s), fall back to the deterministic score and label it "raw".
4. Never let the judge see or produce anything except this JSON. Validate it with zod.

## Pipeline (`/api/run`)
1. Run guards. If blocked, return `{mode:"replay"}`.
2. Accept multipart: audio (≤ 6 s, ≤ 500 KB), `reference` (≤ 70 chars, trimmed), `accent`.
3. Moderate the reference text with a small blocklist (slurs/sexual). If it matches, reject with a friendly message.
4. Fire STT calls in parallel: up to 4 pinned providers plus 1 auto-routed call. Put a 10 s timeout on each.
5. Stream an SSE event as each lane finishes: `{provider, model, ms, transcript, rawAccuracy, alignment, failover?}`. For the auto call, send `{type:"speko_pick", provider, model, ms}`.
6. After all lanes finish, run the judge, then emit `{type:"judged", lanes, funniest}`.
7. Store `run:{nanoid(8)}` in Redis (30-day TTL). Update leaderboard aggregates (sum/count per accent × provider, plus Speko-pick win rate). Emit `{type:"saved", id}`.

## Screens (must read on a phone with sound off)
- Background `#0A0A0B`. Fonts: Space Grotesk for UI, JetBrains Mono for numbers. Each lane gets a neon color, red `#FF3B5C` marks misheard words, green `#00F5A0` marks correct ones.
- **Home:** headline "how badly does AI mishear you?" Below it, the phrase input with placeholder "your name + college/hometown + one local word", the accent chips, a big HOLD TO SAY IT button, and next to it **3 preset clip buttons** (Delhi Hinglish / Chennai Tanglish / Mumbai fast English) that replay cached runs at zero credit cost. That last part matters for LinkedIn/X in-app browsers where the mic fails.
- **Speaking:** the typed phrase in huge text, a live waveform and a 6 s ring.
- **Race:** 4–5 lanes. Transcripts type in, wrong words get a red strike-through, and accuracy counts up. The "SPEKO PICK" badge lands on the routed lane.
- **Verdict:** the funniest mishearing full-width (`"IIT Jodhpur" → "eye it georgia"`), then best 👑 and worst 💀 lanes and Speko's pick with its ms. Below that: "try another" and the share buttons.
- `?record=1` hides chrome and fits a 4:5 crop for screen recording.

## Share loop
- `/r/[id]` shows the static result (only the user's own run, which they chose to share) and a "try yours" CTA. og:image is `/api/og/{id}` (1200×630; funniest mishearing huge, lane bars small) and `twitter:card` is `summary_large_image`.
- X intent text (lowercase): `ai heard "{said}" as "{heard}" 💀 test how badly it mishears you:` followed by the URL with `?ref=x`. The LinkedIn share uses `?ref=linkedin`, and Copy link uses `?ref=copy`.

## Growth instrumentation (part of the deliverable)
- Daily Redis counters: `view → preset_played → mic_granted → run_done → share_clicked → shared_view → shared_run_done`, broken down by `ref`/`utm_source` and by device type (in-app browser vs normal).
- `/stats` shows funnel conversion per step and per source, K-factor (shared_run_done / run_done), runs per accent, Speko calls and estimated credits used, and the Speko-pick win rate per accent.

## Guardrails
- `DEMO_MODE=replay` is a full kill switch: presets only, with a "live arena is cooling down" banner.
- Per IP: `RUNS_PER_IP_PER_DAY`, plus a 15 s cooldown.
- Global daily cap: at 80% of `MAX_RUNS_PER_DAY`, show a banner. At 100%, switch to replay mode automatically. If a credits endpoint exists, also flip at a low-credit threshold.
- Hard caps on audio length/size, reference length, lane count and judge tokens.
- Degrade gracefully. The user never sees an error screen; they always land on presets.

## Edge cases
- Detect in-app browsers (LinkedIn/X/Instagram user agents). Lead with the preset clips and an "open in browser for mic" hint.
- Mic denied or MediaRecorder missing → presets.
- iOS records `audio/mp4` and Chrome records `audio/webm;codecs=opus`. Whatever gets recorded, the browser decodes it with Web Audio and encodes a 24 kHz mono 16-bit WAV before upload. The server never converts.
- Silence or too short → "didn't catch that".
- Every lane under 15% → "did you say the phrase you typed?" instead of a verdict.
- A lane erroring or timing out → `DNF`. Show a failover badge if Speko reports one.

## Milestones (stop and show me after each)
- **M0, docs recon:** write `docs/speko-notes.md` answering (a)–(h) above. Run real curl calls on a sample clip: one pinned-provider transcribe, one auto-routed transcribe, one cheap LLM completion. **State clearly whether pinning works and which providers exist for en-IN and hi-IN.**
- **M1:** `lib/speko.ts`, `lib/score.ts` (with unit tests), `lib/judge.ts`, `/api/run` SSE, `scripts/run-cli.ts`.
- **M2:** the full UI flow, plus the in-app browser fallback.
- **M3:** persistence, `/r/[id]`, OG image, share buttons, leaderboard.
- **M4:** guardrails, preset clips with an admin "save this run as preset" button (`?admin=TOKEN`), funnel + `/stats`.
- **M5:** `?record=1`, mobile pass at 390 px, test inside the LinkedIn and X in-app browsers, deploy, README with a short note on how Speko routing is used.

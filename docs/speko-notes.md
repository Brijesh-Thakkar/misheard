# Speko notes (M0 recon)

Sources: the `speko-docs` MCP (`spekoai://docs/llms-full`, generated from docs.speko.dev) and real HTTP calls made on 2026-11-26.
Anything not stated in those sources is marked **UNDOCUMENTED**.

## TL;DR

- Speko has **two separate HTTP surfaces** that can transcribe:
  1. **Router**, `https://router.speko.dev`: `POST /v1/stt/transcriptions` (multipart, JSON response). Keys look like `sk_speko_…`.
  2. **Platform API**, `https://api.speko.dev`: `POST /v1/transcribe` (binary body, `x-speko-intent` header, SSE response). Its docs show keys as `sk_live_…`.
- `https://api.speko.ai/v1` is **not a Speko API base URL**. It appears nowhere in the docs. (`platform.speko.ai` is the dashboard and `mcp.speko.ai` is the MCP server.)
- **Speko has no `POST /v1/audio/transcriptions` (OpenAI-style) endpoint.** The only mention is OpenAI's own upstream API. The OpenAI-compatible surface Speko does offer is LLM-only (`router.speko.dev/v1/chat/completions`).
- **None of the headers `X-Speko-Objective`, `X-Speko-Language`, `X-Speko-Allow`, `X-Speko-Deny` or `X-Speko-Max-Price` exist in the docs.** The real controls are:
  - Router: a JSON `routing` object.
  - Platform: the `x-speko-intent`, `x-speko-constraints` and `x-speko-stt-options` headers.

## (a) Pinning one STT provider/model per request

**Router** (`/relay/routing`): `routing` is a closed tagged union on `mode`.
```json
{"routing": {"mode": "explicit", "provider": "deepgram", "model": "nova-3"}}
```
- Both `provider` and `model` are required.
- "Speko does not substitute." **Explicit mode never falls back**: if the pinned provider fails, you get the error.
- `objective`, `allow_providers` and `deny_providers` are rejected in explicit mode.

Auto mode looks like this:
```json
{"routing": {"mode": "auto", "objective": "quality"}}
```
- `objective` is one of `balanced | quality | latency | cost`.
- Optional `allow_providers` / `deny_providers`.
- Omitting `routing` is the same as `auto` + `balanced`.
- A partially specified routing object is rejected.

**Platform** (`/concepts/routing`): `x-speko-constraints: {"allowedProviders":{"stt":["deepgram:nova-3"]}}`.
- A `vendor:model` entry means "only Nova-3, no fallback to other Deepgram models".
- With a single entry this is effectively a pin. Speko still runs its ranking, but over a pool of one.
- Valid ids come from `GET /v1/providers/known`.

## (b) Listing STT providers per language

- **`POST https://api.speko.dev/v1/benchmarks`** is public (no key) and ranks the measured models per language.
  - Body: `{"language":"hi-IN","modalities":["stt"],"path":"batch","objective":"quality","limit":50}`.
  - Every entry has a `pin` (`provider:model`), its metrics (`wer`/`cer`, `latency_ms`, `per_min_usd`) and the date it was measured.
  - `languages:[...]` returns one block per language.
- **`GET https://router.speko.dev/v1/models?kind=stt&path=batch`** (needs a key) is the live catalog of STT models that are routable right now in your region, with `batch_audio_limits`.
  - It is gated by canary health, and pinning an unlisted model does not bypass that gate.
  - It is **not** per language. To choose lanes, intersect it with `/v1/benchmarks`.
- **Watch out: ids can differ between the two lists.** For example, the benchmarks list `xai:stt` and `soniox:stt-rt-v5`, while the Router batch table lists `grok-stt` and `stt-rt-v6`. Pin with the id from `/v1/models`. (Confirmed below once a key is available.)

## (c) Where the chosen provider/model and failover are reported

**Router**
- Response body: `route: {provider, model, region, attempt_id}`. `model` is the catalog id you can pin.
- Headers: `Speko-Request-ID`, `Speko-Attempt-ID`, `Speko-Provider`, `Speko-Model`, `Speko-Region`.
- Failover:
  - Auto mode only, and only before the first byte of output.
  - The request ID stays the same and a new attempt ID is minted.
  - **No documented failover count on the batch STT response.** A single response only shows the final attempt.

**Platform `/v1/transcribe`**
- SSE events, in order:
  - `meta`: provider/model.
  - `transcript`: zero or more.
  - `done`: `{text, provider, model, confidence, failoverCount, scoresRunId?, effectiveParams?, warnings?}`.
  - `error`: only after streaming has started.
- Headers: `X-Speko-Provider`, `X-Speko-Model`, `X-Speko-Failover-Count`, `X-Speko-Scores-Run-Id`.
- Failover across runners-up is on by default. Exhaustion returns `500 ALL_PROVIDERS_FAILED` / `TRANSCRIBE_FAILED`.

## (d) Accepted audio formats

**Router `/v1/stt/transcriptions`**
- Only **WAV (PCM s16le)**, or raw PCM s16le described by `request.audio = {encoding:"pcm_s16le", sample_rate_hz, channels}`.
- **MP3, M4A, OGG, FLAC and WebM return `415 unsupported_media`**, as does a rate or channel layout the pinned model doesn't accept.
- Many models are **mono only**. OpenAI wants 24 kHz mono, Gemini 16 kHz mono, and Meta 16 or 24 kHz mono.

**Platform `/v1/transcribe`**
- "WAV, MP3, or raw PCM accepted" (`audio/wav`, `audio/mpeg`, `audio/pcm;rate=16000`).
- An SDK example sends `audio/ogg`, but webm and mp4 are **not documented**.

**Implication for M2:** neither `audio/webm;codecs=opus` (Chrome) nor `audio/mp4` (iOS) is accepted as-is.
- Decode in the browser with `AudioContext.decodeAudioData`, downmix to mono and resample to 16 kHz, then encode a 16-bit PCM WAV.
- 6 s at 16 kHz mono is about 192 KB, which is under our 500 KB cap.
- This needs no server-side ffmpeg on Vercel. The server just validates the WAV header.

## (e) Supported Indian language codes

- Both surfaces take BCP-47 tags (`language` on the Router, `x-speko-intent.language` on the Platform).
- From the `/v1/benchmarks` calls on 2026-11-26 (`path: batch`, `objective: quality`):
  - **No accent-specific measurement exists for any `-IN` tag.** Every block says `measured: false, carried_from: "<base>"`, so the en-IN board is just the generic `en` board.

| Tag | Ranked on | Models (best first) |
|---|---|---|
| en-IN → en | WER | assemblyai:universal-3-5-pro 2.0, elevenlabs:scribe_v3 2.26, azure:MAI-Transcribe-2 2.3, openai:gpt-4o-transcribe 2.3, openai:gpt-transcribe 2.5, openai:gpt-4o-mini-transcribe 2.7, xai:stt 2.8, elevenlabs:scribe_v2 2.9, fishaudio:transcribe-1 3.2, nari:qwen3-asr-fast 3.3, … plus 15 more down to deepgram:nova-3 11.96 and deepgram:nova-2 17.6 (25 total) |
| hi-IN → hi | WER | fonada:kapture-v3 7.7, alibaba:qwen3-asr-flash 9.1, openai:gpt-4o-mini-transcribe 11.7, soniox:stt-rt-v5 12.1, smallest:pulse-pro 12.6, assemblyai:universal-3-5-pro 16.7, deepgram:nova-3 19.2, openai:gpt-4o-transcribe 20.6, deepgram:nova-2 24.0, cartesia:ink-whisper 41.8 |
| ta-IN → ta | CER | fonada:kapture-v3 6.7, openai:gpt-4o-transcribe 9.6, smallest:pulse-pro 10.5, openai:gpt-4o-mini-transcribe 11.6, deepgram:nova-3 13.3, soniox:stt-rt-v5 14.3, cartesia:ink-whisper 31.4 |
| te-IN → te | CER | fonada:kapture-v3 4.0, smallest:pulse-pro 5.2, openai:gpt-4o-transcribe 6.8, openai:gpt-4o-mini-transcribe 7.0, soniox:stt-rt-v5 9.3, deepgram:nova-3 10.4 |
| mr-IN, kn-IN | streaming CER only (no batch numbers) | azure, elevenlabs, soniox, openai, deepgram, assemblyai (served, no batch score) |
| bn-IN, gu-IN, ml-IN | unmeasured (served only) | deepgram:nova-3, elevenlabs:scribe_v2_realtime, openai:*, smallest:pulse, soniox:stt-rt-v5/v6 |

- **Code-switched speech (Hinglish, Tanglish, …):** the docs say mixed-language speech and auto-detect are not measured. A language is ranked on `mter` (mixed-token error rate) only when no single-language number exists.
  - For the "X-English" accent tags we must choose which tag to send: the native-language tag (e.g. `ta-IN`) or `en-IN`. That is a product decision for M1.

## (f) Rate and concurrency limits

- **No fixed numeric request rate is published.** Limits are per organization:
  - `429 concurrency_exhausted`: per-org slots, per-edge stream slots, or batch-audio staging capacity.
  - `429 rate_limited`: request-rate pressure.
  - Both are retryable with backoff. "Contact Speko to raise" the per-org slot count.
- Size caps:
  - JSON body: 1 MiB.
  - STT `request` part: 1 MiB.
  - Body read deadline: 2 minutes.
  - Batch audio: per model (e.g. OpenAI 25 MB, Google `chirp_3` 60 s).
- `Idempotency-Key` (≤ 256 bytes) is **required on every Router POST** except `/v1/chat/completions`. Without it the request is rejected.
- Credit: `402 insufficient_credit` when the projected cost exceeds the remaining credit or the monthly spend limit.

## (g) Credits and usage endpoint

- **Documented through the SDK only, not as a REST path:**
  - `speko.credits.getBalance()` → `{balanceUsd, currency, updatedAt}`.
  - `speko.credits.getLedger()`.
- **`GET /v1/usage`** (Platform) → `{totalSessions, totalMinutes, totalCost, …, balanceUsd, currency}`. This is the documented HTTP route that includes the balance.
- The REST path behind `credits.getBalance()` is **UNDOCUMENTED**. Use `GET /v1/usage` → `balanceUsd` for the low-credit kill switch, or the SDK.
- Billing is post-paid with a credit limit:
  - STT is metered by audio duration, rounded **up** to whole seconds, from the parsed audio.
  - Each 6 s lane is billed as 6 s.

## (h) Cheapest LLM route for the judge call

**Router**
- `POST /v1/llm/responses` with `"routing":{"mode":"auto","objective":"cost"}`.
  - "cost favors the cheapest capable entries".
  - `max_output_tokens` is **required**.
  - For JSON, use `response_format: {"type":"json_schema","name":…,"schema":…,"strict":true}`. Auto mode only routes to models that support structured output.
- `/v1/chat/completions` accepts only `response_format: {"type":"text"}`. JSON output must go through `/v1/llm/responses`.
- `model: "auto:cost"` also works on `/v1/chat/completions`.

**Platform**
- `POST /v1/complete` with `intent.optimizeFor: "cost"` and `maxTokens`.
- No JSON mode is documented, so zod validation would be the only guard.

**Recommendation:** Router `/v1/llm/responses`, objective `cost`, strict `json_schema`, `max_output_tokens: 250`.

## Real calls (2026-11-26, served from `ap-southeast-1`)

The clip was `sample.wav` (4 s, 44.1 kHz stereo, "hello how are you I'm fine"), converted with ffmpeg to mono s16le WAV at 16 kHz and at 24 kHz.

### Keys and hosts
- **One `sk_live_…` key works on both hosts.** `GET router.speko.dev/v1/models` → 200 and `GET api.speko.dev/v1/usage` → 200.
- **`GET https://api.speko.dev/v1/usage` returns `balanceUsd`:**
  `{"totalSessions":0,"totalMinutes":0,"totalCost":0,…,"balanceUsd":55,"currency":"USD"}`.
- **Correct base URL for STT and LLM: `https://router.speko.dev`.** `api.speko.dev` is used only for `/v1/usage` (balance) and `/v1/benchmarks` (public ranks).

### Router STT batch catalog (`GET /v1/models?kind=stt&path=batch`)
- 28 models.
- Each entry has `audio_formats` (encoding, allowed rates, channels), `batch_audio_limits`, and a `benchmark` object (`rank`, `quality`, `quality_axis`, `language_code`) for the **default language (en)**.
- It is **not filtered by language.**
- Ids that differ from `/v1/benchmarks`:
  - `xai:grok-stt` (bench `xai:stt`)
  - `fish:*` (bench `fishaudio:*`)
  - `elevenlabs:scribe_v2_realtime` / `scribe_v3_live` (bench `scribe_v3` is not in the batch catalog)
  - `smallest:pulse` only (bench `pulse-pro` is not routable)
  - `alibaba:qwen3-asr-flash-realtime` (jobs only)
- **`openai:gpt-4o-transcribe` is NOT routable on the Router.** Pinning it → `400 capability_unsupported "the requested provider and model are not offered by the relay"`. Routable OpenAI STT: `gpt-transcribe`, `gpt-4o-mini-transcribe`, `gpt-realtime-whisper`.

### 1. Pinned transcribe: **pinning works**
```
POST /v1/stt/transcriptions  request={"routing":{"mode":"explicit","provider":"deepgram","model":"nova-3"},"language":"en-IN"}
→ 200 in 2.7 s, headers speko-provider: deepgram, speko-model: nova-3
{"text":"Hello. How are you? I'm fine.","segments":[…],"route":{"provider":"deepgram","model":"nova-3","region":"ap-southeast-1","attempt_id":"ratt_…"},"usage":{"duration_ms":4000}}
```
Eight different pins fired **in parallel**, all at 24 kHz mono, and every one was served by exactly the pinned model:
- assemblyai/universal-3-5-pro: 8.1 s
- azure/MAI-Transcribe-2: 1.9 s
- fonada/kapture-v3: 1.1 s
- soniox/stt-rt-v5: 4.8 s
- deepgram/nova-3: 3.2 s
- openai/gpt-4o-mini-transcribe: 2.6 s
- elevenlabs/scribe_v2_realtime: 2.4 s
- xai/grok-stt: 3.3 s

### 2. Auto-routed transcribe: **the response names its pick**
```
request={"routing":{"mode":"auto","objective":"quality"},"language":"en-IN"}
→ 200 in 3.8 s, headers speko-provider: azure, speko-model: MAI-Transcribe-2
{"text":"Hello, how are you? I'm fine.","route":{"provider":"azure","model":"MAI-Transcribe-2",…}}
```
- So "SPEKO PICK" is knowable from `route.provider` + `route.model`.
- **Failover is not directly reported.** There is only one `attempt_id`, and no count. We show a failover badge only if a future response exposes it.
- Auto picks per tag on this clip:

| Tag | Auto pick | Transcript |
|---|---|---|
| hi-IN | fonada/kapture-v3 | Devanagari: "हेलो हाउ आर यू आई एम फाइन" |
| ta-IN | fonada/kapture-v3 | Roman |
| te-IN | fonada/kapture-v3 | Telugu script |
| mr-IN | azure/MAI-Transcribe-2-Streaming | |
| kn-IN | azure/MAI-Transcribe-2-Streaming | |

All of en-IN, hi-IN, ta-IN, te-IN, mr-IN and kn-IN are accepted by the Router.

### Audio format reality
- **OpenAI models accept only 24000 Hz mono:**
  `415 unsupported_media … "openai/gpt-transcribe accepts mono pcm_s16le at 24000 Hz; received pcm_s16le at 16000 Hz"`.
  The same request at 24 kHz → 200.
- Every lane candidate we tested accepts 24 kHz mono.
- **So the browser encodes 24 kHz mono 16-bit WAV, not 16 kHz.**
  - 6 s ≈ 288 KB, which is under the 500 KB cap.
  - The server still never converts.
  - The lane picker only uses models whose `audio_formats` accept 24 kHz mono.
  - Gemini (16 kHz only) is excluded.

### 3. Cheap LLM judge
```
POST /v1/llm/responses
{"routing":{"mode":"auto","objective":"cost"},"reasoning_effort":"none",
 "response_format":{"type":"json_schema","name":"judge","strict":true,"schema":{…}},
 "max_output_tokens":250, "input":[system, user]}
→ 200 in 3.1 s, route baseten/deepseek-ai/DeepSeek-V4.1-Flash, usage {"input_tokens":333,"output_tokens":185}
output: [{"type":"structured_json","json":{"lanes":[…],"funniest":{…}}}]
```
- **Gotcha 1:** the same request **without `reasoning_effort`** → `503 provider_unavailable` (retryable:false) twice. Always send `"reasoning_effort":"none"`.
- **Gotcha 2:** the parsed JSON comes back as an `output` item with `type: "structured_json"` and a `json` field, not as text.
- **Gotcha 3:** the model returned `accuracy: 1.0` when we meant 0–100. The prompt must say "integer 0–100", and zod must enforce it.
- With `objective:"balanced"` it routed to claude-sonnet-5 and hit `max_output_tokens` with empty output. Don't use it.

## Decisions for M1 (locked by owner)

1. **STT goes through the Router** (`SPEKO_BASE_URL=https://router.speko.dev`): 4 pinned lanes using `mode: explicit`, plus 1 `mode: auto, objective: quality` lane.
   - The browser encodes **24 kHz** mono s16le WAV (changed from 16 kHz, see above).
   - The server never converts.
2. **Accent → language tag:**

   | Chip | Tag |
   |---|---|
   | english (my accent) | `en-IN` |
   | hinglish | `hi-IN` |
   | hindi | `hi-IN` |
   | tamil | `ta-IN` |
   | telugu | `te-IN` |
   | marathi | `mr-IN` |
   | kannada | `kn-IN` |

   - Bengali, Gujarati and Malayalam are dropped.
   - The optional "your state" dropdown only groups the leaderboard strip. It never changes the tag.
3. **Lanes:** 4 pinned models from 4 different vendors per tag. They are chosen by `scripts/sync-lanes.ts`:
   - Always include `deepgram:nova-3` (a popular default; `gpt-4o-transcribe` is not routable).
   - Fill the remaining slots with the best-ranked models on Speko's `/v1/benchmarks` board for that tag, one per vendor.
   - Only models that are routable on the Router batch catalog and accept 24 kHz mono qualify.
   - Each lane shows its Speko benchmark rank as a badge.
4. **Auto lane:** the badge is "SPEKO PICK" because `route` names the model. If `route` is ever missing, the badge becomes "speko auto". Never guess.
5. Balance for the low-credit kill switch comes from `GET https://api.speko.dev/v1/usage` → `balanceUsd`.

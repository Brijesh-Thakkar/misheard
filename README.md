# misheard: how badly does AI mishear you?

**Live: https://misheard-mu.vercel.app**

Type your name, your college or hometown, and one local word. Pick your accent, hold the button and say it. The same clip goes to **five speech-to-text AIs at once**. Four are popular models from four different vendors. The fifth is whatever [Speko](https://speko.dev)'s router picks for your language.

You watch them race. Misheard words get struck out in red. Then you get a verdict: the funniest mishearing in huge type ("IIT Jodhpur" → "eye it Georgia"), the best lane 👑, the worst lane 💀, and how Speko's pick did. You can share it as a card on X or LinkedIn, and the [leaderboard](https://misheard-mu.vercel.app/leaderboard) asks which Indian accent breaks AI the most.

There's no login and no TTS, and your audio is never stored.

## How Speko routing is used

Everything goes through the Speko Router (`https://router.speko.dev`), server-side only:

| What | Speko call |
|---|---|
| 4 pinned lanes | `POST /v1/stt/transcriptions` with `routing: {"mode":"explicit","provider":…,"model":…}`. Explicit mode never substitutes and never fails over, so each lane really is that model. |
| Speko's pick | The same endpoint with `routing: {"mode":"auto","objective":"quality"}`. The response's `route` names the provider and model Speko chose, and that's what the **SPEKO PICK** badge shows. |
| Judge | One `POST /v1/llm/responses` per run with `objective: "cost"`, `reasoning_effort: "none"`, a strict `json_schema` response and `max_output_tokens: 250`. |
| Lane selection | Public `POST api.speko.dev/v1/benchmarks` plus `GET /v1/models?kind=stt`. |
| Low-credit kill switch | `GET api.speko.dev/v1/usage` → `balanceUsd`. |

The browser converts the recording to **24 kHz mono 16-bit WAV**, because the Router accepts only PCM WAV and OpenAI models accept only 24 kHz. The server validates the WAV and never converts it. Full API notes, including the verified request and response shapes, are in [`docs/speko-notes.md`](docs/speko-notes.md).

## How the lanes are picked (fair, not cherry-picked)

`scripts/sync-lanes.ts` picks the four pinned lanes for each language tag using **only Speko's own data**:

1. Fetch Speko's benchmark ranking for the tag (`/v1/benchmarks`, batch path, objective quality).
2. Keep only models that are routable on the Router right now and that accept 24 kHz mono audio.
3. Always include **deepgram nova-3**, the default many developers actually ship.
4. Fill the remaining slots with the **best-ranked model from each other vendor**, one model per vendor.

Every lane shows its **Speko benchmark rank** as a badge (for example `#23 speko en board`), so you can see where each model stands. Speko has no accent-specific data yet for `en-IN`, `hi-IN` and the other `-IN` tags, so it falls back to the base-language board, and the page says so. Re-run `npm run sync-lanes` to refresh the lanes.

| Accent chip | Tag | Lanes today (Speko rank) |
|---|---|---|
| english (my accent) | en-IN | assemblyai universal-3-5-pro #1, azure MAI-Transcribe-2 #3, openai gpt-transcribe #5, deepgram nova-3 #23 |
| hinglish / hindi | hi-IN | fonada kapture-v3 #1, openai gpt-4o-mini-transcribe #3, soniox stt-rt-v5 #4, deepgram nova-3 #7 |
| tamil · telugu · marathi · kannada | ta/te/mr/kn-IN | see `lib/lanes.generated.json` |

## Honest scoring

- **Deterministic first pass.** Both texts are normalized: lowercase, punctuation stripped, contractions expanded, digits turned into words. Then a word-level Levenshtein alignment gives a raw accuracy score (`max(0, 1 − WER)`) and per-word right/wrong flags.
- **One LLM judge per run.** It sees only the reference phrase and the transcripts, and it can only return JSON that zod validates. It counts transliteration (Devanagari vs Roman), number formats and spelling variants of names as **correct**, which is why a lane that writes "हेलो हाउ आर यू" for "hello how are you" scores 100% instead of the 0% a naive diff would give.
- **Guards on the judge.** A judge's "funniest mishearing" is only used if those words actually appear in that lane's transcript. An empty transcript always scores 0. If the judge fails or takes longer than 8 s, every lane falls back to the raw score, labelled **raw**.
- **No rigging.** Nothing is hardcoded, reordered or retouched. If Speko's pick isn't the best lane on your clip, the verdict says so ("speko's pick scored 86% — the best lane on this clip got 100%"). Any field Speko doesn't return shows `—`. Lanes that error or time out (10 s) show **DNF**.
- **Sanity checks.** If every lane scores under 15%, the result is "did you say the phrase you typed?", and it's kept out of the leaderboard.

## Privacy

- Audio is never stored. It's sent to Speko for transcription and then discarded.
- Your typed phrase and transcripts live only in your own result record (`/r/{id}`, 30-day TTL), which you choose whether to share.
- The leaderboard shows only aggregates: averages per accent, state, model, and Speko's win rate. It never shows names or phrases.
- IPs are rate-limited using a daily-salted hash; raw IPs are never stored.

## Guardrails and cost

- **Measured cost:** about $0.0012 per run for a 4 s clip (balance change over 2 real runs). The worst case is about $0.0037 per run (6 s clip, the most expensive lanes and auto pick, plus the judge).
- `MAX_RUNS_PER_DAY=4000` keeps worst-case spend at **$15/day or less**. At 80% of the cap a banner shows; at 100% the app switches to presets only.
- `LOW_CREDIT_USD=10`: when Speko's `balanceUsd` drops below $10, the app switches to presets only.
- Per IP: `RUNS_PER_IP_PER_DAY=4` plus a 15 s cooldown. Caps also apply to audio (6 s, 500 KB), phrase length (60 chars), lane count and judge tokens.
- `DEMO_MODE=replay` is the kill switch.
- In production the app stays in replay mode until Upstash Redis is configured, because the caps need a shared store.
- Users never see an error screen. Every failure path lands on the preset runs.

## Modes and admin

- `?record=1` hides all chrome, fits the app into a 4:5 frame and enlarges the type, for screen recording. Add `&preset=<slot>` to auto-play a saved run.
- `?admin=<ADMIN_TOKEN>` adds a **"save this run as preset"** button under your own result, with three slots: Delhi Hinglish, Chennai Tanglish and Mumbai fast English. Presets replay real saved results at zero credit cost, which matters in LinkedIn and X in-app browsers where the mic is blocked.
- `/stats?token=<ADMIN_TOKEN>` shows:
  - the funnel (`view → preset_played → mic_granted → run_done → share_clicked → shared_view → shared_run_done`) by source and device
  - the K-factor
  - Speko call counts and the live balance
  - Speko's pick win rate per accent

## Run it

```bash
cp .env.example .env.local      # SPEKO_API_KEY, UPSTASH_*, ADMIN_TOKEN, …
npm install
npm run dev                     # http://localhost:3000
npm test                        # scoring + WAV/validation unit tests
npm run run-cli -- clip.m4a "Brijesh from IIT Jodhpur" english   # full race on a local file
npm run sync-lanes              # refresh lanes from Speko's benchmark board
```

Stack: Next.js 15 (App Router), Tailwind 4, Framer Motion, Web Audio + MediaRecorder, Upstash Redis, `next/og`, Vercel.

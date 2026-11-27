/**
 * Full run on a local audio file + reference text, exactly like /api/run.
 *   npm run run-cli -- sample.wav "hello how are you I'm fine" english
 * Any input format works here: ffmpeg (local tool only) converts to the same
 * 24 kHz mono 16-bit WAV the browser produces. The server never converts.
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { ACCENTS } from "../lib/accents";
import { runRace } from "../lib/race";
import type { RunEvent } from "../lib/types";
import { validateRunInput } from "../lib/validate";
import { wavFromPcm16 } from "../lib/wav";

for (const line of readFileSync(".env.local", "utf8").split("\n")) {
  const m = line.match(/^([A-Z_]+)=(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/\s+#.*$/, "").trim().replace(/^(["'])(.*)\1$/, "$2");
}

const [file, reference, accent = "english", state] = process.argv.slice(2);
if (!file || !reference) {
  console.error(`usage: run-cli <audio> "<reference>" [${ACCENTS.map((a) => a.id).join("|")}] [state]`);
  process.exit(1);
}

// Raw PCM out of ffmpeg, then our own canonical header (a piped ffmpeg WAV has
// placeholder sizes, which the Router rejects as unsupported_media).
const pcm = new Uint8Array(
  execFileSync("ffmpeg", ["-loglevel", "error", "-i", file, "-t", "6", "-ac", "1", "-ar", "24000", "-f", "s16le", "pipe:1"], {
    maxBuffer: 10 * 1024 * 1024,
  }),
);
const wav = wavFromPcm16(pcm, 24000);

const v = validateRunInput({ audio: wav, reference, accent, state });
if (!v.ok) {
  console.error("rejected:", v.rej);
  process.exit(2);
}

const t0 = Date.now();
const emit = (e: RunEvent) => {
  const t = `+${((Date.now() - t0) / 1000).toFixed(1)}s`;
  switch (e.type) {
    case "start":
      console.log(`${t} start ${e.tag} — board ${e.board.rankedBy} (${e.board.path}${e.board.carriedFrom ? `, from ${e.board.carriedFrom}` : ""})`);
      for (const l of e.lanes) console.log(`        ${l.id.padEnd(4)} ${l.kind === "auto" ? "speko auto" : `${l.provider}/${l.model}  #${l.benchRank}`}`);
      break;
    case "lane":
      console.log(`${t} ${e.id.padEnd(4)} ${e.status === "ok" ? `${e.provider}/${e.model} ${e.ms}ms raw ${e.rawAccuracy}%  "${e.transcript}"` : `DNF (${e.error}) ${e.ms}ms`}`);
      break;
    case "speko_pick":
      console.log(`${t} SPEKO PICK → ${e.provider}/${e.model}${e.matchesLane ? ` (same as ${e.matchesLane})` : ""}`);
      break;
    case "judged":
      console.log(`${t} judged by ${e.judgedBy ?? "— (raw fallback)"}: ` + e.lanes.map((l) => `${l.id}=${l.accuracy}${l.source === "raw" ? "(raw)" : ""}`).join(" "));
      console.log(`        funniest: ${e.funniest ? `"${e.funniest.said}" → "${e.funniest.heard}" [${e.funniest.id}, ${e.funniest.source}]` : "—"}`);
      break;
    case "result":
      console.log(`${t} verdict=${e.record.verdict} best=${e.record.bestId} worst=${e.record.worstId}`);
      break;
    default:
      console.log(t, JSON.stringify(e));
  }
};

runRace({ ...v.input, emit })
  .then((r) => {
    if (process.argv.includes("--json")) console.log(JSON.stringify(r, null, 2));
  })
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });

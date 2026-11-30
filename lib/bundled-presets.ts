// Presets shipped with the code (static imports, so they're inside the serverless bundle).
// Add a file to public/presets/ and list it here. Admin-recorded presets live in KV instead.
// (The temporary "hello how are you" demo was removed once real runs were saved as presets.)
import type { RunRecord } from "./types";

export const BUNDLED_PRESETS: { slot: string; label: string; record: RunRecord }[] = [];

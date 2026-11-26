// Presets shipped with the code (static imports, so they're inside the serverless bundle).
// Add a file to public/presets/ and list it here. Admin-recorded presets live in KV instead.
import demoHelloTamil from "../public/presets/demo-hello-tamil.json";
import type { RunRecord } from "./types";

export const BUNDLED_PRESETS = [demoHelloTamil] as unknown as { slot: string; label: string; record: RunRecord }[];

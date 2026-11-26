// Accent chips → Speko language tag (decided in M0; verified routable on the Router).
export type Accent = { id: string; label: string; tag: string; hint: string };

export const ACCENTS: Accent[] = [
  { id: "english", label: "english (my accent)", tag: "en-IN", hint: "Indian English" },
  { id: "hinglish", label: "hinglish", tag: "hi-IN", hint: "Hindi + English mix" },
  { id: "hindi", label: "hindi", tag: "hi-IN", hint: "Hindi" },
  { id: "tamil", label: "tamil", tag: "ta-IN", hint: "Tamil / Tanglish" },
  { id: "telugu", label: "telugu", tag: "te-IN", hint: "Telugu" },
  { id: "marathi", label: "marathi", tag: "mr-IN", hint: "Marathi" },
  { id: "kannada", label: "kannada", tag: "kn-IN", hint: "Kannada" },
];

export function accentById(id: string): Accent | undefined {
  return ACCENTS.find((a) => a.id === id);
}

// Optional "your state" dropdown: only groups the leaderboard strip, never changes the tag.
export const STATES = [
  "Andhra Pradesh", "Assam", "Bihar", "Chhattisgarh", "Delhi", "Goa", "Gujarat", "Haryana",
  "Himachal Pradesh", "Jharkhand", "Karnataka", "Kerala", "Madhya Pradesh", "Maharashtra",
  "Odisha", "Punjab", "Rajasthan", "Tamil Nadu", "Telangana", "Uttar Pradesh", "Uttarakhand",
  "West Bengal", "J&K / Ladakh", "North-East", "Other / abroad",
] as const;

export function isState(s: string | null | undefined): s is (typeof STATES)[number] {
  return !!s && (STATES as readonly string[]).includes(s);
}

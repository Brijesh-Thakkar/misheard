// Deterministic first pass: normalize → word-level Levenshtein alignment → raw accuracy.
// Isomorphic (used by the server and by the race UI).

const ONES = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];

export function numberToWords(n: number): string {
  if (n < 20) return ONES[n];
  if (n < 100) return TENS[Math.floor(n / 10)] + (n % 10 ? " " + ONES[n % 10] : "");
  if (n < 1000) return ONES[Math.floor(n / 100)] + " hundred" + (n % 100 ? " " + numberToWords(n % 100) : "");
  if (n < 10000 && n % 1000 === 0) return ONES[n / 1000] + " thousand";
  return "";
}

function digitsToWords(token: string): string {
  const n = Number(token);
  const w = token.length <= 4 && !token.startsWith("0") ? numberToWords(n) : "";
  return w || token.split("").map((d) => ONES[Number(d)]).join(" ");
}

const CONTRACTIONS: Record<string, string> = {
  "i'm": "i am", "you're": "you are", "we're": "we are", "they're": "they are", "it's": "it is",
  "that's": "that is", "what's": "what is", "can't": "cannot", "won't": "will not", "don't": "do not",
  "doesn't": "does not", "didn't": "did not", "isn't": "is not", "aren't": "are not", "i'll": "i will",
  "i've": "i have", "i'd": "i would", "let's": "let us",
};

export function normalize(text: string): string[] {
  let s = text.normalize("NFKC").toLowerCase().replace(/[’‘`]/g, "'");
  s = s.replace(/[a-z]+'[a-z]+/g, (w) => CONTRACTIONS[w] ?? w.replace(/'/g, ""));
  s = s.replace(/\d+/g, (d) => ` ${digitsToWords(d)} `);
  // Keep letters, combining marks (Indic vowel signs) and numbers from any script.
  s = s.replace(/[^\p{L}\p{M}\p{N}]+/gu, " ");
  return s.split(" ").filter(Boolean);
}

export type Op = "ok" | "sub" | "del" | "ins";
export type AlignItem = { op: Op; ref?: string; hyp?: string };

/** Word-level Levenshtein alignment of hypothesis against reference. */
export function align(ref: string[], hyp: string[]): AlignItem[] {
  const n = ref.length;
  const m = hyp.length;
  const d: number[][] = Array.from({ length: n + 1 }, (_, i) => Array.from({ length: m + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)));
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      const c = ref[i - 1] === hyp[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j - 1] + c, d[i - 1][j] + 1, d[i][j - 1] + 1);
    }
  }
  const out: AlignItem[] = [];
  let i = n;
  let j = m;
  while (i > 0 || j > 0) {
    // Tie-break: exact match > deletion/insertion > substitution, so that a
    // correctly heard word stays green even when an equal-cost path would swap it.
    if (i > 0 && j > 0 && ref[i - 1] === hyp[j - 1] && d[i][j] === d[i - 1][j - 1]) {
      out.push({ op: "ok", ref: ref[i - 1], hyp: hyp[j - 1] });
      i--;
      j--;
    } else if (i > 0 && d[i][j] === d[i - 1][j] + 1) {
      out.push({ op: "del", ref: ref[i - 1] });
      i--;
    } else if (j > 0 && d[i][j] === d[i][j - 1] + 1) {
      out.push({ op: "ins", hyp: hyp[j - 1] });
      j--;
    } else {
      out.push({ op: "sub", ref: ref[i - 1], hyp: hyp[j - 1] });
      i--;
      j--;
    }
  }
  return out.reverse();
}

export type RawScore = { accuracy: number; alignment: AlignItem[]; refWords: number; errors: number };

/** accuracy = max(0, 1 - WER) × 100, rounded. Empty hypothesis → 0. */
export function scoreTranscript(reference: string, transcript: string): RawScore {
  const ref = normalize(reference);
  const hyp = normalize(transcript);
  const alignment = align(ref, hyp);
  const errors = alignment.filter((a) => a.op !== "ok").length;
  const accuracy = ref.length === 0 ? 0 : Math.max(0, Math.round((1 - errors / ref.length) * 100));
  return { accuracy, alignment, refWords: ref.length, errors };
}

/** Longest contiguous misheard span (must contain a substitution) — used when the judge is unavailable. */
export function worstSpan(alignment: AlignItem[]): { said: string; heard: string; size: number } | null {
  let best: { said: string; heard: string; size: number } | null = null;
  let i = 0;
  while (i < alignment.length) {
    if (alignment[i].op === "ok") {
      i++;
      continue;
    }
    let j = i;
    while (j < alignment.length && alignment[j].op !== "ok") j++;
    const span = alignment.slice(i, j);
    if (span.some((a) => a.op === "sub")) {
      const said = span.flatMap((a) => (a.ref ? [a.ref] : [])).join(" ");
      const heard = span.flatMap((a) => (a.hyp ? [a.hyp] : [])).join(" ");
      const size = span.length;
      if (said && heard && (!best || size > best.size)) best = { said, heard, size };
    }
    i = j;
  }
  return best;
}

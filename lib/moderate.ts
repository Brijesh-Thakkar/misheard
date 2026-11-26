// Small blocklist for the typed reference (it can end up on a public share card).
// Deliberately conservative: whole-word matches on normalized text only.
const BLOCK = [
  // English slurs / sexual
  "nigger", "nigga", "faggot", "fag", "retard", "tranny", "chink", "paki", "kike", "spic",
  "porn", "rape", "rapist", "pussy", "cock", "dick", "cunt", "whore", "slut", "blowjob", "boobs", "sex",
  // Hindi / regional abuse (romanized)
  "chutiya", "chutiye", "chotiya", "chootiya", "chutia", "madarchod", "behenchod", "bhenchod", "bhosdi", "bhosdike", "bhosda", "randi",
  "gandu", "lund", "lauda", "loda", "chodu", "harami", "kutiya", "chamar", "bhangi",
  "otha", "thevidiya", "punda", "pooku", "dengu", "lanja", "gaandu",
];

const SET = new Set(BLOCK);

export function isBlocked(text: string): boolean {
  const words = text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[0@]/g, "o")
    .replace(/[1!|]/g, "i")
    .replace(/3/g, "e")
    .replace(/\$/g, "s")
    .replace(/[^\p{L}\p{M}]+/gu, " ")
    .split(" ")
    .filter(Boolean);
  return words.some((w) => SET.has(w)) || SET.has(words.join(""));
}

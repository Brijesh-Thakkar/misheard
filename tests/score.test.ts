import { describe, expect, it } from "vitest";
import { align, normalize, numberToWords, scoreTranscript, worstSpan } from "../lib/score";

describe("normalize", () => {
  it("lowercases, strips punctuation, collapses spaces", () => {
    expect(normalize("  Hello,   HOW are you?! ")).toEqual(["hello", "how", "are", "you"]);
  });
  it("expands contractions so I'm == I am", () => {
    expect(normalize("I'm fine")).toEqual(normalize("I am fine"));
    expect(normalize("I’m fine")).toEqual(["i", "am", "fine"]);
  });
  it("turns digits into words", () => {
    expect(normalize("room 42")).toEqual(["room", "forty", "two"]);
    expect(normalize("2026")).toEqual(["two", "zero", "two", "six"]);
    expect(normalize("100")).toEqual(["one", "hundred"]);
    expect(normalize("007")).toEqual(["zero", "zero", "seven"]);
  });
  it("keeps Indic scripts including vowel signs", () => {
    expect(normalize("हेलो हाउ आर यू")).toEqual(["हेलो", "हाउ", "आर", "यू"]);
  });
  it("numberToWords basics", () => {
    expect(numberToWords(0)).toBe("zero");
    expect(numberToWords(19)).toBe("nineteen");
    expect(numberToWords(70)).toBe("seventy");
    expect(numberToWords(305)).toBe("three hundred five");
  });
});

describe("align", () => {
  it("marks substitutions, deletions and insertions", () => {
    const a = align(["iit", "jodhpur", "chai"], ["eye", "it", "jodhpur"]);
    expect(a.map((x) => x.op)).toEqual(["sub", "ins", "ok", "del"]);
  });
  it("all correct", () => {
    expect(align(["a", "b"], ["a", "b"]).every((x) => x.op === "ok")).toBe(true);
  });
});

describe("scoreTranscript", () => {
  it("perfect transcript is 100", () => {
    expect(scoreTranscript("Hello, how are you? I'm fine.", "hello how are you i am fine").accuracy).toBe(100);
  });
  it("empty transcript is 0", () => {
    expect(scoreTranscript("hello there", "").accuracy).toBe(0);
  });
  it("never goes below 0 with many insertions", () => {
    expect(scoreTranscript("hi", "a b c d e f").accuracy).toBe(0);
  });
  it("counts 1 error in 4 words as 75", () => {
    expect(scoreTranscript("chai near sardarpura market", "chai near sardar pura market").accuracy).toBe(50);
    expect(scoreTranscript("chai near sardarpura market", "tea near sardarpura market").accuracy).toBe(75);
  });
});

describe("worstSpan", () => {
  it("finds the longest misheard span", () => {
    const { alignment } = scoreTranscript("brijesh from iit jodhpur", "brijesh from eye it georgia");
    expect(worstSpan(alignment)).toEqual({ said: "iit jodhpur", heard: "eye it georgia", size: 3 });
  });
  it("null when nothing was misheard", () => {
    expect(worstSpan(scoreTranscript("a b", "a b").alignment)).toBeNull();
  });
});

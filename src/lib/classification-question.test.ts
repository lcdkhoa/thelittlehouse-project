import { describe, it, expect } from "vitest";
import {
  encodeClassificationPlacement,
  gradeClassification,
  parseClassificationAnswers,
  parseClassificationPlacement,
  stripClassification,
  type ClassificationData,
} from "./classification-question";

const DATA: ClassificationData = {
  categories: [
    { id: "b1", label: "≥150" },
    { id: "b2", label: "<150" },
  ],
  cards: [
    { id: "c1", text: "152", categoryId: "b1" },
    { id: "c2", text: "150", categoryId: "b1" },
    { id: "c3", text: "148", categoryId: "b2" },
    { id: "c4", text: "135", categoryId: "b2" },
  ],
  partialCredit: true,
};

const place = (m: Record<string, string>) =>
  Object.entries(m).map(([card, cat]) => encodeClassificationPlacement(card, cat));

describe("classification wire format", () => {
  it("round-trips a placement", () => {
    const raw = encodeClassificationPlacement("c1", "b1");
    expect(parseClassificationPlacement(raw)).toEqual({ card: "c1", cat: "b1" });
  });
  it("rejects malformed entries", () => {
    expect(parseClassificationPlacement("nope")).toBeNull();
    expect(parseClassificationPlacement("{}")).toBeNull();
  });
  it("rejects non-string JSON, arrays, null, and wrong-typed fields", () => {
    expect(parseClassificationPlacement("null")).toBeNull();
    expect(parseClassificationPlacement("42")).toBeNull();
    expect(parseClassificationPlacement('["c1","b1"]')).toBeNull();
    expect(parseClassificationPlacement('{"card":1,"cat":"b1"}')).toBeNull();
    expect(parseClassificationPlacement('{"card":"c1","cat":null}')).toBeNull();
  });
  it("skips unparseable entries in a mixed answer list instead of throwing", () => {
    const m = parseClassificationAnswers(["garbage", encodeClassificationPlacement("c2", "b2")]);
    expect(m.size).toBe(1);
    expect(m.get("c2")).toBe("b2");
  });
  it("builds a placement map (last write wins per card)", () => {
    const m = parseClassificationAnswers([
      encodeClassificationPlacement("c1", "b2"),
      encodeClassificationPlacement("c1", "b1"),
    ]);
    expect(m.get("c1")).toBe("b1");
  });
});

describe("stripClassification", () => {
  it("removes the answer key but keeps every card", () => {
    const pub = stripClassification(DATA);
    expect(pub.categories).toHaveLength(2);
    expect(pub.cards).toHaveLength(4);
    expect(pub.cards.map((c) => c.id).sort()).toEqual(["c1", "c2", "c3", "c4"]);
    // No card exposes its category.
    expect(pub.cards.every((c) => !("categoryId" in c))).toBe(true);
  });
  it("keeps media on a media-only card and omits text when absent", () => {
    const withMedia: ClassificationData = {
      categories: DATA.categories,
      cards: [
        { id: "m1", categoryId: "b1", mediaUrl: "https://x/i.png", mediaKind: "IMAGE" },
      ],
      partialCredit: true,
    };
    const pub = stripClassification(withMedia);
    expect(pub.cards[0]).toEqual({
      id: "m1",
      mediaUrl: "https://x/i.png",
      mediaKind: "IMAGE",
    });
    expect(pub.cards[0]).not.toHaveProperty("text");
  });
  it("defaults mediaKind to null when a card has a mediaUrl but no mediaKind", () => {
    const withMedia: ClassificationData = {
      categories: DATA.categories,
      cards: [{ id: "m1", categoryId: "b1", mediaUrl: "https://x/i.png" }],
      partialCredit: true,
    };
    const pub = stripClassification(withMedia);
    expect(pub.cards[0].mediaKind).toBeNull();
  });
});

describe("gradeClassification", () => {
  it("scores a fully correct placement as 1", () => {
    const g = gradeClassification(DATA, place({ c1: "b1", c2: "b1", c3: "b2", c4: "b2" }));
    expect(g.correct).toBe(true);
    expect(g.correctCards).toBe(4);
    expect(g.fraction).toBe(1);
  });
  it("awards partial credit per correct card when enabled", () => {
    const g = gradeClassification(DATA, place({ c1: "b1", c2: "b2", c3: "b2", c4: "b1" }));
    expect(g.correct).toBe(false);
    expect(g.correctCards).toBe(2);
    expect(g.fraction).toBe(0.5);
  });
  it("is all-or-nothing when partialCredit is off", () => {
    const strict = { ...DATA, partialCredit: false };
    const g = gradeClassification(strict, place({ c1: "b1", c2: "b1", c3: "b2", c4: "b1" }));
    expect(g.correctCards).toBe(3);
    expect(g.fraction).toBe(0);
  });
  it("treats unplaced cards as wrong", () => {
    const g = gradeClassification(DATA, place({ c1: "b1" }));
    expect(g.correctCards).toBe(1);
    expect(g.fraction).toBe(0.25);
  });
  it("treats a card placed in the wrong category (not merely unplaced) as wrong", () => {
    const g = gradeClassification(DATA, place({ c1: "b2", c2: "b1", c3: "b2", c4: "b2" }));
    expect(g.correctCards).toBe(3);
    expect(g.correct).toBe(false);
  });
  it("scores an empty card set as 0 fraction, not correct, not a division-by-zero throw", () => {
    const empty: ClassificationData = { categories: [], cards: [], partialCredit: true };
    const g = gradeClassification(empty, []);
    expect(g.totalCards).toBe(0);
    expect(g.correct).toBe(false);
    expect(g.fraction).toBe(0);
  });
  it("ignores stray placements for card ids that don't exist in this question", () => {
    const g = gradeClassification(DATA, place({ c1: "b1", ghost: "b1" }));
    expect(g.correctCards).toBe(1); // only c1 counted; the ghost id is inert
  });
});

import { describe, expect, it } from "vitest";
import { collectImageUrls } from "./doc-image-urls";

describe("collectImageUrls", () => {
  it("rút src của mọi node contentImage, kể cả lồng trong callout", () => {
    const doc = {
      type: "doc",
      content: [
        { type: "contentImage", attrs: { src: "a.png" } },
        { type: "callout", content: [{ type: "contentImage", attrs: { src: "b.png" } }] },
        { type: "paragraph", content: [{ type: "text", text: "x" }] },
      ],
    };
    expect(collectImageUrls(doc).sort()).toEqual(["a.png", "b.png"]);
  });

  it("doc rỗng / không phải doc ⇒ mảng rỗng (không ném)", () => {
    expect(collectImageUrls(null)).toEqual([]);
    expect(collectImageUrls(undefined)).toEqual([]);
    expect(collectImageUrls("chuỗi")).toEqual([]);
    expect(collectImageUrls({ type: "paragraph" })).toEqual([]);
  });

  it("bỏ qua node contentImage không có src dùng được", () => {
    const doc = {
      type: "doc",
      content: [
        { type: "contentImage", attrs: { src: "" } },
        { type: "contentImage", attrs: { src: 42 } },
        { type: "contentImage" },
      ],
    };
    expect(collectImageUrls(doc)).toEqual([]);
  });

  it("bỏ trùng", () => {
    const doc = {
      type: "doc",
      content: [
        { type: "contentImage", attrs: { src: "a.png" } },
        { type: "contentImage", attrs: { src: "a.png" } },
      ],
    };
    expect(collectImageUrls(doc)).toEqual(["a.png"]);
  });
});

import { describe, expect, it } from "vitest";
import { collectBodyMediaUrls, collectQuestionMediaUrls, toUsageKeys } from "./media-ref-keys";

const doc = {
  type: "doc",
  content: [
    { type: "contentImage", attrs: { src: "https://cdn/x.png" } },
    {
      type: "callout",
      content: [
        { type: "contentImage", attrs: { src: "https://cdn/y.png" } },
        { type: "videoEmbed", attrs: { url: "https://cdn/clip.mp4" } },
      ],
    },
    { type: "contentImage", attrs: { src: "" } },
  ],
};

describe("collectBodyMediaUrls", () => {
  it("gom ảnh lồng sâu VÀ videoEmbed — URL trong thân bài là ref thật, không ai đếm", () => {
    expect(collectBodyMediaUrls(doc).sort()).toEqual([
      "https://cdn/clip.mp4",
      "https://cdn/x.png",
      "https://cdn/y.png",
    ]);
  });

  it("bỏ qua src rỗng và doc không phải object", () => {
    expect(collectBodyMediaUrls(null)).toEqual([]);
    expect(collectBodyMediaUrls("nope")).toEqual([]);
  });
});

describe("collectQuestionMediaUrls", () => {
  it("gom ĐỦ 3 ổ JSONB: thẻ classification, media của cặp matching, option inline của GROUP", () => {
    const questions = [
      {
        type: "CLASSIFICATION",
        data: { classification: { cards: [{ mediaUrl: "https://cdn/card.png" }, { text: "x" }] } },
      },
      {
        type: "MATCHING",
        data: {
          pairs: [
            { left: "a", right: "b", leftMedia: { url: "https://cdn/l.png", kind: "IMAGE" } },
            { left: "c", right: "d", rightMedia: { url: "https://cdn/r.png", kind: "IMAGE" } },
          ],
        },
      },
      {
        type: "GROUP",
        data: {
          group: {
            children: [
              { type: "SINGLE_CHOICE", options: [{ mediaUrl: "https://cdn/opt.png" }, {}] },
              {
                type: "MATCHING",
                data: { pairs: [{ leftMedia: { url: "https://cdn/child.png" } }] },
              },
            ],
          },
        },
      },
    ];
    expect(collectQuestionMediaUrls(questions).sort()).toEqual([
      "https://cdn/card.png",
      "https://cdn/child.png",
      "https://cdn/l.png",
      "https://cdn/opt.png",
      "https://cdn/r.png",
    ]);
  });

  it("gom cả thẻ classification nằm TRONG con GROUP", () => {
    const questions = [
      {
        type: "GROUP",
        data: {
          group: {
            children: [
              {
                type: "CLASSIFICATION",
                data: { classification: { cards: [{ mediaUrl: "https://cdn/gc.png" }] } },
              },
            ],
          },
        },
      },
    ];
    expect(collectQuestionMediaUrls(questions)).toEqual(["https://cdn/gc.png"]);
  });

  it("KHÔNG gom mediaUrl cấp trên của câu hỏi/option — pha B đã đếm từ cột SQL", () => {
    // Gom cả hai nơi = đếm đôi: `countUsage` cộng cả groupBy trên cột SQL lẫn ref.
    const questions = [
      {
        type: "SINGLE_CHOICE",
        mediaUrl: "https://cdn/q.png",
        options: [{ mediaUrl: "https://cdn/o.png" }],
      },
    ];
    expect(collectQuestionMediaUrls(questions)).toEqual([]);
  });

  it("chịu được payload rác mà không ném", () => {
    expect(collectQuestionMediaUrls([null, 3, { data: null }] as unknown[])).toEqual([]);
  });
});

describe("toUsageKeys", () => {
  it("chuẩn hoá, khử trùng và sắp xếp (thứ tự ổn định để so tập khoá)", () => {
    expect(
      toUsageKeys([
        "https://res.cloudinary.com/d/image/upload/w_10/v1/courses/a.png",
        "https://res.cloudinary.com/d/image/upload/v1/courses/a.png",
        null,
        "  ",
        "https://cdn/b.mp3",
      ]),
    ).toEqual(["courses/a", "https://cdn/b.mp3"]);
  });
});

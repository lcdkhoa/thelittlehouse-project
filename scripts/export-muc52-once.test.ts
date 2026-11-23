import path from "node:path";
import { describe, expect, it } from "vitest";

const { splitMuc52, tiptapToText, assertOutOutsideRepo, parseArgs } =
  await import("./export-muc52-once");

describe("splitMuc52", () => {
  it("tách đầy đủ 5 mục và bỏ dòng hướng dẫn", () => {
    const text = [
      "1. Tóm tắt bài học (2–3 câu)",
      "Yêu cầu: Tóm tắt bằng lời của riêng bạn (không chép lại sách).",
      "",
      "Gợi ý:",
      "Trách nhiệm xã hội của doanh nghiệp không chỉ là hoạt động từ thiện.",
      "",
      "2. Chưa hiểu & Câu hỏi",
      "Yêu cầu: Nêu phần còn chưa chắc/chưa hiểu và có ít nhất 1 câu hỏi gửi cho cả lớp.",
      "",
      "Gợi ý:",
      "Chưa chắc / chưa hiểu: Ranh giới giữa trách nhiệm pháp lí và trách nhiệm đạo đức.",
      "Câu hỏi: Vì sao doanh nghiệp cần thực hiện trách nhiệm xã hội ngoài mục tiêu kiếm lợi nhuận?",
      "3. Trách nhiệm xã hội",
      "Một doanh nghiệp thực hiện tốt trách nhiệm xã hội là Vinamilk.",
      "4. Xem lại và điều chỉnh",
      "Sau khi học bài, em hiểu rõ hơn về 4 hình thức.",
      "5. Nhật ký một dòng",
      "Em đã thực hiện kế hoạch tự học tương đối đầy đủ, học đúng lịch và dành khoảng 90 phút để đọc sách.",
    ].join("\n");
    const split = splitMuc52(text);
    expect(split.summary).toBe(
      "Trách nhiệm xã hội của doanh nghiệp không chỉ là hoạt động từ thiện.",
    );
    expect(split.question).toBe(
      "Vì sao doanh nghiệp cần thực hiện trách nhiệm xã hội ngoài mục tiêu kiếm lợi nhuận?",
    );
    expect(split.journal).toContain("90 phút");
    expect(split.minutes).toBe(90);
    expect(split.status).toBe("tự động");
  });

  it("dòng tiêu đề mang luôn nội dung", () => {
    const text = [
      "1. Bài học giúp em hiểu trách nhiệm xã hội của doanh nghiệp gồm trách nhiệm kinh tế, pháp lí, …",
      "",
      "2. Em chưa hiểu rõ cách phân biệt trách nhiệm đạo đức và trách nhiệm nhân văn …",
      "",
      "5. Hôm nay em đã dành thời gian học bài và làm bài tập. …",
    ].join("\n");
    const split = splitMuc52(text);
    expect(split.summary).toBe(
      "Bài học giúp em hiểu trách nhiệm xã hội của doanh nghiệp gồm trách nhiệm kinh tế, pháp lí, …",
    );
    expect(split.question).toBe(
      "Em chưa hiểu rõ cách phân biệt trách nhiệm đạo đức và trách nhiệm nhân văn …",
    );
    expect(split.status).toBe("tự động");
  });

  it("nhận tiêu đề kiểu 1)", () => {
    const text = [
      "1) Tóm tắt bài học (ngắn)",
      "Nội dung tóm tắt.",
      "5) Nhật ký một dòng",
      "Học 30 phút.",
    ].join("\n");
    expect(splitMuc52(text).summary).toBe("Nội dung tóm tắt.");
    expect(splitMuc52(text).journal).toBe("Học 30 phút.");
    expect(splitMuc52(text).status).toBe("tự động");
  });

  it("văn bản một dòng không số không tách được", () => {
    const split = splitMuc52("những doanh nghiệp tại việt nam");
    expect(split).toEqual({
      summary: "",
      question: "",
      journal: "",
      minutes: null,
      status: "không tách được",
    });
  });

  it("chỉ có mục 1 và 2 là một phần", () => {
    const text = ["1. Tóm tắt bài học", "A", "2. Chưa hiểu & Câu hỏi", "B"].join("\n");
    const split = splitMuc52(text);
    expect(split.summary).toBe("A");
    expect(split.question).toBe("B");
    expect(split.journal).toBe("");
    expect(split.status).toBe("một phần");
  });

  it("số giữa câu không mở mục mới", () => {
    const text = [
      "1. Tóm tắt bài học",
      "Sau khi học bài, em hiểu rõ hơn về 4 hình thức.",
      "5. Nhật ký một dòng",
      "Học đúng lịch.",
    ].join("\n");
    const split = splitMuc52(text);
    expect(split.summary).toBe("Sau khi học bài, em hiểu rõ hơn về 4 hình thức.");
    expect(split.status).toBe("tự động");
  });

  it("số thập phân trong mục 1 không mở mục mới", () => {
    const text = [
      "1.Tóm tắt bài học",
      "1.5 giờ em đọc lại sách",
      "2.000 đồng",
      "5. Nhật ký một dòng",
      "Học đúng lịch.",
    ].join("\n");
    const split = splitMuc52(text);
    expect(split.summary).toBe("1.5 giờ em đọc lại sách\n2.000 đồng");
    expect(split.question).toBe("");
    expect(split.journal).toBe("Học đúng lịch.");
    expect(split.status).toBe("tự động");
  });

  it("số mục lặp lại: lần đầu thắng, lần sau là thân của mục đang mở", () => {
    const text = [
      "1. Tóm tắt bài học",
      "Tóm tắt thật.",
      "5. Nhật ký một dòng",
      "Học 20 phút.",
      "1. Ý thứ nhất trong nhật ký",
    ].join("\n");
    const split = splitMuc52(text);
    expect(split.summary).toBe("Tóm tắt thật.");
    expect(split.journal).toBe("Học 20 phút.\n1. Ý thứ nhất trong nhật ký");
    expect(split.minutes).toBe(20);
    expect(split.status).toBe("một phần");
  });

  it("số phút: chỉ ngoài nhật ký vẫn lấy được", () => {
    const text = [
      "1. Tóm tắt bài học",
      "Tóm tắt.",
      "4. Xem lại và điều chỉnh",
      "em học 45 phút",
    ].join("\n");
    expect(splitMuc52(text).minutes).toBe(45);
  });

  it("số phút: mục 5 không có số thì không lấy từ mục khác", () => {
    const text = [
      "1. Tóm tắt bài học",
      "Tóm tắt.",
      "4. Xem lại và điều chỉnh",
      "Xem lại video 10 phút đầu.",
      "5. Nhật ký một dòng",
      "Học đúng lịch.",
    ].join("\n");
    expect(splitMuc52(text).minutes).toBeNull();
  });

  it("số phút: đọc được giờ và tiếng", () => {
    const base = ["1. Tóm tắt bài học", "A", "5. Nhật ký một dòng"];
    expect(splitMuc52([...base, "Học 1 tiếng 30 phút."].join("\n")).minutes).toBe(90);
    expect(splitMuc52([...base, "Học 1,5 giờ."].join("\n")).minutes).toBe(90);
    expect(splitMuc52([...base, "Học 2 giờ."].join("\n")).minutes).toBe(120);
  });

  it("số phút: giờ bắt đầu không phải thời lượng", () => {
    const base = ["1. Tóm tắt bài học", "A", "5. Nhật ký một dòng"];
    expect(splitMuc52([...base, "bắt đầu lúc 20 giờ, học 45 phút."].join("\n")).minutes).toBe(45);
  });

  it("số phút: mốc thời gian không phải thời lượng", () => {
    const base = ["1. Tóm tắt bài học", "A", "5. Nhật ký một dòng"];
    expect(splitMuc52([...base, "Em học từ 19 giờ đến 20 giờ 30."].join("\n")).minutes).toBeNull();
    expect(splitMuc52([...base, "Khoảng 8 giờ tối em học 45 phút."].join("\n")).minutes).toBe(45);
    expect(splitMuc52([...base, "Vào 20 giờ em học 30 phút"].join("\n")).minutes).toBe(30);
    expect(splitMuc52([...base, "3 tiếng Anh"].join("\n")).minutes).toBeNull();
  });

  it("số phút: quá 300 bị bỏ", () => {
    const base = ["1. Tóm tắt bài học", "A", "5. Nhật ký một dòng"];
    expect(splitMuc52([...base, "Học 400 phút."].join("\n")).minutes).toBeNull();
  });

  it("không tách được: dòng Yêu cầu có ví dụ phút không bị tính", () => {
    const split = splitMuc52(
      ["những doanh nghiệp tại việt nam", "Yêu cầu: ghi số phút (ví dụ 30 phút)"].join("\n"),
    );
    expect(split.minutes).toBeNull();
    expect(split.status).toBe("không tách được");
  });

  it("số phút: khoảng 60–90 lấy số cạnh chữ phút", () => {
    const text = ["1. Tóm tắt bài học", "A", "5. Nhật ký một dòng", "Học 60–90 phút."].join("\n");
    expect(splitMuc52(text).minutes).toBe(90);
  });

  it("số phút: không có thì null", () => {
    const text = ["1. Tóm tắt bài học", "A", "5. Nhật ký một dòng", "Học đúng lịch."].join("\n");
    expect(splitMuc52(text).minutes).toBeNull();
  });

  it("không tách được vẫn tìm số phút trong toàn văn", () => {
    const split = splitMuc52("những doanh nghiệp tại việt nam, học 30 phút");
    expect(split.summary).toBe("");
    expect(split.question).toBe("");
    expect(split.journal).toBe("");
    expect(split.minutes).toBe(30);
    expect(split.status).toBe("không tách được");
  });

  it("bỏ ký tự vô hình ở đầu dòng tiêu đề", () => {
    const text = [
      "\u200B1. Tóm tắt bài học",
      "Nội dung tóm tắt.",
      "\u200B5. Nhật ký một dòng",
      "Học 30 phút.",
    ].join("\n");
    const split = splitMuc52(text);
    expect(split.status).toBe("tự động");
    expect(split.summary).toBe("Nội dung tóm tắt.");
    expect(split.summary).not.toContain("\u200B");
  });

  it("nhận tiêu đề có markdown và dấu chấm thoát", () => {
    const text = [
      "### 1\\. Tóm tắt bài học (2–3 câu)",
      "Nội dung tóm tắt.",
      "### 2\\. Chưa hiểu & Câu hỏi",
      "Câu hỏi: Vì sao?",
      "### 3\\. Trách nhiệm xã hội",
      "Nội dung 3.",
      "### 4\\. Xem lại và điều chỉnh",
      "Nội dung 4.",
      "### 5\\. Nhật ký một dòng",
      "Học 45 phút.",
    ].join("\n");
    const split = splitMuc52(text);
    expect(split.status).toBe("tự động");
    expect(split.summary).toBe("Nội dung tóm tắt.");
  });

  it("nhận tiêu đề có dấu chấm đầu dòng", () => {
    const text = [".1.Tóm tắt bài học", "Nội dung.", "5. Nhật ký một dòng", "Học 10 phút."].join(
      "\n",
    );
    expect(splitMuc52(text).summary).toBe("Nội dung.");
  });

  it("bỏ tiêu đề Chưa hiểu và câu hỏi", () => {
    const text = [
      "1. Tóm tắt bài học",
      "Tóm tắt.",
      "2. Chưa hiểu và câu hỏi",
      "Em chưa hiểu phần X.",
    ].join("\n");
    const split = splitMuc52(text);
    expect(split.question).toBe("Em chưa hiểu phần X.");
    expect(split.question).not.toContain("Chưa hiểu và câu hỏi");
  });

  it("bỏ tiêu đề viết hoa lặp lại ở dòng đầu thân", () => {
    const text = ["2.", "ĐIỀU CHƯA HIỂU VÀ CÂU HỎI GỬI LỚP", "Em chưa hiểu cách phân biệt."].join(
      "\n",
    );
    expect(splitMuc52(text).question).toBe("Em chưa hiểu cách phân biệt.");
  });

  it("bỏ tiêu đề nhật kí lặp lại và giữ nội dung", () => {
    const text = ["1. Tóm tắt bài học", "Tóm tắt.", "5.", "Nhật kí một dòng:", "Học 30 phút."].join(
      "\n",
    );
    const split = splitMuc52(text);
    expect(split.journal).toBe("Học 30 phút.");
    expect(split.minutes).toBe(30);
  });

  it("giữ nội dung sau dấu hai chấm của tiêu đề", () => {
    const text = [
      "1. Tóm tắt bài học: Trách nhiệm là…",
      "5. Nhật ký một dòng",
      "Học 20 phút.",
    ].join("\n");
    expect(splitMuc52(text).summary).toBe("Trách nhiệm là…");
  });

  it("không cắt tiêu đề giả", () => {
    const text = [
      "1. Trách nhiệm xã hội của doanh nghiệp là Y",
      "5. Nhật ký một dòng",
      "Học 20 phút.",
    ].join("\n");
    expect(splitMuc52(text).summary).toBe("Trách nhiệm xã hội của doanh nghiệp là Y");
  });

  it("bỏ nhãn Gợi ý còn nội dung", () => {
    const text = [
      "1. Tóm tắt bài học",
      "• Gợi ý: Nội dung",
      "5. Nhật ký một dòng",
      "Học 20 phút.",
    ].join("\n");
    expect(splitMuc52(text).summary).toBe("Nội dung");
  });

  it("bỏ nhãn câu hỏi mở rộng", () => {
    const first = [
      "1. Tóm tắt bài học",
      "A",
      "2. Chưa hiểu & Câu hỏi",
      "• Câu hỏi muốn gửi cho cả lớp: Vì sao?",
    ].join("\n");
    const second = [
      "1. Tóm tắt bài học",
      "A",
      "2. Chưa hiểu & Câu hỏi",
      "- Câu hỏi gửi cả lớp: Làm sao?",
    ].join("\n");
    expect(splitMuc52(first).question).toBe("Vì sao?");
    expect(splitMuc52(second).question).toBe("Làm sao?");
  });

  it("bỏ tiêu đề Những điều chưa hiểu và câu hỏi", () => {
    const text = [
      "1. Tóm tắt bài học",
      "A",
      "2. Những điều chưa hiểu và câu hỏi",
      "Câu hỏi: X",
    ].join("\n");
    expect(splitMuc52(text).question).toBe("X");
  });

  it("bỏ dòng Yêu cầu có khoảng trắng trước dấu hai chấm", () => {
    const text = [
      "1. Tóm tắt bài học",
      "Yêu cầu : ghi ngắn gọn",
      "Nội dung tóm tắt.",
      "5. Nhật ký một dòng",
      "Học 20 phút.",
    ].join("\n");
    expect(splitMuc52(text).summary).toBe("Nội dung tóm tắt.");
  });

  it("bỏ Yêu cầu trong bullet và dòng chỉ có bullet", () => {
    const text = [
      "1. Tóm tắt bài học",
      "A",
      "5. Nhật ký một dòng",
      "- Yêu cầu: Gộp gọn các ý: … bao nhiêu phút.",
      "-",
    ].join("\n");
    const split = splitMuc52(text);
    expect(split.journal).toBe("");
    expect(split.status).toBe("một phần");
  });

  it("giữ bullet có nội dung trong nhật ký", () => {
    const text = ["1. Tóm tắt bài học", "A", "5. Nhật ký một dòng", "- Em học 30 phút"].join("\n");
    expect(splitMuc52(text).journal).toBe("- Em học 30 phút");
  });

  it("bỏ markdown bold quanh phần còn lại của tiêu đề", () => {
    const text = ["1. **Bài học giúp em hiểu**", "5. Nhật ký một dòng", "Học 20 phút."].join("\n");
    expect(splitMuc52(text).summary).toBe("Bài học giúp em hiểu");
  });

  it("số mục đi ngược thì hạ xuống một phần", () => {
    const text = [
      "1. Tóm tắt bài học",
      "Tóm tắt.",
      "3. Trách nhiệm xã hội",
      "Nội dung 3.",
      "2. Chưa hiểu & Câu hỏi",
      "Câu hỏi: Vì sao?",
      "5. Nhật ký một dòng",
      "Học 20 phút.",
    ].join("\n");
    const split = splitMuc52(text);
    expect(split.status).toBe("một phần");
    expect(split.question).toBe("");
  });

  it("số phút: khoảng 30 – 45 lấy 45", () => {
    const text = ["1. Tóm tắt bài học", "A", "5. Nhật ký một dòng", "Khoảng 30 – 45 phút."].join(
      "\n",
    );
    expect(splitMuc52(text).minutes).toBe(45);
  });
});

describe("tiptapToText", () => {
  it("nối đoạn văn bằng xuống dòng", () => {
    expect(
      tiptapToText({
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [{ type: "text", text: "Một" }],
          },
          {
            type: "paragraph",
            content: [{ type: "text", text: "Hai" }],
          },
        ],
      }),
    ).toBe("Một\nHai");
  });

  it("hardBreak phát ra xuống dòng", () => {
    expect(
      tiptapToText({
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [
              { type: "text", text: "A" },
              { type: "hardBreak" },
              { type: "text", text: "B" },
            ],
          },
        ],
      }),
    ).toBe("A\nB");
  });

  it("orderedList dùng attrs.start và tách được mục", () => {
    const doc = {
      type: "doc",
      content: [
        {
          type: "orderedList",
          attrs: { start: 1 },
          content: [
            {
              type: "listItem",
              content: [
                {
                  type: "paragraph",
                  content: [{ type: "text", text: "Tóm tắt" }],
                },
              ],
            },
            {
              type: "listItem",
              content: [
                {
                  type: "paragraph",
                  content: [{ type: "text", text: "Chưa hiểu" }],
                },
              ],
            },
          ],
        },
      ],
    };
    const text = tiptapToText(doc);
    expect(text).toBe("1. Tóm tắt\n2. Chưa hiểu");
    const split = splitMuc52(text);
    expect(split.summary).toBe("Tóm tắt");
    expect(split.question).toBe("Chưa hiểu");
    expect(split.status).toBe("một phần");
  });

  it("orderedList lồng nhau: chỉ mục con dùng gạch ngang", () => {
    const paragraph = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
    const item = (...content: unknown[]) => ({ type: "listItem", content });
    const doc = {
      type: "doc",
      content: [
        {
          type: "orderedList",
          attrs: { start: 1 },
          content: [
            item(paragraph("Tóm tắt"), {
              type: "orderedList",
              attrs: { start: 1 },
              content: [item(paragraph("Ý một")), item(paragraph("Ý hai"))],
            }),
            item(paragraph("Chưa hiểu"), paragraph("Câu hỏi: Vì sao?")),
            item(paragraph("Trách nhiệm")),
            item(paragraph("Xem lại")),
            item(paragraph("Nhật ký")),
          ],
        },
      ],
    };
    const text = tiptapToText(doc);
    const split = splitMuc52(text);
    expect(split.summary).toContain("- Ý một");
    expect(split.summary).toContain("- Ý hai");
    expect(split.question).toBe("Vì sao?");
    expect(split.status).toBe("tự động");
  });

  it("bulletList dùng dấu gạch ngang", () => {
    const paragraph = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
    const item = (...content: unknown[]) => ({ type: "listItem", content });
    const doc = {
      type: "doc",
      content: [
        {
          type: "bulletList",
          content: [item(paragraph("Một")), item(paragraph("Hai"))],
        },
      ],
    };
    expect(tiptapToText(doc)).toBe("- Một\n- Hai");
  });

  it("mathInline và mathBlock xuất công thức LaTeX", () => {
    expect(
      tiptapToText({
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [
              { type: "text", text: "Ta có " },
              { type: "mathInline", attrs: { latex: "a^2+b^2=c^2" } },
            ],
          },
          { type: "mathBlock", attrs: { latex: "\\frac{1}{2}" } },
        ],
      }),
    ).toBe("Ta có $a^2+b^2=c^2$\n$$\\frac{1}{2}$$");
  });

  it("null trả về chuỗi rỗng", () => {
    expect(tiptapToText(null)).toBe("");
  });
});

describe("assertOutOutsideRepo", () => {
  const repoRoot = path.resolve("/tmp/repo");

  it("trả về đường dẫn tuyệt đối khi ở ngoài repo", () => {
    const outside = path.resolve("/tmp/out.xlsx");
    expect(assertOutOutsideRepo(outside, repoRoot)).toBe(outside);
  });

  it("ném khi file nằm trong repo", () => {
    expect(() => assertOutOutsideRepo(path.join(repoRoot, "x.xlsx"), repoRoot)).toThrow(
      "--out phải nằm NGOÀI repo",
    );
  });

  it("ném khi trỏ đúng gốc repo", () => {
    expect(() => assertOutOutsideRepo(repoRoot, repoRoot)).toThrow();
  });

  it("ném khi đuôi không phải .xlsx", () => {
    expect(() => assertOutOutsideRepo(path.resolve("/tmp/out.txt"), repoRoot)).toThrow();
  });
});

describe("parseArgs", () => {
  it("đọc đủ ba tham số", () => {
    expect(parseArgs(["--assignment", "asg", "--class", "cls", "--out", "/tmp/x.xlsx"])).toEqual({
      assignmentId: "asg",
      classId: "cls",
      out: "/tmp/x.xlsx",
    });
  });

  it("thiếu --out thì báo cách dùng", () => {
    expect(() => parseArgs(["--assignment", "asg", "--class", "cls"])).toThrow(/--assignment <id>/);
  });
});

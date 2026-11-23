import { describe, expect, it } from "vitest";

import type { DiscussionField } from "./discussion-fields";
import {
  buildBodyFromFields,
  parseDiscussionFields,
  parseFieldValues,
  removedFieldIdsWithAnswers,
  validateFieldValues,
} from "./discussion-fields";
import {
  discussionFieldsSchema,
  discussionMessageSchema,
  lessonUpdateSchema,
} from "@/lib/validation";

const textField = (id: string, label = id): DiscussionField => ({ id, label, kind: "TEXT" });
const numberField = (id: string, label = id): DiscussionField => ({ id, label, kind: "NUMBER" });

describe("validateFieldValues", () => {
  it("báo field thiếu theo thứ tự khai báo", () => {
    const fields = [textField("a"), textField("b")];
    const result = validateFieldValues(fields, { a: "ok", b: "   " });

    expect(result).toEqual({
      ok: false,
      fieldId: "b",
      error: "errors.discussionField.required",
    });
  });

  it("báo field đầu tiên khi nhiều field cùng lỗi", () => {
    const fields = [textField("a"), textField("b")];
    const result = validateFieldValues(fields, { a: "", b: "" });

    expect(result).toEqual({
      ok: false,
      fieldId: "a",
      error: "errors.discussionField.required",
    });
  });

  it("raw không phải object ⇒ required ở field đầu", () => {
    const fields = [textField("a"), textField("b")];

    for (const raw of [null, [], "abc"]) {
      expect(validateFieldValues(fields, raw)).toEqual({
        ok: false,
        fieldId: "a",
        error: "errors.discussionField.required",
      });
    }
  });

  it("TEXT rỗng sau trim ⇒ required; 2001 ký tự ⇒ tooLong", () => {
    const fields = [textField("a")];

    expect(validateFieldValues(fields, { a: "   " })).toEqual({
      ok: false,
      fieldId: "a",
      error: "errors.discussionField.required",
    });
    expect(validateFieldValues(fields, { a: "x".repeat(2001) })).toEqual({
      ok: false,
      fieldId: "a",
      error: "errors.discussionField.tooLong",
    });
  });

  it("TEXT trim và giữ giá trị", () => {
    expect(validateFieldValues([textField("a")], { a: "  hi  " })).toEqual({
      ok: true,
      values: { a: "hi" },
    });
  });

  it("NUMBER kiểm tra số nguyên và khoảng", () => {
    const fields = [numberField("n")];

    expect(validateFieldValues(fields, { n: 12.5 })).toEqual({
      ok: false,
      fieldId: "n",
      error: "errors.discussionField.notInteger",
    });
    expect(validateFieldValues(fields, { n: "abc" })).toEqual({
      ok: false,
      fieldId: "n",
      error: "errors.discussionField.notInteger",
    });
    expect(validateFieldValues(fields, { n: -1 })).toEqual({
      ok: false,
      fieldId: "n",
      error: "errors.discussionField.outOfRange",
    });
    expect(validateFieldValues(fields, { n: 10000 })).toEqual({
      ok: false,
      fieldId: "n",
      error: "errors.discussionField.outOfRange",
    });
  });

  it("NUMBER nhận số và chuỗi số trong khoảng", () => {
    const fields = [numberField("n")];

    expect(validateFieldValues(fields, { n: "32" })).toEqual({ ok: true, values: { n: 32 } });
    expect(validateFieldValues(fields, { n: 0 })).toEqual({ ok: true, values: { n: 0 } });
    expect(validateFieldValues(fields, { n: 9999 })).toEqual({ ok: true, values: { n: 9999 } });
  });

  it("NUMBER dạng chuỗi chỉ nhận chữ số thuần", () => {
    const fields = [numberField("n")];

    for (const rawValue of ["0x10", "1e3", "+5", "5.0", "abc"]) {
      expect(validateFieldValues(fields, { n: rawValue })).toEqual({
        ok: false,
        fieldId: "n",
        error: "errors.discussionField.notInteger",
      });
    }
    expect(validateFieldValues(fields, { n: "32" })).toEqual({ ok: true, values: { n: 32 } });
    expect(validateFieldValues(fields, { n: " 32 " })).toEqual({ ok: true, values: { n: 32 } });
  });

  it('ô số để trống ("" hoặc "   ") ⇒ required, không thành 0', () => {
    const fields = [numberField("n")];

    for (const rawValue of ["", "   "]) {
      expect(validateFieldValues(fields, { n: rawValue })).toEqual({
        ok: false,
        fieldId: "n",
        error: "errors.discussionField.required",
      });
    }
  });

  it("bỏ key không khai báo", () => {
    const fields = [textField("a"), numberField("n")];
    const result = validateFieldValues(fields, { a: "x", n: "32", extra: "drop", other: 1 });

    expect(result).toEqual({ ok: true, values: { a: "x", n: 32 } });
  });
});

describe("buildBodyFromFields", () => {
  it("ghép theo thứ tự và bỏ field thiếu", () => {
    const fields: DiscussionField[] = [
      { id: "summary", label: "Tóm tắt", kind: "TEXT" },
      { id: "minutes", label: "Số phút", kind: "NUMBER" },
      { id: "note", label: "Ghi chú", kind: "TEXT" },
    ];

    expect(buildBodyFromFields(fields, { summary: "A", minutes: 32 })).toBe(
      "Tóm tắt: A\nSố phút: 32",
    );
  });
});

describe("removedFieldIdsWithAnswers", () => {
  it("chỉ trả field bị xoá có đáp án, theo thứ tự cũ", () => {
    const oldFields = [textField("a"), textField("b"), textField("c")];
    const newFields = [textField("a")];

    expect(removedFieldIdsWithAnswers(oldFields, newFields, new Set(["a", "b", "c"]))).toEqual([
      "b",
      "c",
    ]);
  });

  it("đổi tên cùng id ⇒ []", () => {
    const oldFields = [textField("a")];
    const newFields = [textField("a", "Tên mới")];

    expect(removedFieldIdsWithAnswers(oldFields, newFields, new Set(["a"]))).toEqual([]);
  });

  it("field bị xoá nhưng chưa có đáp án ⇒ []", () => {
    const oldFields = [textField("a"), textField("b")];
    const newFields = [textField("a")];

    expect(removedFieldIdsWithAnswers(oldFields, newFields, new Set())).toEqual([]);
  });
});

describe("parseDiscussionFields", () => {
  it("null ⇒ []; bỏ kind lạ, id rỗng, giữ bản trùng đầu tiên", () => {
    expect(parseDiscussionFields(null)).toEqual([]);

    const raw = [
      { id: "a", label: "A", kind: "TEXT" },
      { id: "bad", label: "Bad", kind: "RADIO" },
      { id: "", label: "Empty", kind: "TEXT" },
      { id: "a", label: "A2", kind: "NUMBER" },
      { id: "b", label: "B", kind: "NUMBER" },
    ];

    expect(parseDiscussionFields(raw)).toEqual([
      { id: "a", label: "A", kind: "TEXT" },
      { id: "b", label: "B", kind: "NUMBER" },
    ]);
  });
});

describe("parseFieldValues", () => {
  it("non-object ⇒ null; bỏ boolean và object", () => {
    expect(parseFieldValues(null)).toBeNull();
    expect(parseFieldValues([])).toBeNull();
    expect(parseFieldValues("x")).toBeNull();

    expect(parseFieldValues({ a: "x", b: true, c: {}, d: 2 })).toEqual({ a: "x", d: 2 });
  });
});

describe("zod schemas", () => {
  it("discussionFieldsSchema từ chối 9 field và id trùng", () => {
    const nineFields = Array.from({ length: 9 }, (_, index) => ({
      id: `f${index}`,
      label: `Field ${index}`,
      kind: "TEXT",
    }));

    expect(discussionFieldsSchema.safeParse(nineFields).success).toBe(false);
    expect(
      discussionFieldsSchema.safeParse([
        { id: "a", label: "A", kind: "TEXT" },
        { id: "a", label: "B", kind: "TEXT" },
      ]).success,
    ).toBe(false);
  });

  it("nhãn trùng (khác hoa thường / khoảng trắng) ⇒ lỗi errors.discussionFields.duplicateLabel", () => {
    const result = discussionFieldsSchema.safeParse([
      { id: "a", label: "Quan điểm", kind: "TEXT" },
      { id: "b", label: "  quan điểm ", kind: "TEXT" },
    ]);

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.map((issue) => issue.message)).toContain(
        "errors.discussionFields.duplicateLabel",
      );
    }
  });

  it("discussionMessageSchema nhận fields với body rỗng", () => {
    expect(discussionMessageSchema.safeParse({ fields: { a: "x" } }).success).toBe(true);
    expect(discussionMessageSchema.safeParse({}).success).toBe(false);
  });

  it("lessonUpdateSchema nhận discussionFields null và []", () => {
    expect(lessonUpdateSchema.safeParse({ discussionFields: null }).success).toBe(true);
    expect(lessonUpdateSchema.safeParse({ discussionFields: [] }).success).toBe(true);
  });
});

import { describe, expect, it } from "vitest";
import {
  DEFAULT_EXPORT_SHEETS,
  EXPORT_SHEET_IDS,
  isExportSheetId,
  parseSheetSelection,
} from "./export-sheets";

describe("parseSheetSelection", () => {
  it("null ⇒ mặc định 5 sheet", () => {
    expect(parseSheetSelection(null)).toEqual([...DEFAULT_EXPORT_SHEETS]);
    expect(parseSheetSelection(null)).toEqual([
      "gradebook",
      "progress",
      "attempts",
      "video",
      "discussion",
    ]);
    expect(EXPORT_SHEET_IDS.slice(0, 5)).toEqual([...DEFAULT_EXPORT_SHEETS]);
  });

  it('"video,gradebook" ⇒ ["gradebook","video"]', () => {
    expect(parseSheetSelection("video,gradebook")).toEqual(["gradebook", "video"]);
  });

  it("id lạ bị bỏ", () => {
    expect(parseSheetSelection("video,khong-co,perItem")).toEqual(["video", "perItem"]);
  });

  it('"xyz" ⇒ null', () => {
    expect(parseSheetSelection("xyz")).toBeNull();
  });

  it('"" ⇒ null', () => {
    expect(parseSheetSelection("")).toBeNull();
    expect(parseSheetSelection(" , ,")).toBeNull();
  });

  it("trùng bị gộp", () => {
    expect(parseSheetSelection("video,video,gradebook,video")).toEqual(["gradebook", "video"]);
  });

  it("giữ thứ tự EXPORT_SHEET_IDS", () => {
    expect(parseSheetSelection("perItem,quizQuestions,gradebook")).toEqual([
      "gradebook",
      "quizQuestions",
      "perItem",
    ]);
  });

  it("bỏ khoảng trắng quanh từng id", () => {
    expect(parseSheetSelection(" video , gradebook ")).toEqual(["gradebook", "video"]);
  });
});

describe("isExportSheetId", () => {
  it("nhận id hợp lệ", () => {
    expect(isExportSheetId("itemProgress")).toBe(true);
    expect(isExportSheetId("gradebook")).toBe(true);
  });

  it("loại id lạ và giá trị không phải chuỗi", () => {
    expect(isExportSheetId("xyz")).toBe(false);
    expect(isExportSheetId(null)).toBe(false);
    expect(isExportSheetId(1)).toBe(false);
  });
});

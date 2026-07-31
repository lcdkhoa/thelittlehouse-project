import { describe, expect, it } from "vitest";
import { csvEnum, csvString } from "./validation";

const status = csvEnum(["PENDING", "PAID", "CANCELED"] as const);

describe("csvEnum", () => {
  it("tách CSV thành mảng hợp lệ", () => {
    expect(status.parse("PENDING,PAID")).toEqual(["PENDING", "PAID"]);
  });

  it("một giá trị (URL cũ) vẫn ra mảng — tương thích ngược", () => {
    expect(status.parse("PAID")).toEqual(["PAID"]);
  });

  it("LỌC BỎ giá trị lạ thay vì throw (bookmark cũ không được ăn 400)", () => {
    expect(status.parse("DROP,PAID")).toEqual(["PAID"]);
  });

  it("toàn giá trị lạ → undefined, KHÔNG phải mảng rỗng", () => {
    expect(status.parse("DROP")).toBeUndefined();
  });

  it("chuỗi rỗng → undefined", () => {
    expect(status.parse("")).toBeUndefined();
  });

  it("thiếu hẳn param → undefined", () => {
    expect(status.parse(undefined)).toBeUndefined();
  });

  it("khoảng trắng thừa được cắt", () => {
    expect(status.parse(" PENDING , PAID ")).toEqual(["PENDING", "PAID"]);
  });

  it("không throw với kiểu dữ liệu lạ", () => {
    expect(status.parse(123)).toBeUndefined();
  });
});

describe("csvString", () => {
  const ids = csvString();

  it("giữ nguyên mọi chuỗi không rỗng", () => {
    expect(ids.parse("abc,def")).toEqual(["abc", "def"]);
  });

  it("bỏ phần tử rỗng", () => {
    expect(ids.parse("abc,,def")).toEqual(["abc", "def"]);
  });

  it("chuỗi rỗng → undefined", () => {
    expect(ids.parse("")).toBeUndefined();
  });
});

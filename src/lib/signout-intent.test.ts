import { beforeEach, describe, expect, it } from "vitest";
import {
  beginIntentionalSignOut,
  clearIntentionalSignOut,
  isIntentionalSignOut,
} from "./signout-intent";

beforeEach(() => {
  clearIntentionalSignOut();
});

describe("signout-intent", () => {
  it("mặc định là false — không có gì đang đăng xuất", () => {
    expect(isIntentionalSignOut()).toBe(false);
  });

  it("đánh dấu rồi đọc lại được", () => {
    beginIntentionalSignOut();
    expect(isIntentionalSignOut()).toBe(true);
  });

  it("xoá được cờ, nếu không thì sentinel bị tắt vĩnh viễn sau lần đăng xuất đầu", () => {
    beginIntentionalSignOut();
    clearIntentionalSignOut();
    expect(isIntentionalSignOut()).toBe(false);
  });

  it("đánh dấu hai lần rồi xoá một lần vẫn về false (cờ, không phải bộ đếm)", () => {
    beginIntentionalSignOut();
    beginIntentionalSignOut();
    clearIntentionalSignOut();
    expect(isIntentionalSignOut()).toBe(false);
  });
});

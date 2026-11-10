import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { guestUnlockCookieName, readGuestUnlockedIds, signGuest, verifyGuest } from "./guest-sign";

const cookieJar = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (cookieJar.has(name) ? { value: cookieJar.get(name)! } : undefined),
    set: (name: string, value: string) => cookieJar.set(name, value),
  }),
}));

describe("guest-sign (D-443)", () => {
  const ORIGINAL_SECRET = process.env.BETTER_AUTH_SECRET;

  beforeEach(() => {
    process.env.BETTER_AUTH_SECRET = "super-secret-better-auth-key-for-tests-12345";
    cookieJar.clear();
  });

  afterEach(() => {
    process.env.BETTER_AUTH_SECRET = ORIGINAL_SECRET;
  });

  describe("signGuest & verifyGuest", () => {
    it("ký và xác thực payload thành công", () => {
      const payload = { courseId: "c1", token: "tok1", ids: ["m1", "l1"] };
      const token = signGuest(payload, "unlock");
      expect(typeof token).toBe("string");
      expect(token).toContain(".");

      const verified = verifyGuest<typeof payload>(token, "unlock");
      expect(verified).toMatchObject(payload);
    });

    it("sửa 1 ký tự payload ⇒ verify trả null", () => {
      const token = signGuest({ foo: "bar" }, "test");
      const [payload, sig] = token.split(".");
      // Đổi ký tự đầu của payload
      const tamperedPayload = (payload[0] === "a" ? "b" : "a") + payload.slice(1);
      const tamperedToken = `${tamperedPayload}.${sig}`;

      expect(verifyGuest(tamperedToken, "test")).toBeNull();
    });

    it("sửa 1 ký tự signature ⇒ verify trả null", () => {
      const token = signGuest({ foo: "bar" }, "test");
      const [payload, sig] = token.split(".");
      const tamperedSig = (sig[0] === "a" ? "b" : "a") + sig.slice(1);
      const tamperedToken = `${payload}.${tamperedSig}`;

      expect(verifyGuest(tamperedToken, "test")).toBeNull();
    });

    it("sai purpose ⇒ verify trả null", () => {
      const token = signGuest({ courseId: "c1" }, "unlock");
      expect(verifyGuest(token, "quiz")).toBeNull();
      expect(verifyGuest(token, "other")).toBeNull();
    });

    it("hết hạn (ttlSec) ⇒ verify trả null", () => {
      vi.useFakeTimers();
      try {
        const now = 1700000000000;
        vi.setSystemTime(now);

        const token = signGuest({ examId: "e1" }, "quiz", 30); // 30s
        expect(verifyGuest(token, "quiz")).not.toBeNull();

        // 31s sau ⇒ hết hạn
        vi.setSystemTime(now + 31000);
        expect(verifyGuest(token, "quiz")).toBeNull();
      } finally {
        vi.useRealTimers();
      }
    });

    it("thiếu BETTER_AUTH_SECRET ⇒ signGuest ném lỗi, verifyGuest trả null", () => {
      delete process.env.BETTER_AUTH_SECRET;
      expect(() => signGuest({ a: 1 }, "unlock")).toThrow("BETTER_AUTH_SECRET");
      expect(verifyGuest("abc.def", "unlock")).toBeNull();
    });

    it("token null/undefined/không hợp lệ ⇒ verify trả null", () => {
      expect(verifyGuest(null, "unlock")).toBeNull();
      expect(verifyGuest(undefined, "unlock")).toBeNull();
      expect(verifyGuest("", "unlock")).toBeNull();
      expect(verifyGuest("not-a-token", "unlock")).toBeNull();
    });
  });

  describe("readGuestUnlockedIds", () => {
    it("trả về Set rỗng khi không có cookie", async () => {
      const res = await readGuestUnlockedIds("course-1", "valid-token");
      expect(res.size).toBe(0);
    });

    it("trả về Set rỗng khi token trong cookie không khớp token yêu cầu", async () => {
      const cookieValue = signGuest(
        { courseId: "course-1", token: "tok-A", ids: ["m1"] },
        "unlock",
      );
      cookieJar.set(guestUnlockCookieName("course-1"), cookieValue);

      const res = await readGuestUnlockedIds("course-1", "tok-B");
      expect(res.size).toBe(0);
    });

    it("trả về Set rỗng khi courseId trong cookie không khớp", async () => {
      const cookieValue = signGuest(
        { courseId: "other-course", token: "tok-A", ids: ["m1"] },
        "unlock",
      );
      cookieJar.set(guestUnlockCookieName("course-1"), cookieValue);

      const res = await readGuestUnlockedIds("course-1", "tok-A");
      expect(res.size).toBe(0);
    });

    it("trả về Set rỗng khi cookie bị sửa tay", async () => {
      const cookieValue = signGuest(
        { courseId: "course-1", token: "tok-A", ids: ["m1"] },
        "unlock",
      );
      cookieJar.set(guestUnlockCookieName("course-1"), cookieValue + "tampered");

      const res = await readGuestUnlockedIds("course-1", "tok-A");
      expect(res.size).toBe(0);
    });

    it("trả về Set danh sách ids khi cookie hợp lệ", async () => {
      const cookieValue = signGuest(
        { courseId: "course-1", token: "tok-A", ids: ["m1", "s1", "l1"] },
        "unlock",
      );
      cookieJar.set(guestUnlockCookieName("course-1"), cookieValue);

      const res = await readGuestUnlockedIds("course-1", "tok-A");
      expect([...res].sort()).toEqual(["l1", "m1", "s1"]);
    });
  });
});

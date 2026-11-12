import { describe, expect, it } from "vitest";
import { isFooterHidden } from "./visibility";

/** Chân trang hiện ở đâu (D-390). */

describe("isFooterHidden", () => {
  it("hides the footer on the student's lesson player", () => {
    // Owner chốt 2026-08-15: trang học bài là bề mặt tập trung, không nhét khối
    // liên kết marketing vào cuối.
    expect(isFooterHidden("/courses/toan-9/learn")).toBe(true);
    expect(isFooterHidden("/courses/toan-9/learn/lesson-1")).toBe(true);
  });

  it("keeps the footer on the course overview — that page is public marketing", () => {
    // `/courses/<slug>` chỉ khác `/learn` một đoạn; nhầm hai trang này là cách
    // dễ nhất để giấu chân trang khỏi đúng nơi nó có ích.
    expect(isFooterHidden("/courses/toan-9")).toBe(false);
    expect(isFooterHidden("/courses")).toBe(false);
  });

  it("does not mistake a slug that merely contains 'learn'", () => {
    expect(isFooterHidden("/courses/learn-english")).toBe(false);
    expect(isFooterHidden("/courses/learn-english/learn")).toBe(true);
  });

  it("hides it on the landing, which builds its own footer", () => {
    expect(isFooterHidden("/")).toBe(true);
  });

  it.each([
    "/login",
    "/signup",
    "/onboarding",
    "/onboarding/role",
    "/forgot-password",
    "/reset-password",
    "/verify-email",
    "/link-device",
  ])("hides it on the full-viewport auth shell route %s", (path) => {
    expect(isFooterHidden(path)).toBe(true);
  });

  it("does not swallow a different route that merely starts with an auth path", () => {
    // `startsWith` trần sẽ nuốt "/loginx"; ranh giới phải là "/" hoặc hết chuỗi.
    expect(isFooterHidden("/loginx")).toBe(false);
    expect(isFooterHidden("/verify")).toBe(false);
    expect(isFooterHidden("/verify/LH-7K3D-9QX2")).toBe(false);
  });

  it("hides on the teacher area (/teach and sub-routes)", () => {
    expect(isFooterHidden("/teach")).toBe(true);
    expect(isFooterHidden("/teach/classroom")).toBe(true);
  });

  it("hides on the admin area (/admin and sub-routes)", () => {
    expect(isFooterHidden("/admin")).toBe(true);
    expect(isFooterHidden("/admin/users")).toBe(true);
  });

  it("hides on landing routes (/teaching, /learning)", () => {
    expect(isFooterHidden("/teaching")).toBe(true);
    expect(isFooterHidden("/learning")).toBe(true);
  });

  it("SHOWS on routes that merely share a prefix with landing (/teachingx, /learning/x)", () => {
    expect(isFooterHidden("/teachingx")).toBe(false);
    expect(isFooterHidden("/learning/x")).toBe(false);
    expect(isFooterHidden("/adminx")).toBe(false);
  });

  it("SHOWS on /my-learning", () => {
    expect(isFooterHidden("/my-learning")).toBe(false);
    expect(isFooterHidden("/my-learning/notes")).toBe(false);
  });

  it.each([
    "/account",
    "/account/subscription",
    "/pricing",
    "/help",
    "/help/getStarted",
    "/my-learning",
    "/terms",
    "/privacy",
  ])("shows it on %s", (path) => {
    expect(isFooterHidden(path)).toBe(false);
  });
});

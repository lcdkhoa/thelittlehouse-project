import { describe, expect, it } from "vitest";
import { HEADER_HEIGHT, isHeaderHidden } from "./visibility";

/**
 * The global header overlay is shown on every route EXCEPT the signed-out
 * Landing ("/") and the course player ("/courses/<slug>/learn"), each of which
 * carries its own chrome. These tests pin the decision for each rule so the
 * header and the layout padding never drift apart.
 */
describe("isHeaderHidden", () => {
  it("hides on the exact root route", () => {
    expect(isHeaderHidden("/")).toBe(true);
  });

  it("hides on the course player (…/learn)", () => {
    expect(isHeaderHidden("/courses/algebra-101/learn")).toBe(true);
  });

  it("hides on a nested player path under …/learn/", () => {
    expect(isHeaderHidden("/courses/algebra-101/learn/module-3")).toBe(true);
  });

  it("SHOWS on the course list", () => {
    expect(isHeaderHidden("/courses")).toBe(false);
  });

  it("SHOWS on the public course overview (no /learn)", () => {
    expect(isHeaderHidden("/courses/algebra-101")).toBe(false);
  });

  it("SHOWS on a slug that merely starts with 'learn' but isn't the player segment", () => {
    // "learning" must not be mistaken for the "/learn" player segment.
    expect(isHeaderHidden("/courses/algebra-101/learning")).toBe(false);
  });

  it("hides on teacher area routes (/teach and sub-routes)", () => {
    expect(isHeaderHidden("/teach")).toBe(true);
    expect(isHeaderHidden("/teach/classroom")).toBe(true);
  });

  it("hides on learner area routes (/my-learning and sub-routes)", () => {
    expect(isHeaderHidden("/my-learning")).toBe(true);
    expect(isHeaderHidden("/my-learning/notes")).toBe(true);
  });

  it("hides on admin area routes (/admin and sub-routes)", () => {
    expect(isHeaderHidden("/admin")).toBe(true);
    expect(isHeaderHidden("/admin/users")).toBe(true);
  });

  it("hides on landing routes (/teaching, /learning)", () => {
    expect(isHeaderHidden("/teaching")).toBe(true);
    expect(isHeaderHidden("/learning")).toBe(true);
  });

  it("SHOWS on routes that merely share a prefix with landing, teach, or my-learning", () => {
    expect(isHeaderHidden("/teachingx")).toBe(false);
    expect(isHeaderHidden("/learning/x")).toBe(false);
    expect(isHeaderHidden("/teachers")).toBe(false);
    expect(isHeaderHidden("/my-learningx")).toBe(false);
    expect(isHeaderHidden("/adminx")).toBe(false);
    expect(isHeaderHidden("/courses")).toBe(false);
  });

  it("SHOWS on other app routes", () => {
    expect(isHeaderHidden("/account")).toBe(false);
    expect(isHeaderHidden("/learn")).toBe(false); // not under /courses/<slug>/
  });

  it("does not treat the root prefix loosely (only exact '/')", () => {
    expect(isHeaderHidden("/pricing")).toBe(false);
  });

  it.each([
    "/login",
    "/signup",
    "/onboarding",
    "/forgot-password",
    "/reset-password",
    "/verify-email",
    "/link-device",
  ])("hides on the auth route %s (AuthShell is full-viewport chrome)", (route) => {
    expect(isHeaderHidden(route)).toBe(true);
  });

  it("hides on a child of an auth route (/onboarding/role)", () => {
    expect(isHeaderHidden("/onboarding/role")).toBe(true);
  });

  it("SHOWS on a route that merely starts with an auth route's name", () => {
    // Prefix matching must respect the segment boundary, or a future
    // "/loginhelp" silently loses its header.
    expect(isHeaderHidden("/loginhelp")).toBe(false);
    expect(isHeaderHidden("/signup-terms")).toBe(false);
  });

  it("exposes the fixed overlay height", () => {
    expect(HEADER_HEIGHT).toBe(64);
  });
});

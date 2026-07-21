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

  it("hides on the material browser (…/home)", () => {
    expect(isHeaderHidden("/courses/algebra-101/home")).toBe(true);
  });

  it("SHOWS on a slug ending with a segment that merely starts with 'home'", () => {
    // "homework" must not be mistaken for the "/home" browser segment.
    expect(isHeaderHidden("/courses/algebra-101/homework")).toBe(false);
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

  it("SHOWS on other app routes", () => {
    expect(isHeaderHidden("/teach")).toBe(false);
    expect(isHeaderHidden("/account")).toBe(false);
    expect(isHeaderHidden("/learn")).toBe(false); // not under /courses/<slug>/
  });

  it("does not treat the root prefix loosely (only exact '/')", () => {
    expect(isHeaderHidden("/pricing")).toBe(false);
  });

  it("exposes the fixed overlay height", () => {
    expect(HEADER_HEIGHT).toBe(64);
  });
});

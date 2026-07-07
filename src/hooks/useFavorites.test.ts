import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { useFavorites } from "./useFavorites";

/**
 * useFavorites — localStorage-backed favorites with cross-instance sync via a
 * dispatched "storage" event. Runs in the jsdom (dom) project.
 */

beforeEach(() => {
  localStorage.clear();
});

describe("useFavorites", () => {
  it("starts empty when nothing is stored", () => {
    const { result } = renderHook(() => useFavorites("tools"));
    expect(result.current.favorites).toEqual([]);
    expect(result.current.isFavorite("x")).toBe(false);
  });

  it("loads existing favorites from localStorage", () => {
    localStorage.setItem("favoriteTools", JSON.stringify(["a", "b"]));
    const { result } = renderHook(() => useFavorites("tools"));
    expect(result.current.favorites).toEqual(["a", "b"]);
    expect(result.current.isFavorite("a")).toBe(true);
  });

  it("toggles an id on and off, persisting to localStorage", () => {
    const { result } = renderHook(() => useFavorites("blogs"));

    act(() => result.current.toggle("post1"));
    expect(result.current.favorites).toEqual(["post1"]);
    expect(JSON.parse(localStorage.getItem("favoriteBlogs")!)).toEqual(["post1"]);

    act(() => result.current.toggle("post1"));
    expect(result.current.favorites).toEqual([]);
  });

  it("uses a per-type storage key", () => {
    const { result } = renderHook(() => useFavorites("learning"));
    act(() => result.current.toggle("l1"));
    expect(localStorage.getItem("favoriteLearning")).not.toBeNull();
    expect(localStorage.getItem("favoriteTools")).toBeNull();
  });

  it("recovers to empty on corrupt stored JSON", () => {
    localStorage.setItem("favoriteTools", "{not json");
    const { result } = renderHook(() => useFavorites("tools"));
    expect(result.current.favorites).toEqual([]);
  });
});

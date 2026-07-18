import { describe, expect, it } from "vitest";
import { DEFAULT_CLIP, LANDING_COPY, greetingFor } from "./content";

/** Pure landing copy helpers: time-of-day greeting bands per locale. */

describe("greetingFor", () => {
  it.each([
    [6, "morning"],
    [11, "morning"],
    [12, "afternoon"],
    [17, "afternoon"],
    [18, "evening"],
    [21, "evening"],
    [22, "night"],
    [3, "night"],
  ])("hour %i maps to the %s band", (hour, band) => {
    expect(greetingFor(hour, "en")).toBe(
      LANDING_COPY.en.greeting[band as "morning" | "afternoon" | "evening" | "night"],
    );
  });

  it("resolves the Vietnamese greeting", () => {
    expect(greetingFor(8, "vi")).toBe("Chào buổi sáng.");
    expect(greetingFor(23, "vi")).toBe("Khuya rồi nhỉ?");
  });

  it("exposes a default mascot clip and both locale copy sets", () => {
    expect(DEFAULT_CLIP).toMatch(/\.webm$/);
    expect(LANDING_COPY.en.cta).toBe("Sign in");
    expect(LANDING_COPY.vi.cta).toBe("Đăng nhập");
  });
});

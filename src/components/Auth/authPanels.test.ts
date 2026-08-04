import { describe, expect, it } from "vitest";
import { en } from "@/i18n/messages/en";
import { vi as viMessages } from "@/i18n/messages/vi";
import { translate } from "@/i18n";
import { AUTH_PANELS, DEFAULT_AUTH_PANEL, type AuthPanelKey } from "./authPanels";

const KEYS = Object.keys(AUTH_PANELS) as AuthPanelKey[];

describe("AUTH_PANELS", () => {
  it("covers every auth route with a distinct clip", () => {
    const clips = KEYS.map((k) => AUTH_PANELS[k].clip);
    expect(new Set(clips).size).toBe(clips.length);
  });

  it("names clips under /clips so a dropped-in file is picked up with no code change", () => {
    for (const key of KEYS) {
      expect(AUTH_PANELS[key].clip).toMatch(/^\/clips\/[a-z-]+\.webm$/);
    }
  });

  it("has real strings in BOTH catalogs — a missing key renders the key itself", () => {
    for (const key of KEYS) {
      const { taglineKey, descriptionKey } = AUTH_PANELS[key];
      for (const messages of [viMessages, en]) {
        expect(translate(messages, taglineKey)).not.toBe(taglineKey);
        expect(translate(messages, descriptionKey)).not.toBe(descriptionKey);
      }
    }
  });

  it("has a default that is itself a known panel", () => {
    expect(AUTH_PANELS[DEFAULT_AUTH_PANEL]).toBeDefined();
  });
});

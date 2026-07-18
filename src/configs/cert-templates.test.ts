import { describe, expect, it } from "vitest";
import { CERT_TEMPLATES } from "./cert-templates";

/**
 * Built-in certificate template metadata. The draw logic lives elsewhere; here
 * we only guard the catalogue's shape (stable ids, i18n label keys, thumbs) that
 * the template picker relies on.
 */
describe("CERT_TEMPLATES", () => {
  it("ships the three built-in templates", () => {
    expect(CERT_TEMPLATES.map((t) => t.id)).toEqual(["classic", "modern", "elegant"]);
  });

  it("gives each template a unique id", () => {
    const ids = CERT_TEMPLATES.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("every template carries an i18n label key and a thumb asset", () => {
    for (const tpl of CERT_TEMPLATES) {
      expect(tpl.labelKey).toBe(`certs.template.${tpl.id}`);
      expect(tpl.thumb).toMatch(/^\/images\/certs\/.+\.svg$/);
    }
  });
});

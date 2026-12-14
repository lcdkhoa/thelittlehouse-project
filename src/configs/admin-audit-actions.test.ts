import { describe, expect, it } from "vitest";
import { ADMIN_AUDIT_ACTIONS, ADMIN_AUDIT_RESOURCES, actionLabelKey } from "./admin-audit-actions";
import { en } from "@/i18n/messages/en";
import { vi as viMessages } from "@/i18n/messages/vi";

describe("actionLabelKey", () => {
  it("lowercases and replaces dots/hyphens with underscores", () => {
    expect(actionLabelKey("cert.revoke")).toBe("cert_revoke");
    expect(actionLabelKey("cert.revoke.reject")).toBe("cert_revoke_reject");
    expect(actionLabelKey("order.auto-activate")).toBe("order_auto_activate");
    expect(actionLabelKey("DOWNLOAD")).toBe("download");
  });

  it("produces a key valid as a single t() segment for every canonical action", () => {
    for (const action of ADMIN_AUDIT_ACTIONS) {
      const key = actionLabelKey(action);
      // no dots or hyphens survive — otherwise t() would split the segment
      expect(key).not.toMatch(/[.-]/);
      expect(key).toBe(key.toLowerCase());
    }
  });

  it("keeps the action and resource lists free of duplicates", () => {
    expect(new Set(ADMIN_AUDIT_ACTIONS).size).toBe(ADMIN_AUDIT_ACTIONS.length);
    expect(new Set(ADMIN_AUDIT_RESOURCES).size).toBe(ADMIN_AUDIT_RESOURCES.length);
  });

  it("has a non-empty vi and en label for every ADMIN_AUDIT_ACTIONS entry", () => {
    const viLabels = viMessages.admin.audits.actionLabels as Record<string, string>;
    const enLabels = en.admin.audits.actionLabels as Record<string, string>;

    for (const action of ADMIN_AUDIT_ACTIONS) {
      const key = actionLabelKey(action);
      expect(typeof viLabels[key], `missing vi label for ${action} (${key})`).toBe("string");
      expect(viLabels[key]?.trim().length, `empty vi label for ${action} (${key})`).toBeGreaterThan(
        0,
      );
      expect(typeof enLabels[key], `missing en label for ${action} (${key})`).toBe("string");
      expect(enLabels[key]?.trim().length, `empty en label for ${action} (${key})`).toBeGreaterThan(
        0,
      );
    }
  });
});

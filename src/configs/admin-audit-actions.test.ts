import { describe, expect, it } from "vitest";
import {
  ADMIN_AUDIT_ACTIONS,
  ADMIN_AUDIT_RESOURCES,
  actionLabelKey,
} from "./admin-audit-actions";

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
});

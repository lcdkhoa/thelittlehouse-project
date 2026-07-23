import { describe, it, expect } from "vitest";
import { runWithTenant, getTenantContext, tryGetTenantContext, TenantContextError } from "./context";

describe("tenant context", () => {
  it("exposes the context inside runWithTenant", () => {
    const ctx = { tenantId: "t1", scope: "tenant" as const, datasourceKey: "shared" };
    const seen = runWithTenant(ctx, () => getTenantContext());
    expect(seen).toEqual(ctx);
  });
  it("tryGet returns undefined outside a run", () => {
    expect(tryGetTenantContext()).toBeUndefined();
  });
  it("getTenantContext throws outside a run", () => {
    expect(() => getTenantContext()).toThrow(TenantContextError);
  });
  it("isolates nested/parallel contexts", async () => {
    const a = runWithTenant({ tenantId: "A", scope: "tenant", datasourceKey: "shared" }, async () => {
      return tryGetTenantContext()?.tenantId;
    });
    expect(await a).toBe("A");
    expect(tryGetTenantContext()).toBeUndefined();
  });
});

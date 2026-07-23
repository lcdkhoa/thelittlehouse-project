import { describe, it, expect, vi } from "vitest";
import { tenantOperationHandler } from "./prisma-extension";
import { runWithTenant } from "./context";

describe("tenant extension operation handler", () => {
  it("injects tenantId then calls query with modified args", async () => {
    const query = vi.fn(async (a) => a);
    const out = await runWithTenant(
      { tenantId: "T1", scope: "tenant", datasourceKey: "shared" },
      () =>
        tenantOperationHandler({
          model: "Course",
          operation: "findMany",
          args: { where: { slug: "x" } },
          query,
        })
    );
    expect(query).toHaveBeenCalledWith({ where: { slug: "x", tenantId: "T1" } });
    expect(out).toEqual({ where: { slug: "x", tenantId: "T1" } });
  });

  it("fail-closed: scoped model with no context throws before query", async () => {
    const query = vi.fn();
    await expect(
      tenantOperationHandler({
        model: "Course",
        operation: "findMany",
        args: {},
        query,
      })
    ).rejects.toThrow();
    expect(query).not.toHaveBeenCalled();
  });
});

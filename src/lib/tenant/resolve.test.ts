import { describe, it, expect, vi } from "vitest";

// resolve.ts imports the raw `@/lib/prisma` client for getRequestTenant's DB
// lookup (not exercised by this file — see the brief: only the pure
// resolveTenantByHost is unit-tested). Mock it so importing the module
// doesn't require a real DATABASE_URL in the test environment.
vi.mock("@/lib/prisma", () => ({ prisma: { tenantDomain: { findUnique: vi.fn() } } }));

import { resolveTenantByHost } from "./resolve";

describe("resolveTenantByHost", () => {
  it("known host → its tenant + datasourceKey", async () => {
    const lookup = vi.fn(async (hostname: string) =>
      hostname === "acme.example.com" ? { tenantId: "acme", datasourceKey: "shared" } : null
    );
    const ctx = await resolveTenantByHost("acme.example.com", lookup);
    expect(ctx).toEqual({ tenantId: "acme", scope: "tenant", datasourceKey: "shared" });
    expect(lookup).toHaveBeenCalledWith("acme.example.com");
  });

  it("unknown host (lookup returns null) → root fallback", async () => {
    const lookup = vi.fn(async () => null);
    const ctx = await resolveTenantByHost("unknown.example.com", lookup);
    expect(ctx).toEqual({ tenantId: "root", scope: "tenant", datasourceKey: "shared" });
  });

  it("null host → root fallback, lookup NOT called", async () => {
    const lookup = vi.fn(async () => null);
    const ctx = await resolveTenantByHost(null, lookup);
    expect(ctx).toEqual({ tenantId: "root", scope: "tenant", datasourceKey: "shared" });
    expect(lookup).not.toHaveBeenCalled();
  });

  it("empty/undefined host → root fallback, lookup NOT called", async () => {
    const lookup = vi.fn(async () => null);
    expect(await resolveTenantByHost("", lookup)).toEqual({
      tenantId: "root",
      scope: "tenant",
      datasourceKey: "shared",
    });
    expect(await resolveTenantByHost(undefined, lookup)).toEqual({
      tenantId: "root",
      scope: "tenant",
      datasourceKey: "shared",
    });
    expect(lookup).not.toHaveBeenCalled();
  });

  it("normalizes uppercase host + strips port before calling lookup", async () => {
    const lookup = vi.fn(async (hostname: string) =>
      hostname === "acme.example.com" ? { tenantId: "acme", datasourceKey: "shared" } : null
    );
    const ctx = await resolveTenantByHost("ACME.Example.COM:3000", lookup);
    expect(lookup).toHaveBeenCalledWith("acme.example.com");
    expect(ctx).toEqual({ tenantId: "acme", scope: "tenant", datasourceKey: "shared" });
  });
});

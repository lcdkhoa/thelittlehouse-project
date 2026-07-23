import { describe, it, expect, vi, beforeEach } from "vitest";

const resolved = { tenantId: "root", scope: "tenant" as const, datasourceKey: "shared" };
vi.mock("./resolve", () => ({ getRequestTenant: vi.fn(async () => resolved) }));

import { getRequestTenant } from "./resolve";
import { getTenantContext } from "./context";
import { withTenant, runRequestTenant, runAsPlatform } from "./with-tenant";

beforeEach(() => vi.clearAllMocks());

describe("withTenant", () => {
  it("runs the handler inside the resolved tenant context", async () => {
    let seen: string | undefined;
    const handler = vi.fn(async () => {
      seen = getTenantContext().tenantId;
      return new Response("ok");
    });
    const wrapped = withTenant(handler);
    const res = await wrapped({} as never, {} as never);
    expect(seen).toBe("root");
    expect(await res.text()).toBe("ok");
    expect(getRequestTenant).toHaveBeenCalledOnce();
  });

  it("passes req and ctx through to the handler", async () => {
    const handler = vi.fn(async () => new Response("x"));
    const req = { url: "http://t/x" } as never;
    const routeCtx = { params: Promise.resolve({ id: "1" }) } as never;
    await withTenant(handler)(req, routeCtx);
    expect(handler).toHaveBeenCalledWith(req, routeCtx);
  });

  it("does NOT swallow handler errors (handler owns its try/catch)", async () => {
    const boom = new Error("boom");
    await expect(
      withTenant(async () => {
        throw boom;
      })({} as never, {} as never),
    ).rejects.toBe(boom);
  });
});

describe("runRequestTenant", () => {
  it("runs fn inside the resolved context and returns its value", async () => {
    const out = await runRequestTenant(async () => `t=${getTenantContext().tenantId}`);
    expect(out).toBe("t=root");
  });
});

describe("runAsPlatform", () => {
  it("runs fn under platform scope (filter-bypass)", async () => {
    const scope = await runAsPlatform(async () => getTenantContext().scope);
    expect(scope).toBe("platform");
  });
});

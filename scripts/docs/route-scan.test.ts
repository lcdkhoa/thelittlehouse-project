import { describe, expect, it } from "vitest";
import { listRouteHandlers } from "./route-files";
import { applyAnnotations, buildMatrix, scanRouteSource } from "./route-scan";
import type { GuardEntry } from "./types";

const TEST_CATALOG: readonly GuardEntry[] = [
  {
    name: "requireAuth",
    module: "@/lib/auth",
    kind: "gate",
    enforcesAuth: true,
    async: true,
    returns: "throws",
    meaning: "Requires auth",
  },
  {
    name: "requirePermission",
    module: "@/lib/auth",
    kind: "gate",
    enforcesAuth: "unless-read",
    async: true,
    returns: "throws",
    meaning: "Requires permission",
  },
  {
    name: "withFeature",
    module: "@/lib/with-feature",
    kind: "gate",
    enforcesAuth: false,
    async: false,
    returns: "throws",
    meaning: "Feature wrapper",
  },
  {
    name: "isCronAuthorized",
    module: "@/lib/cron/cron-auth",
    kind: "gate",
    enforcesAuth: true,
    async: false,
    returns: "boolean",
    meaning: "Cron secret",
  },
  {
    name: "handleUnlock",
    module: "@/lib/access-unlock",
    kind: "gate",
    enforcesAuth: true,
    async: true,
    returns: "response",
    meaning: "Unlock delegate",
  },
  {
    name: "getCourseViewAccess",
    module: "@/lib/course-access",
    kind: "check",
    async: true,
    meaning: "View access check",
  },
];

describe("scanRouteSource", () => {
  it("unconditional in try", () => {
    const src = `
      import { requireAuth } from "@/lib/auth";
      export async function GET(req: Request) {
        try {
          const u = await requireAuth(req);
          return Response.json(u);
        } catch (e) {
          return handleApiError(e, "GET /api/x");
        }
      }
    `;
    const [row] = scanRouteSource("src/app/api/x/route.ts", src, TEST_CATALOG);
    expect(row.auth).toBe("required");
    expect(row.gates).toHaveLength(1);
    expect(row.gates[0].name).toBe("requireAuth");
    expect(row.gates[0].unconditional).toBe(true);
  });

  it("swallowing try yields conditional", () => {
    const src = `
      import { requireAuth } from "@/lib/auth";
      export async function GET(req: Request) {
        try {
          await requireAuth(req);
        } catch {}
        return jsonOk({ ok: true });
      }
    `;
    const [row] = scanRouteSource("src/app/api/x/route.ts", src, TEST_CATALOG);
    expect(row.auth).toBe("conditional");
    expect(row.gates[0].unconditional).toBe(false);
  });

  it("partial catch throw yields conditional", () => {
    const src = `
      import { requireAuth } from "@/lib/auth";
      export async function GET(req: Request) {
        try {
          await requireAuth(req);
        } catch (e) {
          if (e instanceof TypeError) throw e;
        }
        return jsonOk({ ok: true });
      }
    `;
    const [row] = scanRouteSource("src/app/api/x/route.ts", src, TEST_CATALOG);
    expect(row.auth).toBe("conditional");
    expect(row.gates[0].unconditional).toBe(false);
  });

  it("catch with conditional non-error return before throw yields conditional (item 1)", () => {
    const src = `
      import { requireAuth } from "@/lib/auth";
      export async function GET(req: Request) {
        try {
          await requireAuth(req);
        } catch (e) {
          if (e instanceof Error) {
            return jsonOk({ leak: 1 });
          }
          throw e;
        }
      }
    `;
    const [row] = scanRouteSource("src/app/api/x/route.ts", src, TEST_CATALOG);
    expect(row.auth).toBe("conditional");
    expect(row.gates[0].unconditional).toBe(false);
  });

  it("catch with non-error return before throw yields conditional (item 1)", () => {
    const src = `
      import { requireAuth } from "@/lib/auth";
      export async function GET(req: Request) {
        try {
          await requireAuth(req);
        } catch (e) {
          return jsonOk();
          throw e;
        }
      }
    `;
    const [row] = scanRouteSource("src/app/api/x/route.ts", src, TEST_CATALOG);
    expect(row.auth).toBe("conditional");
    expect(row.gates[0].unconditional).toBe(false);
  });

  it("catch returning handleApiError still yields required (item 1)", () => {
    const src = `
      import { requireAuth } from "@/lib/auth";
      export async function GET(req: Request) {
        try {
          await requireAuth(req);
          return jsonOk({ ok: true });
        } catch (e) {
          return handleApiError(e, "x");
        }
      }
    `;
    const [row] = scanRouteSource("src/app/api/x/route.ts", src, TEST_CATALOG);
    expect(row.auth).toBe("required");
    expect(row.gates[0].unconditional).toBe(true);
  });

  it("unawaited async gate yields conditional", () => {
    const src = `
      import { requireAuth } from "@/lib/auth";
      export async function GET(req: Request) {
        requireAuth(req);
        return jsonOk({ ok: true });
      }
    `;
    const [row] = scanRouteSource("src/app/api/x/route.ts", src, TEST_CATALOG);
    expect(row.auth).toBe("conditional");
    expect(row.gates[0].unconditional).toBe(false);
  });

  it("void async gate yields conditional", () => {
    const src = `
      import { requireAuth } from "@/lib/auth";
      export async function GET(req: Request) {
        void requireAuth(req);
        return jsonOk({ ok: true });
      }
    `;
    const [row] = scanRouteSource("src/app/api/x/route.ts", src, TEST_CATALOG);
    expect(row.auth).toBe("conditional");
    expect(row.gates[0].unconditional).toBe(false);
  });

  it("returned async gate counts as awaited", () => {
    const src = `
      import { requireAuth } from "@/lib/auth";
      export async function GET(req: Request) {
        return requireAuth(req);
      }
    `;
    const [row] = scanRouteSource("src/app/api/x/route.ts", src, TEST_CATALOG);
    expect(row.auth).toBe("required");
    expect(row.gates[0].unconditional).toBe(true);
  });

  it("response-returning gate ignored (awaited without returning) yields conditional", () => {
    const src = `
      import { handleUnlock } from "@/lib/access-unlock";
      export async function POST(req: Request) {
        await handleUnlock(req, "module", "1");
        return jsonOk({ ok: true });
      }
    `;
    const [row] = scanRouteSource("src/app/api/modules/[id]/unlock/route.ts", src, TEST_CATALOG);
    expect(row.auth).toBe("conditional");
    expect(row.gates[0].unconditional).toBe(false);
  });

  it("response-returning gate returned directly yields required", () => {
    const src = `
      import { handleUnlock } from "@/lib/access-unlock";
      export async function POST(req: Request) {
        return handleUnlock(req, "module", "1");
      }
    `;
    const [row] = scanRouteSource("src/app/api/modules/[id]/unlock/route.ts", src, TEST_CATALOG);
    expect(row.auth).toBe("required");
    expect(row.gates[0].unconditional).toBe(true);
  });

  it("boolean gate not negated-and-returning yields conditional", () => {
    const src = `
      import { isCronAuthorized } from "@/lib/cron/cron-auth";
      export async function GET(req: Request) {
        if (isCronAuthorized(req)) console.log("ok");
        return jsonOk({ ok: true });
      }
    `;
    const [row] = scanRouteSource("src/app/api/cron/x/route.ts", src, TEST_CATALOG);
    expect(row.auth).toBe("conditional");
    expect(row.gates[0].unconditional).toBe(false);
  });

  it("double negation of boolean gate yields conditional", () => {
    const src = `
      import { isCronAuthorized } from "@/lib/cron/cron-auth";
      export async function GET(req: Request) {
        if (!!isCronAuthorized(req)) return jsonError(401, "x");
        return jsonOk({ ok: true });
      }
    `;
    const [row] = scanRouteSource("src/app/api/cron/x/route.ts", src, TEST_CATALOG);
    expect(row.auth).toBe("conditional");
    expect(row.gates[0].unconditional).toBe(false);
  });

  it("success return before gate yields conditional", () => {
    const src = `
      import { requireAuth } from "@/lib/auth";
      export async function GET(req: Request, x: boolean) {
        if (x) return jsonOk({ secret: 1 });
        await requireAuth(req);
        return jsonOk({ ok: true });
      }
    `;
    const [row] = scanRouteSource("src/app/api/x/route.ts", src, TEST_CATALOG);
    expect(row.auth).toBe("conditional");
    expect(row.gates[0].unconditional).toBe(false);
  });

  it("error return before gate keeps required", () => {
    const src = `
      import { requireAuth } from "@/lib/auth";
      export async function GET(req: Request, row: unknown) {
        if (!row) return jsonError(404, "x");
        await requireAuth(req);
        return jsonOk({ ok: true });
      }
    `;
    const [row] = scanRouteSource("src/app/api/x/route.ts", src, TEST_CATALOG);
    expect(row.auth).toBe("required");
    expect(row.gates[0].unconditional).toBe(true);
  });

  it("conditional in if", () => {
    const src = `
      import { requireAuth } from "@/lib/auth";
      export async function GET(req: Request) {
        if (Math.random() > 0.5) {
          await requireAuth(req);
        }
        return Response.json({});
      }
    `;
    const [row] = scanRouteSource("src/app/api/x/route.ts", src, TEST_CATALOG);
    expect(row.auth).toBe("conditional");
    expect(row.gates[0].unconditional).toBe(false);
  });

  it("unconditional in top-level if condition (isCronAuthorized)", () => {
    const src = `
      import { isCronAuthorized } from "@/lib/cron/cron-auth";
      export async function GET(req: Request) {
        if (!isCronAuthorized(req)) return new Response("unauth", { status: 401 });
        return Response.json({ ok: true });
      }
    `;
    const [row] = scanRouteSource("src/app/api/cron/x/route.ts", src, TEST_CATALOG);
    expect(row.auth).toBe("required");
    expect(row.gates[0].unconditional).toBe(true);
  });

  it("requirePermission update literal", () => {
    const src = `
      import { requirePermission } from "@/lib/auth";
      export async function PATCH(req: Request) {
        await requirePermission(req, "update", "course", { courseId: "1" });
        return Response.json({});
      }
    `;
    const [row] = scanRouteSource("src/app/api/courses/[id]/route.ts", src, TEST_CATALOG);
    expect(row.auth).toBe("required");
    expect(row.gates[0]).toMatchObject({
      name: "requirePermission",
      unconditional: true,
      action: "update",
      resource: "course",
      scope: ["courseId"],
    });
  });

  it("requirePermission read", () => {
    const src = `
      import { requirePermission } from "@/lib/auth";
      export async function GET(req: Request) {
        await requirePermission(req, "read", "course");
        return Response.json({});
      }
    `;
    const [row] = scanRouteSource("src/app/api/courses/route.ts", src, TEST_CATALOG);
    expect(row.auth).toBe("none detected");
    expect(row.authNote).toBe("read is public in requirePermission");
  });

  it("non-literal action does not enforce auth", () => {
    const src = `
      import { requirePermission } from "@/lib/auth";
      export async function POST(req: Request) {
        const action = "update";
        await requirePermission(req, action, "course");
        return Response.json({});
      }
    `;
    const [row] = scanRouteSource("src/app/api/courses/route.ts", src, TEST_CATALOG);
    expect(row.auth).toBe("none detected");
    expect(row.gates[0].action).toBeUndefined();
  });

  it("ternary of two non-read string literals enforces auth", () => {
    const src = `
      import { requirePermission } from "@/lib/auth";
      export async function POST(req: Request, cond: boolean) {
        await requirePermission(req, cond ? "delete" : "update", "course", { courseId: "1" });
        return Response.json({});
      }
    `;
    const [row] = scanRouteSource("src/app/api/attachments/bulk/route.ts", src, TEST_CATALOG);
    expect(row.auth).toBe("required");
    expect(row.gates[0].action).toBe("delete|update");
  });

  it("ternary with a read branch does not enforce auth", () => {
    const src = `
      import { requirePermission } from "@/lib/auth";
      export async function POST(req: Request, cond: boolean) {
        await requirePermission(req, cond ? "read" : "update", "course");
        return Response.json({});
      }
    `;
    const [row] = scanRouteSource("src/app/api/courses/route.ts", src, TEST_CATALOG);
    expect(row.auth).toBe("none detected");
    expect(row.gates[0].action).toBe("read|update");
  });

  it("ternary with a variable branch does not enforce auth", () => {
    const src = `
      import { requirePermission } from "@/lib/auth";
      export async function POST(req: Request, cond: boolean, x: string) {
        await requirePermission(req, cond ? "delete" : x, "course");
        return Response.json({});
      }
    `;
    const [row] = scanRouteSource("src/app/api/courses/route.ts", src, TEST_CATALOG);
    expect(row.auth).toBe("none detected");
    expect(row.gates[0].action).toBeUndefined();
  });

  it("checks never count toward auth", () => {
    const src = `
      import { getCourseViewAccess } from "@/lib/course-access";
      export async function GET() {
        await getCourseViewAccess("c1", null);
        return Response.json({});
      }
    `;
    const [row] = scanRouteSource("src/app/api/courses/[id]/route.ts", src, TEST_CATALOG);
    expect(row.auth).toBe("none detected");
    expect(row.checks).toHaveLength(1);
    expect(row.checks[0].name).toBe("getCourseViewAccess");
  });

  it("not imported from catalog module is ignored", () => {
    const src = `
      function requireAuth() {}
      export async function GET() {
        requireAuth();
        return Response.json({});
      }
    `;
    const [row] = scanRouteSource("src/app/api/x/route.ts", src, TEST_CATALOG);
    expect(row.auth).toBe("none detected");
    expect(row.gates).toHaveLength(0);
  });

  it("resolves aliased imports", () => {
    const src = `
      import { requireAuth as ra } from "@/lib/auth";
      export async function GET(req: Request) {
        await ra(req);
        return Response.json({});
      }
    `;
    const [row] = scanRouteSource("src/app/api/x/route.ts", src, TEST_CATALOG);
    expect(row.auth).toBe("required");
    expect(row.gates[0].name).toBe("requireAuth");
  });

  it("follows wrapper, try and local helper", () => {
    const src = `
      import { requireAuth } from "@/lib/auth";
      import { withFeature } from "@/lib/with-feature";
      async function guardIt(req: Request) {
        await requireAuth(req);
      }
      export const POST = withFeature("K", async (req: Request) => {
        try {
          await guardIt(req);
          return Response.json({});
        } catch (e) {
          return handleApiError(e, "POST /api/x");
        }
      });
    `;
    const [row] = scanRouteSource("src/app/api/x/route.ts", src, TEST_CATALOG);
    expect(row.auth).toBe("required");
    expect(row.gates.some((g) => g.name === "withFeature" && g.unconditional)).toBe(true);
    expect(row.gates.some((g) => g.name === "requireAuth" && g.unconditional)).toBe(true);
    const reqAuth = row.gates.find((g) => g.name === "requireAuth");
    expect(reqAuth?.via).toEqual(["guardIt"]);
  });

  it("unawaited async helper makes inner gate conditional", () => {
    const src = `
      import { requireAuth } from "@/lib/auth";
      async function guardIt(req: Request) {
        await requireAuth(req);
      }
      export async function GET(req: Request) {
        guardIt(req);
        return jsonOk({ ok: true });
      }
    `;
    const [row] = scanRouteSource("src/app/api/x/route.ts", src, TEST_CATALOG);
    expect(row.auth).toBe("conditional");
    expect(row.gates[0].unconditional).toBe(false);
  });

  it("helper returning error without caller using result makes boolean gate conditional", () => {
    const src = `
      import { isCronAuthorized } from "@/lib/cron/cron-auth";
      function guardCron(req: Request) {
        if (!isCronAuthorized(req)) return jsonError(401, "no");
        return null;
      }
      export async function GET(req: Request) {
        guardCron(req);
        return jsonOk({ ok: true });
      }
    `;
    const [row] = scanRouteSource("src/app/api/cron/x/route.ts", src, TEST_CATALOG);
    expect(row.auth).toBe("conditional");
    expect(row.gates[0].unconditional).toBe(false);
  });

  it("helper returning response used via return guard(req) is required", () => {
    const src = `
      import { isCronAuthorized } from "@/lib/cron/cron-auth";
      function guardCron(req: Request) {
        if (!isCronAuthorized(req)) return jsonError(401, "no");
        return jsonOk({ ok: true });
      }
      export async function GET(req: Request) {
        return guardCron(req);
      }
    `;
    const [row] = scanRouteSource("src/app/api/cron/x/route.ts", src, TEST_CATALOG);
    expect(row.auth).toBe("required");
    expect(row.gates[0].unconditional).toBe(true);
  });

  it("helper returning error checked via const r = await guard(req); if (r) return r is required", () => {
    const src = `
      import { isCronAuthorized } from "@/lib/cron/cron-auth";
      async function guardCron(req: Request) {
        if (!isCronAuthorized(req)) return jsonError(401, "no");
        return null;
      }
      export async function GET(req: Request) {
        const r = await guardCron(req);
        if (r) return r;
        return jsonOk({ ok: true });
      }
    `;
    const [row] = scanRouteSource("src/app/api/cron/x/route.ts", src, TEST_CATALOG);
    expect(row.auth).toBe("required");
    expect(row.gates[0].unconditional).toBe(true);
  });

  it("implicitly async helper returning async gate is required when awaited and conditional when unawaited (item 2)", () => {
    const awaitedSrc = `
      import { requireAuth } from "@/lib/auth";
      function guard(req: Request) {
        return requireAuth(req);
      }
      export async function GET(req: Request) {
        await guard(req);
        return jsonOk({ ok: true });
      }
    `;
    const unawaitedSrc = `
      import { requireAuth } from "@/lib/auth";
      function guard(req: Request) {
        return requireAuth(req);
      }
      export async function GET(req: Request) {
        guard(req);
        return jsonOk({ ok: true });
      }
    `;
    // Awaited: caller waits for the returned Promise, so auth rejection aborts the handler -> required
    const [awaitedRow] = scanRouteSource("src/app/api/x/route.ts", awaitedSrc, TEST_CATALOG);
    expect(awaitedRow.auth).toBe("required");
    expect(awaitedRow.gates[0].unconditional).toBe(true);

    // Unawaited: helper returns an async gate Promise that is dropped -> conditional
    const [unawaitedRow] = scanRouteSource("src/app/api/x/route.ts", unawaitedSrc, TEST_CATALOG);
    expect(unawaitedRow.auth).toBe("conditional");
    expect(unawaitedRow.gates[0].unconditional).toBe(false);
  });

  it("varIsCheckedAndExited rejects non-error exit (item 3)", () => {
    const nonErrorExitSrc = `
      import { isCronAuthorized } from "@/lib/cron/cron-auth";
      async function guardCron(req: Request) {
        if (!isCronAuthorized(req)) return jsonError(401, "no");
        return null;
      }
      export async function GET(req: Request) {
        const r = await guardCron(req);
        if (r) {
          return jsonOk({ secret: 1 });
        }
        return jsonOk({ ok: true });
      }
    `;
    expect(
      scanRouteSource("src/app/api/cron/x/route.ts", nonErrorExitSrc, TEST_CATALOG)[0].auth,
    ).toBe("conditional");
  });

  it("varIsCheckedAndExited rejects side effects between call and check (item 3)", () => {
    const sideEffectBetweenSrc = `
      import { isCronAuthorized } from "@/lib/cron/cron-auth";
      async function guardCron(req: Request) {
        if (!isCronAuthorized(req)) return jsonError(401, "no");
        return null;
      }
      export async function GET(req: Request) {
        const r = await guardCron(req);
        await doSideEffect();
        if (r) return r;
        return jsonOk({ ok: true });
      }
    `;
    expect(
      scanRouteSource("src/app/api/cron/x/route.ts", sideEffectBetweenSrc, TEST_CATALOG)[0].auth,
    ).toBe("conditional");
  });

  it("varIsCheckedAndExited rejects reassignment before check (item 3)", () => {
    const reassignedSrc = `
      import { isCronAuthorized } from "@/lib/cron/cron-auth";
      async function guardCron(req: Request) {
        if (!isCronAuthorized(req)) return jsonError(401, "no");
        return null;
      }
      export async function GET(req: Request) {
        let r = await guardCron(req);
        r = null;
        if (r) return r;
        return jsonOk({ ok: true });
      }
    `;
    expect(
      scanRouteSource("src/app/api/cron/x/route.ts", reassignedSrc, TEST_CATALOG)[0].auth,
    ).toBe("conditional");
  });

  it("varIsCheckedAndExited rejects reassignment inside the checked branch (item 3)", () => {
    const reassignedInBranchSrc = `
      import { isCronAuthorized } from "@/lib/cron/cron-auth";
      async function guardCron(req: Request) {
        if (!isCronAuthorized(req)) return jsonError(401, "no");
        return null;
      }
      export async function GET(req: Request) {
        let r = await guardCron(req);
        if (r) {
          r = jsonOk({ leak: 1 });
          return r;
        }
        return jsonOk({ ok: true });
      }
    `;
    expect(
      scanRouteSource("src/app/api/cron/x/route.ts", reassignedInBranchSrc, TEST_CATALOG)[0].auth,
    ).toBe("conditional");
  });

  it("varIsCheckedAndExited accepts immediate error exit (item 3)", () => {
    const errorExitSrc = `
      import { isCronAuthorized } from "@/lib/cron/cron-auth";
      async function guardCron(req: Request) {
        if (!isCronAuthorized(req)) return jsonError(401, "no");
        return null;
      }
      export async function GET(req: Request) {
        const r = await guardCron(req);
        if (r) return jsonError(401, "denied");
        return jsonOk({ ok: true });
      }
    `;
    expect(scanRouteSource("src/app/api/cron/x/route.ts", errorExitSrc, TEST_CATALOG)[0].auth).toBe(
      "required",
    );
  });

  it("concise-body arrow helper returning async gate is required when awaited and conditional when unawaited (item 4)", () => {
    const awaitedSrc = `
      import { requireAuth } from "@/lib/auth";
      const guard = (req: Request) => requireAuth(req);
      export async function GET(req: Request) {
        await guard(req);
        return jsonOk({ ok: true });
      }
    `;
    const unawaitedSrc = `
      import { requireAuth } from "@/lib/auth";
      const guard = (req: Request) => requireAuth(req);
      export async function GET(req: Request) {
        guard(req);
        return jsonOk({ ok: true });
      }
    `;
    const [awaitedRow] = scanRouteSource("src/app/api/x/route.ts", awaitedSrc, TEST_CATALOG);
    expect(awaitedRow.auth).toBe("required");
    expect(awaitedRow.gates[0].unconditional).toBe(true);

    const [unawaitedRow] = scanRouteSource("src/app/api/x/route.ts", unawaitedSrc, TEST_CATALOG);
    expect(unawaitedRow.auth).toBe("conditional");
    expect(unawaitedRow.gates[0].unconditional).toBe(false);
  });

  it("const r = await handleUnlock(...); return r; agrees with helper path as required (item 5)", () => {
    const directVarSrc = `
      import { handleUnlock } from "@/lib/access-unlock";
      export async function POST(req: Request) {
        const r = await handleUnlock(req, "module", "1");
        return r;
      }
    `;
    const helperVarSrc = `
      import { handleUnlock } from "@/lib/access-unlock";
      function unlock(req: Request) {
        return handleUnlock(req, "module", "1");
      }
      export async function POST(req: Request) {
        const r = await unlock(req);
        return r;
      }
    `;
    const [directRow] = scanRouteSource(
      "src/app/api/modules/[id]/unlock/route.ts",
      directVarSrc,
      TEST_CATALOG,
    );
    const [helperRow] = scanRouteSource(
      "src/app/api/modules/[id]/unlock/route.ts",
      helperVarSrc,
      TEST_CATALOG,
    );
    expect(directRow.auth).toBe("required");
    expect(directRow.gates[0].unconditional).toBe(true);
    expect(helperRow.auth).toBe("required");
    expect(helperRow.gates[0].unconditional).toBe(true);
  });

  it("negated async helper (concise and block) and negated return after handleUnlock yield conditional (review r1 #1)", () => {
    const conciseNegated = `
      import { requireAuth } from "@/lib/auth";
      const guard = (req: Request) => !requireAuth(req);
      export async function GET(req: Request) {
        await guard(req);
        return jsonOk({ secret: 1 });
      }
    `;
    const blockNegated = `
      import { requireAuth } from "@/lib/auth";
      function guard(req: Request) {
        return !requireAuth(req);
      }
      export async function GET(req: Request) {
        await guard(req);
        return jsonOk({ secret: 1 });
      }
    `;
    const unlockNegated = `
      import { handleUnlock } from "@/lib/access-unlock";
      export async function POST(req: Request) {
        const r = await handleUnlock(req, "module", "1");
        return !r;
      }
    `;

    expect(scanRouteSource("src/app/api/x/route.ts", conciseNegated, TEST_CATALOG)[0].auth).toBe(
      "conditional",
    );
    expect(scanRouteSource("src/app/api/x/route.ts", blockNegated, TEST_CATALOG)[0].auth).toBe(
      "conditional",
    );
    expect(
      scanRouteSource("src/app/api/modules/[id]/unlock/route.ts", unlockNegated, TEST_CATALOG)[0]
        .auth,
    ).toBe("conditional");
  });

  it("varIsCheckedAndExited rejects destructuring reassignment in checked branch (review r1 #2)", () => {
    const src = `
      import { isCronAuthorized } from "@/lib/cron/cron-auth";
      async function guard(req: Request) {
        if (!isCronAuthorized(req)) return jsonError(401, "no");
        return null;
      }
      export async function GET(req: Request) {
        let r = await guard(req);
        if (r) {
          [r] = [jsonOk({ secret: 1 })];
          return r;
        }
        return jsonOk({ ok: true });
      }
    `;
    expect(scanRouteSource("src/app/api/cron/x/route.ts", src, TEST_CATALOG)[0].auth).toBe(
      "conditional",
    );
  });

  it("varIsCheckedAndExited rejects for-of reassignment in checked branch (review r1 #2)", () => {
    const src = `
      import { isCronAuthorized } from "@/lib/cron/cron-auth";
      async function guard(req: Request) {
        if (!isCronAuthorized(req)) return jsonError(401, "no");
        return null;
      }
      export async function GET(req: Request) {
        let r = await guard(req);
        if (r) {
          for (r of [jsonOk({ s: 1 })]) {
          }
          return r;
        }
        return jsonOk({ ok: true });
      }
    `;
    expect(scanRouteSource("src/app/api/cron/x/route.ts", src, TEST_CATALOG)[0].auth).toBe(
      "conditional",
    );
  });

  it("varIsCheckedAndExited rejects shadowing declaration in checked branch (review r1 #2)", () => {
    const src = `
      import { isCronAuthorized } from "@/lib/cron/cron-auth";
      async function guard(req: Request) {
        if (!isCronAuthorized(req)) return jsonError(401, "no");
        return null;
      }
      export async function GET(req: Request) {
        const r = await guard(req);
        if (r) {
          const r = jsonOk({ secret: 1 });
          return r;
        }
        return jsonOk({ ok: true });
      }
    `;
    expect(scanRouteSource("src/app/api/cron/x/route.ts", src, TEST_CATALOG)[0].auth).toBe(
      "conditional",
    );
  });

  it("varIsCheckedAndExited rejects sibling declarator in same const statement (review r1 #2)", () => {
    const src = `
      import { isCronAuthorized } from "@/lib/cron/cron-auth";
      async function guard(req: Request) {
        if (!isCronAuthorized(req)) return jsonError(401, "no");
        return null;
      }
      export async function GET(req: Request) {
        const r = await guard(req), d = await deleteAll();
        if (r) return r;
        return jsonOk({ ok: true });
      }
    `;
    expect(scanRouteSource("src/app/api/cron/x/route.ts", src, TEST_CATALOG)[0].auth).toBe(
      "conditional",
    );
  });

  it("boolean gate exit requires error return and recognizes NextResponse 4xx/5xx (review r1 #3)", () => {
    const nonErrorDirect = `
      import { isCronAuthorized } from "@/lib/cron/cron-auth";
      export async function GET(req: Request) {
        if (!isCronAuthorized(req)) {
          return jsonOk({ secret: 1 });
        }
        return jsonOk({ ok: 1 });
      }
    `;
    const invertedHelper = `
      import { isCronAuthorized } from "@/lib/cron/cron-auth";
      async function guard(req: Request) {
        if (!isCronAuthorized(req)) return null;
        return jsonError(400, "x");
      }
      export async function GET(req: Request) {
        const r = await guard(req);
        if (r) return r;
        return jsonOk({ secret: 1 });
      }
    `;
    const nextResp401 = `
      import { isCronAuthorized } from "@/lib/cron/cron-auth";
      export async function GET(req: Request) {
        if (!isCronAuthorized(req)) {
          return new NextResponse("Unauthorized", { status: 401 });
        }
        return jsonOk({ ok: 1 });
      }
    `;
    const nextResp200 = `
      import { isCronAuthorized } from "@/lib/cron/cron-auth";
      export async function GET(req: Request) {
        if (!isCronAuthorized(req)) {
          return new NextResponse("ok", { status: 200 });
        }
        return jsonOk({ ok: 1 });
      }
    `;
    const nextRespDynamic = `
      import { isCronAuthorized } from "@/lib/cron/cron-auth";
      export async function GET(req: Request, code: number) {
        if (!isCronAuthorized(req)) {
          return new NextResponse("x", { status: code });
        }
        return jsonOk({ ok: 1 });
      }
    `;

    expect(
      scanRouteSource("src/app/api/cron/x/route.ts", nonErrorDirect, TEST_CATALOG)[0].auth,
    ).toBe("conditional");
    expect(
      scanRouteSource("src/app/api/cron/x/route.ts", invertedHelper, TEST_CATALOG)[0].auth,
    ).toBe("conditional");
    expect(scanRouteSource("src/app/api/cron/x/route.ts", nextResp401, TEST_CATALOG)[0].auth).toBe(
      "required",
    );
    expect(scanRouteSource("src/app/api/cron/x/route.ts", nextResp200, TEST_CATALOG)[0].auth).toBe(
      "conditional",
    );
    expect(
      scanRouteSource("src/app/api/cron/x/route.ts", nextRespDynamic, TEST_CATALOG)[0].auth,
    ).toBe("conditional");
  });

  it("const r = await handleUnlock(...); return jsonOk(...) yields conditional (review r1 #4)", () => {
    const src = `
      import { handleUnlock } from "@/lib/access-unlock";
      export async function POST(req: Request) {
        const r = await handleUnlock(req, "module", "1");
        return jsonOk({ secret: 1 });
      }
    `;
    expect(
      scanRouteSource("src/app/api/modules/[id]/unlock/route.ts", src, TEST_CATALOG)[0].auth,
    ).toBe("conditional");
  });

  it("unawaited outer->inner helper chain declared out of order yields conditional (review r1 #5)", () => {
    const src = `
      import { requireAuth } from "@/lib/auth";
      function outer(req: Request) {
        return inner(req);
      }
      function inner(req: Request) {
        return requireAuth(req);
      }
      export async function GET(req: Request) {
        outer(req);
        return jsonOk({ secret: 1 });
      }
    `;
    expect(scanRouteSource("src/app/api/x/route.ts", src, TEST_CATALOG)[0].auth).toBe(
      "conditional",
    );
  });

  it("varIsCheckedAndExited rejects compound assignment (??=) and ++ in checked branch (review r1 #6)", () => {
    const nullishAssignSrc = `
      import { isCronAuthorized } from "@/lib/cron/cron-auth";
      async function guard(req: Request) {
        if (!isCronAuthorized(req)) return jsonError(401, "no");
        return null;
      }
      export async function GET(req: Request) {
        let r = await guard(req);
        if (r) {
          r ??= jsonOk({ s: 1 });
          return r;
        }
        return jsonOk({ ok: true });
      }
    `;
    const incrementSrc = `
      import { isCronAuthorized } from "@/lib/cron/cron-auth";
      async function guard(req: Request) {
        if (!isCronAuthorized(req)) return jsonError(401, "no");
        return null;
      }
      export async function GET(req: Request) {
        let r: any = await guard(req);
        if (r) {
          r++;
          return r;
        }
        return jsonOk({ ok: true });
      }
    `;

    expect(
      scanRouteSource("src/app/api/cron/x/route.ts", nullishAssignSrc, TEST_CATALOG)[0].auth,
    ).toBe("conditional");
    expect(scanRouteSource("src/app/api/cron/x/route.ts", incrementSrc, TEST_CATALOG)[0].auth).toBe(
      "conditional",
    );
  });

  it("hasErrorStatusArg uses last status and rejects spread-after-status or computed keys (review r2 A)", () => {
    const spreadAfterSrc = `
      import { isCronAuthorized } from "@/lib/cron/cron-auth";
      export async function GET(req: Request, init: ResponseInit) {
        if (!isCronAuthorized(req)) {
          return NextResponse.json({ a: 1 }, { status: 401, ...init });
        }
        return jsonOk({ ok: 1 });
      }
    `;
    const computedKeySrc = `
      import { isCronAuthorized } from "@/lib/cron/cron-auth";
      export async function GET(req: Request) {
        if (!isCronAuthorized(req)) {
          return NextResponse.json({ a: 1 }, { status: 401, ["status"]: 200 });
        }
        return jsonOk({ ok: 1 });
      }
    `;
    const spreadBeforeSrc = `
      import { isCronAuthorized } from "@/lib/cron/cron-auth";
      export async function GET(req: Request, init: ResponseInit) {
        if (!isCronAuthorized(req)) {
          return NextResponse.json({ a: 1 }, { ...init, status: 401 });
        }
        return jsonOk({ ok: 1 });
      }
    `;

    expect(
      scanRouteSource("src/app/api/cron/x/route.ts", spreadAfterSrc, TEST_CATALOG)[0].auth,
    ).toBe("conditional");
    expect(
      scanRouteSource("src/app/api/cron/x/route.ts", computedKeySrc, TEST_CATALOG)[0].auth,
    ).toBe("conditional");
    expect(
      scanRouteSource("src/app/api/cron/x/route.ts", spreadBeforeSrc, TEST_CATALOG)[0].auth,
    ).toBe("required");
  });

  it("isErrorReturnExpr rejects non-literal NextResponse body (review r2 B)", () => {
    const dynamicBodyBeforeGateSrc = `
      import { requireAuth } from "@/lib/auth";
      export async function GET(req: Request, q: boolean) {
        if (q) return NextResponse.json(await loadSecrets(), { status: 404 });
        await requireAuth(req);
        return jsonOk({ s: 1 });
      }
    `;
    expect(
      scanRouteSource("src/app/api/x/route.ts", dynamicBodyBeforeGateSrc, TEST_CATALOG)[0].auth,
    ).toBe("conditional");
  });

  it("negated result in var-check does not pass handleUnlock or helper result (review r2 C)", () => {
    const directNegatedVarSrc = `
      import { handleUnlock } from "@/lib/access-unlock";
      export async function POST(req: Request) {
        const r = !(await handleUnlock(req, "module", "1"));
        if (r) return r;
        return jsonOk({ s: 1 });
      }
    `;
    const helperNegatedVarSrc = `
      import { handleUnlock } from "@/lib/access-unlock";
      async function guard(req: Request) {
        return handleUnlock(req, "module", "1");
      }
      export async function POST(req: Request) {
        const r = !(await guard(req));
        if (r) return r;
        return jsonOk({ s: 1 });
      }
    `;

    expect(
      scanRouteSource(
        "src/app/api/modules/[id]/unlock/route.ts",
        directNegatedVarSrc,
        TEST_CATALOG,
      )[0].auth,
    ).toBe("conditional");
    expect(
      scanRouteSource(
        "src/app/api/modules/[id]/unlock/route.ts",
        helperNegatedVarSrc,
        TEST_CATALOG,
      )[0].auth,
    ).toBe("conditional");
  });

  it("await !requireAuth(req) yields conditional (review r2 D)", () => {
    const src = `
      import { requireAuth } from "@/lib/auth";
      export async function GET(req: Request) {
        await !requireAuth(req);
        return jsonOk({ s: 1 });
      }
    `;
    expect(scanRouteSource("src/app/api/x/route.ts", src, TEST_CATALOG)[0].auth).toBe(
      "conditional",
    );
  });

  it("varIsCheckedAndExited rejects hoisted function declaration shadowing var (review r2 E)", () => {
    const src = `
      import { isCronAuthorized } from "@/lib/cron/cron-auth";
      async function guard(req: Request) {
        if (!isCronAuthorized(req)) return jsonError(401, "no");
        return null;
      }
      export async function GET(req: Request) {
        const r = await guard(req);
        if (r) {
          return r;
          function r() {
            return 1;
          }
        }
        return jsonOk({ ok: true });
      }
    `;
    expect(scanRouteSource("src/app/api/cron/x/route.ts", src, TEST_CATALOG)[0].auth).toBe(
      "conditional",
    );
  });

  it("return !handleUnlock(...) yields conditional (review r2 pin G)", () => {
    const src = `
      import { handleUnlock } from "@/lib/access-unlock";
      export async function POST(req: Request) {
        return !handleUnlock(req, "module", "1");
      }
    `;
    expect(
      scanRouteSource("src/app/api/modules/[id]/unlock/route.ts", src, TEST_CATALOG)[0].auth,
    ).toBe("conditional");
  });

  it("return !asyncHelper(req) yields conditional (review r2 pin H)", () => {
    const src = `
      import { requireAuth } from "@/lib/auth";
      async function guard(req: Request) {
        await requireAuth(req);
      }
      export async function GET(req: Request) {
        return !guard(req);
      }
    `;
    expect(scanRouteSource("src/app/api/x/route.ts", src, TEST_CATALOG)[0].auth).toBe(
      "conditional",
    );
  });

  it("return !syncHelper(req) with response/boolean exit yields conditional (review r2 pin I)", () => {
    const src = `
      import { isCronAuthorized } from "@/lib/cron/cron-auth";
      function guard(req: Request) {
        if (!isCronAuthorized(req)) return jsonError(401, "no");
        return jsonOk({ ok: true });
      }
      export async function GET(req: Request) {
        return !guard(req);
      }
    `;
    expect(scanRouteSource("src/app/api/cron/x/route.ts", src, TEST_CATALOG)[0].auth).toBe(
      "conditional",
    );
  });

  it.each([
    ["parenthesized", "(r) = jsonOk({ s: 1 });"],
    ["object shorthand", "({ r } = { r: jsonOk({ s: 1 }) });"],
    ["object renamed", "({ a: r } = { a: jsonOk({ s: 1 }) });"],
    ["object rest", "({ ...r } = { a: jsonOk({ s: 1 }) });"],
    ["array rest", "[...r] = [jsonOk({ s: 1 })];"],
    ["array default", "[r = jsonOk({ s: 1 })] = [];"],
  ])(
    "varIsCheckedAndExited rejects %s assignment in checked branch (review r2 pin J-O)",
    (_label, stmt) => {
      const src = `
      import { isCronAuthorized } from "@/lib/cron/cron-auth";
      async function guard(req: Request) {
        if (!isCronAuthorized(req)) return jsonError(401, "no");
        return null;
      }
      export async function GET(req: Request) {
        let r: any = await guard(req);
        if (r) {
          ${stmt}
          return r;
        }
        return jsonOk({ ok: true });
      }
    `;
      expect(scanRouteSource("src/app/api/cron/x/route.ts", src, TEST_CATALOG)[0].auth).toBe(
        "conditional",
      );
    },
  );

  it("varIsCheckedAndExited rejects destructuring const shadowing in checked branch (review r2 pin Q)", () => {
    const src = `
      import { isCronAuthorized } from "@/lib/cron/cron-auth";
      async function guard(req: Request) {
        if (!isCronAuthorized(req)) return jsonError(401, "no");
        return null;
      }
      export async function GET(req: Request) {
        const r = await guard(req);
        if (r) {
          const [r] = [jsonOk({ s: 1 })];
          return r;
        }
        return jsonOk({ ok: true });
      }
    `;
    expect(scanRouteSource("src/app/api/cron/x/route.ts", src, TEST_CATALOG)[0].auth).toBe(
      "conditional",
    );
  });

  it("varIsCheckedAndExited rejects for-in reassignment in checked branch (review r2 pin S)", () => {
    const src = `
      import { isCronAuthorized } from "@/lib/cron/cron-auth";
      async function guard(req: Request) {
        if (!isCronAuthorized(req)) return jsonError(401, "no");
        return null;
      }
      export async function GET(req: Request, obj: Record<string, unknown>) {
        let r: any = await guard(req);
        if (r) {
          for (r in obj) {
          }
          return r;
        }
        return jsonOk({ ok: true });
      }
    `;
    expect(scanRouteSource("src/app/api/cron/x/route.ts", src, TEST_CATALOG)[0].auth).toBe(
      "conditional",
    );
  });

  it("NextResponse.json with literal body and 401 status is required (review r2 positive)", () => {
    const src = `
      import { isCronAuthorized } from "@/lib/cron/cron-auth";
      export async function GET(req: Request) {
        if (!isCronAuthorized(req)) return NextResponse.json({ error: "x" }, { status: 401 });
        return jsonOk({ ok: true });
      }
    `;
    expect(scanRouteSource("src/app/api/cron/x/route.ts", src, TEST_CATALOG)[0].auth).toBe(
      "required",
    );
  });

  it("throw-only boolean-gate helper called without using result is required (review r2 positive)", () => {
    const src = `
      import { isCronAuthorized } from "@/lib/cron/cron-auth";
      function g(req: Request) {
        if (!isCronAuthorized(req)) throw new Error("x");
      }
      export async function GET(req: Request) {
        g(req);
        return jsonOk({ ok: true });
      }
    `;
    expect(scanRouteSource("src/app/api/cron/x/route.ts", src, TEST_CATALOG)[0].auth).toBe(
      "required",
    );
  });

  it("new Foo and NextResponse.redirect are not treated as error exits (review r2 nits)", () => {
    const newFooSrc = `
      import { isCronAuthorized } from "@/lib/cron/cron-auth";
      export async function GET(req: Request) {
        if (!isCronAuthorized(req)) return new Foo("x", { status: 401 });
        return jsonOk({ ok: true });
      }
    `;
    const redirectSrc = `
      import { isCronAuthorized } from "@/lib/cron/cron-auth";
      export async function GET(req: Request, u: string) {
        if (!isCronAuthorized(req)) return NextResponse.redirect(u, { status: 401 });
        return jsonOk({ ok: true });
      }
    `;

    expect(scanRouteSource("src/app/api/cron/x/route.ts", newFooSrc, TEST_CATALOG)[0].auth).toBe(
      "conditional",
    );
    expect(scanRouteSource("src/app/api/cron/x/route.ts", redirectSrc, TEST_CATALOG)[0].auth).toBe(
      "conditional",
    );
  });

  it("recursion terminates on mutually recursive helpers", () => {
    const src = `
      function a() { b(); }
      function b() { a(); }
      export async function GET() {
        a();
        return Response.json({});
      }
    `;
    const [row] = scanRouteSource("src/app/api/x/route.ts", src, TEST_CATALOG);
    expect(row.auth).toBe("none detected");
  });

  it("annotations override auth and authNote while preserving scannedAuth", () => {
    const src = `
      export async function GET() { return Response.json({ ok: true }); }
    `;
    const rows = scanRouteSource("src/app/api/health/route.ts", src, TEST_CATALOG);
    expect(rows[0].scannedAuth).toBe("none detected");
    const annotated = applyAnnotations(rows, [
      { path: "/api/health", method: "GET", kind: "public", reason: "health probe" },
    ]);
    expect(annotated[0].auth).toBe("public");
    expect(annotated[0].scannedAuth).toBe("none detected");
    expect(annotated[0].authNote).toBe("health probe");
  });

  it("detects searchParams direct use, via same-file helper, and no use", () => {
    const directSrc = `
      export async function GET(req: { nextUrl: URL }) {
        return Response.json(req.nextUrl.searchParams.get("q"));
      }
    `;
    const helperSrc = `
      function readFilter(req: { nextUrl: URL }) {
        return req.nextUrl.searchParams.get("q");
      }
      export async function GET(req: { nextUrl: URL }) {
        return Response.json(readFilter(req));
      }
    `;
    const noneSrc = `
      export async function GET() {
        return Response.json({ ok: true });
      }
    `;
    expect(
      scanRouteSource("src/app/api/a/route.ts", directSrc, TEST_CATALOG)[0].usesSearchParams,
    ).toBe(true);
    expect(
      scanRouteSource("src/app/api/b/route.ts", helperSrc, TEST_CATALOG)[0].usesSearchParams,
    ).toBe(true);
    expect(
      scanRouteSource("src/app/api/c/route.ts", noneSrc, TEST_CATALOG)[0].usesSearchParams,
    ).toBe(false);
  });
});

describe("error-body restrictions (#144 F1)", () => {
  const wrap = (earlyReturn: string) => `
    import { requireAuth } from "@/lib/auth";
    export async function GET(req: Request, q: boolean) {
      ${earlyReturn}
      await requireAuth(req);
      return jsonOk({ s: 1 });
    }
  `;

  it("rejects dynamic body in new Response / new NextResponse and accepts static string", () => {
    expect(
      scanRouteSource(
        "src/app/api/x/route.ts",
        wrap("if (q) return new Response(await loadSecrets(), { status: 404 });"),
        TEST_CATALOG,
      )[0].auth,
    ).toBe("conditional");

    expect(
      scanRouteSource(
        "src/app/api/x/route.ts",
        wrap("if (q) return new NextResponse(await loadSecrets(), { status: 404 });"),
        TEST_CATALOG,
      )[0].auth,
    ).toBe("conditional");

    expect(
      scanRouteSource(
        "src/app/api/x/route.ts",
        wrap('if (q) return new Response("Unauthorized", { status: 401 });'),
        TEST_CATALOG,
      )[0].auth,
    ).toBe("required");
  });

  it("rejects dynamic value in object-literal error body and accepts static literal", () => {
    expect(
      scanRouteSource(
        "src/app/api/x/route.ts",
        wrap("if (q) return NextResponse.json({ error: secret }, { status: 400 });"),
        TEST_CATALOG,
      )[0].auth,
    ).toBe("conditional");

    expect(
      scanRouteSource(
        "src/app/api/x/route.ts",
        wrap('if (q) return NextResponse.json({ error: "bad" }, { status: 400 });'),
        TEST_CATALOG,
      )[0].auth,
    ).toBe("required");
  });

  it("rejects dynamic value in nested object-literal error body and accepts static nested literal", () => {
    expect(
      scanRouteSource(
        "src/app/api/x/route.ts",
        wrap("if (q) return NextResponse.json({ error: { detail: secret } }, { status: 400 });"),
        TEST_CATALOG,
      )[0].auth,
    ).toBe("conditional");

    expect(
      scanRouteSource(
        "src/app/api/x/route.ts",
        wrap('if (q) return NextResponse.json({ error: { code: "x", n: 1 } }, { status: 400 });'),
        TEST_CATALOG,
      )[0].auth,
    ).toBe("required");
  });
});

describe("buildMatrix (real repo)", () => {
  it("produces one row per route handler", () => {
    const root = process.cwd();
    expect(buildMatrix(root).length).toBe(listRouteHandlers(root).length);
  });
});

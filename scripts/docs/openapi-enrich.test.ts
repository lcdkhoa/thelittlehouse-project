import { describe, expect, it } from "vitest";
import { enrichOpenApi, findDanglingRefs, type OpenApiDoc } from "./openapi-enrich";
import type { MatrixRow } from "./types";

describe("enrichOpenApi", () => {
  it("attaches x-lh-* metadata, sets none detected on unmatched ops, adds default error response, and does not mutate input", () => {
    const doc: OpenApiDoc = {
      openapi: "3.1.0",
      info: { title: "Test", version: "1.0.0" },
      paths: {
        "/courses": {
          get: { summary: "─── ═══ ───", description: "Existing info.", responses: {} },
          post: {
            summary: "─── Create course ═══",
            responses: { "201": { description: "Created" } },
          },
        },
      },
    };
    const snapshot = structuredClone(doc);

    const matrix: MatrixRow[] = [
      {
        file: "src/app/api/courses/route.ts",
        path: "/api/courses",
        method: "POST",
        exportForm: "function",
        auth: "required",
        gates: [
          {
            name: "requirePermission",
            kind: "gate",
            unconditional: true,
            action: "create",
            resource: "course",
          },
        ],
        checks: [{ name: "enforceRateLimit", kind: "check", unconditional: true }],
      },
    ];

    const enriched = enrichOpenApi(doc, matrix);
    expect(doc).toEqual(snapshot);

    expect(enriched["x-generated"]).toBe("npm run docs:api — do not edit");
    expect(enriched.servers).toEqual([{ url: "/api" }]);

    const postOp = enriched.paths["/courses"].post;
    expect(postOp["x-lh-auth"]).toBe("required");
    expect(postOp.summary).toBe("Create course");
    expect(postOp.description).toBe(
      "Auth: required. Gates: requirePermission. Checks: enforceRateLimit.",
    );
    expect(postOp["x-lh-gates"]).toEqual([
      { name: "requirePermission", unconditional: true, action: "create", resource: "course" },
    ]);
    expect(postOp["x-lh-checks"]).toEqual([{ name: "enforceRateLimit", unconditional: true }]);
    expect(postOp.responses.default).toBeDefined();
    expect(postOp.responses.default.content["application/json"].schema.required).toEqual([
      "success",
      "error",
    ]);

    const getOp = enriched.paths["/courses"].get;
    expect(getOp["x-lh-auth"]).toBe("none detected");
    expect("summary" in getOp).toBe(false);
    expect(getOp.description).toBe(
      "Auth: none detected. Gates: none. Checks: none.\n\nExisting info.",
    );
    expect(getOp["x-lh-gates"]).toEqual([]);
    expect(getOp["x-lh-checks"]).toEqual([]);
    expect(getOp.responses.default).toBeDefined();
  });
});

describe("findDanglingRefs", () => {
  it("detects missing component refs and returns empty array when all resolve", () => {
    const bad: OpenApiDoc = {
      openapi: "3.1.0",
      paths: {
        "/a": {
          get: {
            responses: {
              "200": {
                description: "ok",
                content: {
                  "application/json": { schema: { $ref: "#/components/schemas/Missing" } },
                },
              },
            },
          },
        },
      },
      components: { schemas: {} },
    };
    expect(findDanglingRefs(bad)).toEqual(["#/components/schemas/Missing"]);

    const good: OpenApiDoc = {
      openapi: "3.1.0",
      paths: {
        "/a": {
          get: {
            responses: {
              "200": {
                description: "ok",
                content: { "application/json": { schema: { $ref: "#/components/schemas/Ok" } } },
              },
            },
          },
        },
      },
      components: { schemas: { Ok: { type: "object" } } },
    };
    expect(findDanglingRefs(good)).toEqual([]);
  });
});

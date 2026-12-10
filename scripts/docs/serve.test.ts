import { describe, expect, it } from "vitest";
import path from "node:path";
import { resolveDocPath } from "./serve";

describe("resolveDocPath", () => {
  const root = path.resolve("docs/api");

  it("refuses path traversal", () => {
    expect(resolveDocPath(root, "/../.env.local")).toBeNull();
    expect(resolveDocPath(root, "/%2e%2e/package.json")).toBeNull();
    expect(resolveDocPath(root, "/..%2f..%2fpackage.json")).toBeNull();
    expect(resolveDocPath(root, "/erd/../../x")).toBeNull();
  });

  it("resolves /openapi.json inside root and / to viewer.html", () => {
    expect(resolveDocPath(root, "/openapi.json")).toBe(path.join(root, "openapi.json"));
    expect(resolveDocPath(root, "/")).toBe(path.join(root, "viewer.html"));
  });
});

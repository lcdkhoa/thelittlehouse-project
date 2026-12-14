import type { GuardCall, MatrixRow } from "./types";

export interface OpenApiOperation {
  responses?: Record<string, Record<string, unknown>>;
  requestBody?: unknown;
  [k: string]: unknown;
}

export interface OpenApiDoc {
  openapi: string;
  paths: Record<string, Record<string, OpenApiOperation>>;
  components?: Record<string, unknown>;
  [k: string]: unknown;
}

export const OPENAPI_TMP_DIR = ".docs-tmp/openapi";

const ERROR_ENVELOPE_RESPONSE = {
  description: "Error response envelope",
  content: {
    "application/json": {
      schema: {
        type: "object",
        required: ["success", "error"],
        properties: {
          success: { const: false },
          error: { type: "string" },
          details: {},
        },
      },
    },
  },
};

function compactGuardCall(c: GuardCall): Record<string, unknown> {
  const out: Record<string, unknown> = {
    name: c.name,
    unconditional: c.unconditional,
  };
  if (c.action !== undefined) out.action = c.action;
  if (c.resource !== undefined) out.resource = c.resource;
  if (c.scope !== undefined) out.scope = c.scope;
  if (c.via !== undefined) out.via = c.via;
  return out;
}

function cleanSummary(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const cleaned = raw.replace(/^[\s─═]+|[\s─═]+$/g, "").trim();
  return cleaned.length > 0 ? cleaned : undefined;
}

function buildAuthDescription(
  auth: string,
  authNote: string | undefined,
  gateNames: readonly string[],
  checkNames: readonly string[],
): string {
  const authPart = authNote ? `${auth} — ${authNote}` : auth;
  const gatesPart = gateNames.length > 0 ? gateNames.join(", ") : "none";
  const checksPart = checkNames.length > 0 ? checkNames.join(", ") : "none";
  return `Auth: ${authPart}. Gates: ${gatesPart}. Checks: ${checksPart}.`;
}

export function enrichOpenApi(doc: OpenApiDoc, matrix: readonly MatrixRow[]): OpenApiDoc {
  const copy = structuredClone(doc);
  const byKey = new Map<string, MatrixRow>();
  for (const row of matrix) {
    byKey.set(`${row.method.toLowerCase()} ${row.path}`, row);
  }

  copy["x-generated"] = "npm run docs:api — do not edit";
  copy["x-lh-limit"] =
    "Static, handler-body level analysis. Helpers imported from other modules are not followed. This is an inventory, not proof of authorization.";
  copy.servers = [{ url: "/api" }];

  const httpMethods = new Set(["get", "post", "put", "patch", "delete"]);

  for (const [pathKey, pathItem] of Object.entries(copy.paths ?? {})) {
    if (!pathItem || typeof pathItem !== "object") continue;
    const fullPath = pathKey.startsWith("/api") ? pathKey : `/api${pathKey}`;

    for (const [methodKey, op] of Object.entries(pathItem)) {
      if (!httpMethods.has(methodKey.toLowerCase()) || !op || typeof op !== "object") continue;

      const row = byKey.get(`${methodKey.toLowerCase()} ${fullPath}`);
      let authStr = "none detected";
      let authNote: string | undefined;
      let gateNames: string[] = [];
      let checkNames: string[] = [];

      if (row) {
        authStr = row.auth;
        authNote = row.authNote;
        gateNames = row.gates.map((g) => g.name);
        checkNames = row.checks.map((c) => c.name);
        op["x-lh-auth"] = row.auth;
        if (row.authNote !== undefined) {
          op["x-lh-auth-note"] = row.authNote;
        }
        op["x-lh-gates"] = row.gates.map(compactGuardCall);
        op["x-lh-checks"] = row.checks.map(compactGuardCall);
      } else {
        op["x-lh-auth"] = "none detected";
        op["x-lh-gates"] = [];
        op["x-lh-checks"] = [];
      }

      if ("summary" in op) {
        const cleanedSummary = cleanSummary(op.summary);
        if (cleanedSummary !== undefined) {
          op.summary = cleanedSummary;
        } else {
          delete op.summary;
        }
      }

      const authDesc = buildAuthDescription(authStr, authNote, gateNames, checkNames);
      const existingDesc = typeof op.description === "string" ? op.description.trim() : "";
      op.description = existingDesc ? `${authDesc}\n\n${existingDesc}` : authDesc;

      if (!op.responses || typeof op.responses !== "object") {
        op.responses = {};
      }
      if (!op.responses.default) {
        op.responses.default = structuredClone(ERROR_ENVELOPE_RESPONSE);
      }
    }
  }

  return copy;
}

function resolvePointer(root: unknown, pointer: string): boolean {
  if (!pointer.startsWith("#/")) return true; // external or non-local ref not checked here
  const parts = pointer
    .slice(2)
    .split("/")
    .map((p) => p.replace(/~1/g, "/").replace(/~0/g, "~"));
  let cur: unknown = root;
  for (const part of parts) {
    if (cur && typeof cur === "object" && part in (cur as Record<string, unknown>)) {
      cur = (cur as Record<string, unknown>)[part];
    } else {
      return false;
    }
  }
  return cur !== undefined;
}

export function findDanglingRefs(doc: OpenApiDoc): string[] {
  const dangling: string[] = [];
  const seen = new Set<string>();

  function walk(node: unknown): void {
    if (Array.isArray(node)) {
      for (const item of node) walk(item);
      return;
    }
    if (node && typeof node === "object") {
      const obj = node as Record<string, unknown>;
      if (typeof obj.$ref === "string") {
        if (!resolvePointer(doc, obj.$ref) && !seen.has(obj.$ref)) {
          seen.add(obj.$ref);
          dangling.push(obj.$ref);
        }
      }
      for (const val of Object.values(obj)) {
        walk(val);
      }
    }
  }

  walk(doc);
  return dangling.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

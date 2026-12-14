export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export const METHOD_ORDER: readonly HttpMethod[] = ["GET", "POST", "PUT", "PATCH", "DELETE"];

export interface RouteHandler {
  file: string; // repo-relative, forward slashes: "src/app/api/modules/[id]/route.ts"
  path: string; // "/api/modules/{id}"
  method: HttpMethod;
  exportForm: "function" | "const";
}

export type EnforcesAuth = true | false | "unless-read";

export interface GuardEntry {
  name: string; // exported function name
  module: string; // "@/lib/auth"
  kind: "gate" | "check";
  enforcesAuth?: EnforcesAuth; // required when kind === "gate"
  async: boolean; // true when function returns a Promise
  returns?: "throws" | "boolean" | "response"; // required when kind === "gate"
  meaning: string; // one English line for the README legend
}

export interface RouteAnnotation {
  path: string;
  method: HttpMethod;
  kind: "public" | "alternative";
  reason: string;
}

export interface GuardCall {
  name: string;
  kind: "gate" | "check";
  unconditional: boolean;
  action?: string;
  resource?: string;
  scope?: string[];
  via?: string[];
}

export type AuthStatus = "required" | "conditional" | "public" | "alternative" | "none detected";

export interface MatrixRow extends RouteHandler {
  auth: AuthStatus;
  scannedAuth: AuthStatus;
  authNote?: string;
  usesSearchParams?: boolean;
  gates: GuardCall[];
  checks: GuardCall[];
}

export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export const METHOD_ORDER: readonly HttpMethod[] = ["GET", "POST", "PUT", "PATCH", "DELETE"];

export interface RouteHandler {
  file: string; // repo-relative, forward slashes: "src/app/api/modules/[id]/route.ts"
  path: string; // "/api/modules/{id}"
  method: HttpMethod;
  exportForm: "function" | "const";
}

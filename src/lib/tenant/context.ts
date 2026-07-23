import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";

export type TenantScope = "tenant" | "platform";
export type TenantContext = { tenantId: string; scope: TenantScope; datasourceKey: string };

export class TenantContextError extends Error {
  constructor(message = "No tenant context in scope") {
    super(message);
    this.name = "TenantContextError";
  }
}

const storage = new AsyncLocalStorage<TenantContext>();

export function runWithTenant<T>(ctx: TenantContext, fn: () => T): T {
  return storage.run(ctx, fn);
}
export function tryGetTenantContext(): TenantContext | undefined {
  return storage.getStore();
}
export function getTenantContext(): TenantContext {
  const ctx = storage.getStore();
  if (!ctx) throw new TenantContextError();
  return ctx;
}

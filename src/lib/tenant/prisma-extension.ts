import "server-only";
import { Prisma } from "@prisma/client";
import { applyTenantScope } from "./apply-tenant-scope";
import { tryGetTenantContext } from "./context";

/**
 * tenantOperationHandler: the core of the tenant-isolation Prisma extension,
 * extracted as a standalone function so it is unit-testable without a real
 * Prisma client. Reads the ambient tenant context (ALS), asks
 * `applyTenantScope` to inject/validate tenantId into the query args, then
 * runs the query with the (possibly modified) args.
 */
export async function tenantOperationHandler({
  model,
  operation,
  args,
  query,
}: {
  model: string | undefined;
  operation: string;
  args: unknown;
  query: (a: unknown) => Promise<unknown>;
}) {
  return query(
    applyTenantScope({ model, operation, args, ctx: tryGetTenantContext() })
  );
}

export const tenantExtension = Prisma.defineExtension({
  name: "tenant-isolation",
  query: {
    $allModels: {
      $allOperations: ({ model, operation, args, query }) =>
        tenantOperationHandler({ model, operation, args, query }),
    },
  },
});

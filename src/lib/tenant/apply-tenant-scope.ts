import { TenantContext, TenantContextError } from "./context";
import { isScopedModel } from "./scoped-models";

const WHERE_BEARING_OPS = new Set([
  "findMany",
  "findFirst",
  "findFirstOrThrow",
  "findUnique",
  "findUniqueOrThrow",
  "count",
  "aggregate",
  "groupBy",
  "updateMany",
  "deleteMany",
  "updateManyAndReturn",
  "update",
  "delete",
]);

type ApplyTenantScopeInput = {
  model: string | undefined;
  operation: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  args: any;
  ctx: TenantContext | undefined;
};

/**
 * applyTenantScope: pure core that injects `tenantId` into a Prisma query's
 * args based on model + operation, or throws when a scoped model is queried
 * with no tenant context (fail-closed). See docs/superpowers/specs (P1b) for
 * the full rule table this implements.
 *
 * - Non-scoped model (or undefined model) → args returned unchanged (same reference).
 * - Scoped model + no ctx → throws TenantContextError.
 * - Scoped model + platform scope → args returned unchanged (same reference, super-admin bypass).
 * - Scoped model + tenant scope → returns a shallow-cloned args with tenantId merged
 *   into where/data/create as appropriate for the operation.
 */
export function applyTenantScope({
  model,
  operation,
  args,
  ctx,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
}: ApplyTenantScopeInput): any {
  if (model === undefined || !isScopedModel(model)) {
    return args;
  }

  if (ctx === undefined) {
    throw new TenantContextError();
  }

  if (ctx.scope === "platform") {
    return args;
  }

  const tenantId = ctx.tenantId;

  if (operation === "upsert") {
    return {
      ...args,
      where: { ...(args?.where ?? {}), tenantId },
      create: { ...(args?.create ?? {}), tenantId },
    };
  }

  if (WHERE_BEARING_OPS.has(operation)) {
    return {
      ...args,
      where: { ...(args?.where ?? {}), tenantId },
    };
  }

  if (operation === "create") {
    return {
      ...args,
      data: { ...(args?.data ?? {}), tenantId },
    };
  }

  if (operation === "createMany" || operation === "createManyAndReturn") {
    return {
      ...args,
      data: (args?.data ?? []).map(
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (item: any) => ({ ...item, tenantId })
      ),
    };
  }

  // Unknown/other operation on a scoped model: defensively inject into
  // whichever of where/data is present.
  const result = { ...args };
  if (args?.where !== undefined) {
    result.where = { ...args.where, tenantId };
  }
  if (args?.data !== undefined) {
    result.data = { ...args.data, tenantId };
  }
  return result;
}

import { vi } from "vitest";

/**
 * A lazily-built mock Prisma client. Any access like `prisma.course.findMany`
 * returns a `vi.fn()` created on first touch and cached, so tests can do:
 *
 *   import { prismaMock, resetPrismaMock } from "../../../../test/prisma-mock";
 *   vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
 *   beforeEach(resetPrismaMock);
 *   ...
 *   prismaMock.course.findMany.mockResolvedValue([{ id: "c1" }]);
 *
 * `$transaction` is special-cased: called with an array it resolves them all;
 * called with a callback it invokes the callback with the mock client (the
 * interactive-transaction pattern used in the payment/IPN routes).
 */

type Fn = ReturnType<typeof vi.fn>;

// Flat registry of every mock fn we hand out, so reset can clear them all.
const allFns: Fn[] = [];

function trackedFn(): Fn {
  const fn = vi.fn();
  allFns.push(fn);
  return fn;
}

function makeModel() {
  const methods = new Map<string, Fn>();
  return new Proxy(
    {},
    {
      get(_t, prop: string) {
        if (!methods.has(prop)) methods.set(prop, trackedFn());
        return methods.get(prop);
      },
    },
  );
}

const txn = vi.fn(async (arg: unknown) => {
  if (typeof arg === "function") return (arg as (c: unknown) => unknown)(prismaMock);
  if (Array.isArray(arg)) return Promise.all(arg);
  return undefined;
});
allFns.push(txn);

const models = new Map<string, object>();

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const prismaMock: any = new Proxy(
  {},
  {
    get(_t, prop: string) {
      if (prop === "$transaction") return txn;
      // getTenantDb() builds the tenant-scoped client via `prisma.$extends(...)`
      // (src/lib/tenant/db.ts). Under the mock, extending is a no-op that yields
      // the same mock client, so tenant-routed code (getTenantDb()) and any
      // remaining raw-prisma code share one mock — no per-test wiring needed.
      if (prop === "$extends") return () => prismaMock;
      if (!models.has(prop)) models.set(prop, makeModel());
      return models.get(prop);
    },
  },
);

/** Clear all recorded calls and implementations between tests. */
export function resetPrismaMock() {
  for (const fn of allFns) fn.mockReset();
  // Re-arm $transaction's default pass-through behaviour after reset.
  txn.mockImplementation(async (arg: unknown) => {
    if (typeof arg === "function") return (arg as (c: unknown) => unknown)(prismaMock);
    if (Array.isArray(arg)) return Promise.all(arg);
    return undefined;
  });
}

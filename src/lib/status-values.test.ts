import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  CERT_REVOCATION_STATUSES,
  DEVICE_LOGIN_STATUSES,
  DISCOUNT_KINDS,
  DISCOUNT_TYPES,
  ORDER_STATUSES,
  SUBSCRIPTION_EVENT_TYPES,
} from "@/lib/status-values";

type ParsedConstraint = {
  table: string;
  name: string;
  column: string;
  values: string[];
};

const MIGRATION_PATH = path.join(
  process.cwd(),
  "prisma/migrations/20261118120000_status_check_constraints/migration.sql",
);

const CONSTRAINT_RE =
  /ALTER TABLE "littlehouse"\."([^"]+)" ADD CONSTRAINT "([^"]+)" CHECK \("([^"]+)" IN \(([^)]*)\)\);/g;

const EXPECTED = [
  {
    name: "orders_status_check",
    table: "orders",
    column: "status",
    values: ORDER_STATUSES,
  },
  {
    name: "discounts_kind_check",
    table: "discounts",
    column: "kind",
    values: DISCOUNT_KINDS,
  },
  {
    name: "discounts_type_check",
    table: "discounts",
    column: "type",
    values: DISCOUNT_TYPES,
  },
  {
    name: "subscription_events_type_check",
    table: "subscription_events",
    column: "type",
    values: SUBSCRIPTION_EVENT_TYPES,
  },
  {
    name: "cert_revocation_requests_status_check",
    table: "cert_revocation_requests",
    column: "status",
    values: CERT_REVOCATION_STATUSES,
  },
  {
    name: "device_login_requests_status_check",
    table: "device_login_requests",
    column: "status",
    values: DEVICE_LOGIN_STATUSES,
  },
] as const;

function parseConstraints(sql: string): ParsedConstraint[] {
  const constraints: ParsedConstraint[] = [];

  for (const match of sql.matchAll(CONSTRAINT_RE)) {
    const [, table, name, column, list] = match;
    if (!table || !name || !column || list === undefined) {
      throw new Error(`Malformed status CHECK constraint: ${match[0]}`);
    }

    constraints.push({
      table,
      name,
      column,
      values: [...list.matchAll(/'([^']*)'/g)].map((value) => value[1] ?? ""),
    });
  }

  return constraints;
}

const constraints = parseConstraints(fs.readFileSync(MIGRATION_PATH, "utf8"));

describe("status CHECK constraints", () => {
  it("has exactly the six expected constraint names", () => {
    expect(constraints).toHaveLength(EXPECTED.length);
    expect(new Set(constraints.map((constraint) => constraint.name))).toEqual(
      new Set(EXPECTED.map((constraint) => constraint.name)),
    );
  });

  for (const expected of EXPECTED) {
    it(`${expected.name} matches ${expected.table}.${expected.column}`, () => {
      const constraint = constraints.find((item) => item.name === expected.name);
      if (!constraint) {
        throw new Error(`Missing constraint: ${expected.name}`);
      }

      expect(constraint.table).toBe(expected.table);
      expect(constraint.column).toBe(expected.column);
      expect([...constraint.values].sort()).toEqual([...expected.values].sort());
    });
  }
});

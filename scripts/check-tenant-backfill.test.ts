import { describe, it, expect } from "vitest";
import { SCOPED_TABLES, summarize } from "./check-tenant-backfill";

describe("check-tenant-backfill", () => {
  it("lists all 34 scoped tables", () => {
    expect(SCOPED_TABLES).toHaveLength(34);
    expect(SCOPED_TABLES).toContain("users");
    expect(SCOPED_TABLES).toContain("live_sessions");
    expect(SCOPED_TABLES).not.toContain("orders"); // global
  });

  it("passes when no table has null tenant_id", () => {
    const rows = SCOPED_TABLES.map((table) => ({ table, nullCount: 0 }));
    expect(summarize(rows)).toEqual({ ok: true, offenders: [] });
  });

  it("fails and names offenders when a table has null tenant_id rows", () => {
    const rows = [
      { table: "courses", nullCount: 3 },
      { table: "users", nullCount: 0 },
    ];
    expect(summarize(rows)).toEqual({ ok: false, offenders: ["courses"] });
  });
});

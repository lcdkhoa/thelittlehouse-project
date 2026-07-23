import { describe, it, expect } from "vitest";
import { applyTenantScope } from "./apply-tenant-scope";
import { TenantContextError } from "./context";

const t = { tenantId: "T1", scope: "tenant" as const, datasourceKey: "shared" };
const p = { tenantId: "T1", scope: "platform" as const, datasourceKey: "shared" };

const WHERE_BEARING_OPS = [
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
];

describe("applyTenantScope", () => {
  describe("passthrough (non-scoped / no injection needed)", () => {
    it("passes through a non-scoped model untouched (same reference)", () => {
      const args = { where: { id: "o1" } };
      const out = applyTenantScope({
        model: "Order",
        operation: "findMany",
        args,
        ctx: t,
      });
      expect(out).toBe(args);
    });

    it("passes through when model is undefined (same reference)", () => {
      const args = { where: { id: "o1" } };
      const out = applyTenantScope({
        model: undefined,
        operation: "findMany",
        args,
        ctx: t,
      });
      expect(out).toBe(args);
    });

    it("platform scope bypasses filtering (same reference)", () => {
      const args = { where: { id: "c1" } };
      const out = applyTenantScope({
        model: "Course",
        operation: "findMany",
        args,
        ctx: p,
      });
      expect(out).toBe(args);
    });

    it("platform scope bypasses filtering even for create", () => {
      const args = { data: { slug: "x" } };
      const out = applyTenantScope({
        model: "Course",
        operation: "create",
        args,
        ctx: p,
      });
      expect(out).toBe(args);
    });
  });

  describe("fail-closed", () => {
    it("throws TenantContextError on a scoped model with no context", () => {
      expect(() =>
        applyTenantScope({
          model: "Course",
          operation: "findMany",
          args: {},
          ctx: undefined,
        })
      ).toThrow(TenantContextError);
    });

    it("does not throw for a non-scoped model with no context", () => {
      const args = { where: { id: "o1" } };
      expect(() =>
        applyTenantScope({
          model: "Order",
          operation: "findMany",
          args,
          ctx: undefined,
        })
      ).not.toThrow();
    });
  });

  describe("where-bearing ops inject tenantId into where", () => {
    it.each(WHERE_BEARING_OPS)("injects tenantId for %s", (operation) => {
      const args = { where: { id: "c1" } };
      const out = applyTenantScope({ model: "Course", operation, args, ctx: t });
      expect(out.where).toEqual({ id: "c1", tenantId: "T1" });
    });

    it("injects tenantId into findMany where alongside existing filters", () => {
      const out = applyTenantScope({
        model: "Course",
        operation: "findMany",
        args: { where: { slug: "x" } },
        ctx: t,
      });
      expect(out.where).toEqual({ slug: "x", tenantId: "T1" });
    });

    it("injects tenantId into findUnique where (extendedWhereUnique)", () => {
      const out = applyTenantScope({
        model: "Course",
        operation: "findUnique",
        args: { where: { id: "c1" } },
        ctx: t,
      });
      expect(out.where).toEqual({ id: "c1", tenantId: "T1" });
    });

    it("handles a missing where by creating one", () => {
      const out = applyTenantScope({
        model: "Course",
        operation: "findMany",
        args: {},
        ctx: t,
      });
      expect(out.where).toEqual({ tenantId: "T1" });
    });

    it("does not mutate the original args object or its where", () => {
      const originalWhere = { slug: "x" };
      const args = { where: originalWhere };
      applyTenantScope({ model: "Course", operation: "findMany", args, ctx: t });
      expect(args.where).toBe(originalWhere);
      expect(originalWhere).toEqual({ slug: "x" });
    });

    it("returns a new args object (not the same reference) on injection", () => {
      const args = { where: { slug: "x" } };
      const out = applyTenantScope({ model: "Course", operation: "findMany", args, ctx: t });
      expect(out).not.toBe(args);
    });
  });

  describe("create", () => {
    it("injects tenantId into create data", () => {
      const out = applyTenantScope({
        model: "Course",
        operation: "create",
        args: { data: { slug: "x" } },
        ctx: t,
      });
      expect(out.data).toEqual({ slug: "x", tenantId: "T1" });
    });

    it("handles a missing data by creating one", () => {
      const out = applyTenantScope({
        model: "Course",
        operation: "create",
        args: {},
        ctx: t,
      });
      expect(out.data).toEqual({ tenantId: "T1" });
    });

    it("does not mutate the original args or its data", () => {
      const originalData = { slug: "x" };
      const args = { data: originalData };
      applyTenantScope({ model: "Course", operation: "create", args, ctx: t });
      expect(args.data).toBe(originalData);
      expect(originalData).toEqual({ slug: "x" });
    });
  });

  describe("createMany / createManyAndReturn", () => {
    it("injects tenantId into each createMany element", () => {
      const out = applyTenantScope({
        model: "Course",
        operation: "createMany",
        args: { data: [{ slug: "a" }, { slug: "b" }] },
        ctx: t,
      });
      expect(out.data).toEqual([
        { slug: "a", tenantId: "T1" },
        { slug: "b", tenantId: "T1" },
      ]);
    });

    it("injects tenantId into each createManyAndReturn element", () => {
      const out = applyTenantScope({
        model: "Course",
        operation: "createManyAndReturn",
        args: { data: [{ slug: "a" }, { slug: "b" }] },
        ctx: t,
      });
      expect(out.data).toEqual([
        { slug: "a", tenantId: "T1" },
        { slug: "b", tenantId: "T1" },
      ]);
    });

    it("does not mutate the original createMany data array or its elements", () => {
      const el1 = { slug: "a" };
      const el2 = { slug: "b" };
      const args = { data: [el1, el2] };
      applyTenantScope({ model: "Course", operation: "createMany", args, ctx: t });
      expect(args.data[0]).toBe(el1);
      expect(el1).toEqual({ slug: "a" });
      expect(args.data[1]).toBe(el2);
      expect(el2).toEqual({ slug: "b" });
    });
  });

  describe("upsert", () => {
    it("injects tenantId into both where and create data", () => {
      const out = applyTenantScope({
        model: "Course",
        operation: "upsert",
        args: {
          where: { id: "c1" },
          create: { slug: "x" },
          update: { slug: "y" },
        },
        ctx: t,
      });
      expect(out.where).toEqual({ id: "c1", tenantId: "T1" });
      expect(out.create).toEqual({ slug: "x", tenantId: "T1" });
    });

    it("does not inject tenantId into update data for upsert", () => {
      const out = applyTenantScope({
        model: "Course",
        operation: "upsert",
        args: {
          where: { id: "c1" },
          create: { slug: "x" },
          update: { slug: "y" },
        },
        ctx: t,
      });
      expect(out.update).toEqual({ slug: "y" });
    });

    it("does not mutate the original upsert args", () => {
      const originalWhere = { id: "c1" };
      const originalCreate = { slug: "x" };
      const args = { where: originalWhere, create: originalCreate, update: { slug: "y" } };
      applyTenantScope({ model: "Course", operation: "upsert", args, ctx: t });
      expect(args.where).toBe(originalWhere);
      expect(args.create).toBe(originalCreate);
      expect(originalWhere).toEqual({ id: "c1" });
      expect(originalCreate).toEqual({ slug: "x" });
    });
  });

  describe("unknown/other operation on a scoped model (defensive default)", () => {
    it("injects into where when args.where exists", () => {
      const out = applyTenantScope({
        model: "Course",
        operation: "someFutureOp",
        args: { where: { id: "c1" } },
        ctx: t,
      });
      expect(out.where).toEqual({ id: "c1", tenantId: "T1" });
    });

    it("injects into data when args.data exists", () => {
      const out = applyTenantScope({
        model: "Course",
        operation: "someFutureOp",
        args: { data: { slug: "x" } },
        ctx: t,
      });
      expect(out.data).toEqual({ slug: "x", tenantId: "T1" });
    });

    it("injects into both where and data when both exist", () => {
      const out = applyTenantScope({
        model: "Course",
        operation: "someFutureOp",
        args: { where: { id: "c1" }, data: { slug: "x" } },
        ctx: t,
      });
      expect(out.where).toEqual({ id: "c1", tenantId: "T1" });
      expect(out.data).toEqual({ slug: "x", tenantId: "T1" });
    });

    it("leaves args untouched (aside from cloning) when neither where nor data exist", () => {
      const args = { select: { id: true } };
      const out = applyTenantScope({
        model: "Course",
        operation: "someFutureOp",
        args,
        ctx: t,
      });
      expect(out).toEqual({ select: { id: true } });
    });
  });
});

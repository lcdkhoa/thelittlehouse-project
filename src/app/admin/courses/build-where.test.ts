import { describe, expect, it } from "vitest";
import { buildCoursesWhere } from "./build-where";

const base = { q: "", visibility: "", level: "", category: "", owner: "" };

describe("buildCoursesWhere", () => {
  it("không param → base scope PUBLIC+PRIVATE (D-42)", () => {
    expect(buildCoursesWhere(base).visibility).toEqual({ in: ["PUBLIC", "PRIVATE"] });
  });

  it("visibility=PUBLIC → chỉ PUBLIC", () => {
    expect(buildCoursesWhere({ ...base, visibility: "PUBLIC" }).visibility).toEqual({
      in: ["PUBLIC"],
    });
  });

  it("visibility=DRAFT → quay về base scope (không { in: [] }, không DRAFT)", () => {
    const where = buildCoursesWhere({ ...base, visibility: "DRAFT" });
    expect(where.visibility).toEqual({ in: ["PUBLIC", "PRIVATE"] });
    expect(JSON.stringify(where)).not.toContain("DRAFT");
  });

  it("visibility=PUBLIC,DRAFT → chỉ PUBLIC (lọc bỏ giá trị ngoài base)", () => {
    expect(buildCoursesWhere({ ...base, visibility: "PUBLIC,DRAFT" }).visibility).toEqual({
      in: ["PUBLIC"],
    });
  });

  it("level/category/owner rỗng → không sinh khoá", () => {
    const where = buildCoursesWhere(base);
    expect("level" in where).toBe(false);
    expect("categoryId" in where).toBe(false);
    expect("ownerId" in where).toBe(false);
  });

  it("level CSV → { in: [...] }", () => {
    expect(buildCoursesWhere({ ...base, level: "THCS,THPT" }).level).toEqual({
      in: ["THCS", "THPT"],
    });
  });

  it("category CSV → categoryId { in: [...] }", () => {
    expect(buildCoursesWhere({ ...base, category: "c1,c2" }).categoryId).toEqual({
      in: ["c1", "c2"],
    });
  });

  it("owner CSV → ownerId { in: [...] }", () => {
    expect(buildCoursesWhere({ ...base, owner: "u1,u2" }).ownerId).toEqual({
      in: ["u1", "u2"],
    });
  });

  it("q + filter cùng lúc → cả hai điều kiện đều còn", () => {
    const where = buildCoursesWhere({ ...base, q: "an", level: "THCS" });
    expect(where.OR).toBeDefined();
    expect(where.level).toEqual({ in: ["THCS"] });
    expect(where.visibility).toEqual({ in: ["PUBLIC", "PRIVATE"] });
  });
});

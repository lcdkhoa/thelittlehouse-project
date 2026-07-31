import { describe, expect, it } from "vitest";
import { buildTeachCoursesWhere } from "./build-where";

const teacherScope = {
  OR: [{ ownerId: "t1" }, { teachers: { some: { userId: "t1", status: "ACCEPTED" as const } } }],
};

const base = {
  ownerScope: teacherScope,
  q: "",
  visibility: "",
  level: "",
  category: "",
};

describe("buildTeachCoursesWhere", () => {
  it("chỉ ownerScope khi không có tìm/lọc", () => {
    expect(buildTeachCoursesWhere(base)).toEqual(teacherScope);
  });

  it("admin (ownerScope rỗng) + không lọc → {}", () => {
    expect(buildTeachCoursesWhere({ ...base, ownerScope: {} })).toEqual({});
  });

  it("q + ownerScope cùng lúc: CẢ HAI còn trong AND (không để OR tìm đè OR quyền)", () => {
    const where = buildTeachCoursesWhere({ ...base, q: "toan" });
    expect(where.AND).toHaveLength(2);
    expect(where.AND).toEqual(
      expect.arrayContaining([
        teacherScope,
        {
          OR: [
            { title: { contains: "toan", mode: "insensitive" } },
            { slug: { contains: "toan", mode: "insensitive" } },
          ],
        },
      ]),
    );
    // Không được có OR ở cấp cao nhất — dấu hiệu ràng buộc quyền bị đè.
    expect("OR" in where).toBe(false);
  });

  it("visibility CSV → { in: [...] } trong AND với ownerScope", () => {
    const where = buildTeachCoursesWhere({ ...base, visibility: "DRAFT,PUBLIC" });
    expect(where.AND).toEqual(
      expect.arrayContaining([teacherScope, { visibility: { in: ["DRAFT", "PUBLIC"] } }]),
    );
  });

  it("visibility rỗng KHÔNG sinh { in: [] }", () => {
    const where = buildTeachCoursesWhere(base);
    expect(JSON.stringify(where)).not.toContain('"in":[]');
  });

  it("level/category rỗng → không sinh khoá", () => {
    const where = buildTeachCoursesWhere(base);
    expect(JSON.stringify(where)).not.toContain("level");
    expect(JSON.stringify(where)).not.toContain("categoryId");
  });

  it("q + level cùng lúc với ownerScope → cả ba còn", () => {
    const where = buildTeachCoursesWhere({ ...base, q: "an", level: "THCS" });
    expect(where.AND).toHaveLength(3);
  });
});

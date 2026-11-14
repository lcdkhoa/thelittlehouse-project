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

  // Spec §6.2: giá trị lạ trong URL bị LỌC BỎ, không được xuống tới Prisma.
  // `visibility`/`level` là enum Prisma — một giá trị ngoài enum làm Prisma ném
  // PrismaClientValidationError NGAY Ở CLIENT, và ở server component thì không
  // có handleApiError nên cả trang thành 500 (tệ hơn cái 400 mà §6.2 loại bỏ).
  describe("giá trị enum lạ trong URL (§6.2)", () => {
    it("visibility lạ → bỏ hẳn nhóm, KHÔNG ném giá trị lạ xuống Prisma", () => {
      const where = buildTeachCoursesWhere({ ...base, visibility: "LINHTINH" });
      expect(where).toEqual(teacherScope);
      expect(JSON.stringify(where)).not.toContain("LINHTINH");
    });

    it("level lạ → bỏ hẳn nhóm", () => {
      const where = buildTeachCoursesWhere({ ...base, level: "khong-co-cap-nay" });
      expect(where).toEqual(teacherScope);
      expect(JSON.stringify(where)).not.toContain("khong-co-cap-nay");
    });

    it("trộn hợp lệ + lạ → chỉ giữ phần hợp lệ", () => {
      const where = buildTeachCoursesWhere({
        ...base,
        visibility: "PUBLIC,LINHTINH",
        level: "THCS,XYZ",
      });
      expect(where.AND).toEqual(
        expect.arrayContaining([{ visibility: { in: ["PUBLIC"] } }, { level: { in: ["THCS"] } }]),
      );
      expect(JSON.stringify(where)).not.toContain("LINHTINH");
      expect(JSON.stringify(where)).not.toContain("XYZ");
    });

    it("toàn giá trị lạ KHÔNG sinh { in: [] } (khớp 0 dòng ≠ bỏ lọc)", () => {
      const where = buildTeachCoursesWhere({ ...base, visibility: "A,B", level: "C" });
      expect(JSON.stringify(where)).not.toContain('"in":[]');
    });

    it("ownerScope vẫn còn nguyên khi mọi filter đều bị lọc bỏ — không hở RBAC", () => {
      const where = buildTeachCoursesWhere({ ...base, visibility: "X", level: "Y" });
      expect(where).toEqual(teacherScope);
    });
  });
});

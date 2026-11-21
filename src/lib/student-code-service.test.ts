import { Prisma } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

import { DomainError } from "@/lib/domain-error";
import { getClassMemberIds } from "./class-roster";
import {
  StudentCodeConflictError,
  getCodeContext,
  getCodeMap,
  saveCodes,
} from "./student-code-service";

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  // Mặc định chưa có membership nào ⇒ firstJoinedAt rơi về epoch.
  prismaMock.classMembership.groupBy.mockResolvedValue([]);
});

describe("getCodeContext", () => {
  it("trả mã của từng em trong lớp, mã của người đã rời lớp vào reservedCodes", async () => {
    prismaMock.class.findUnique.mockResolvedValue({ status: "ACTIVE" });
    prismaMock.classMembership.findMany.mockResolvedValue([{ userId: "u1" }, { userId: "u2" }]);
    prismaMock.user.findMany.mockResolvedValue([
      { id: "u1", name: "Nguyễn Minh Anh", email: "anh@example.com" },
      { id: "u2", name: "Trần Gia Bảo", email: "bao@example.com" },
    ]);
    prismaMock.classMembership.groupBy.mockResolvedValue([
      { userId: "u1", _min: { joinedAt: new Date("2026-09-01T00:00:00.000Z") } },
      { userId: "u2", _min: { joinedAt: new Date("2026-09-02T00:00:00.000Z") } },
    ]);
    prismaMock.classStudentCode.findMany.mockResolvedValue([
      { userId: "u1", code: "12B2-01" },
      { userId: "u9", code: "12B2-09" },
    ]);

    const ctx = await getCodeContext("cls1");

    expect(ctx.members).toEqual([
      {
        userId: "u1",
        name: "Nguyễn Minh Anh",
        email: "anh@example.com",
        code: "12B2-01",
        firstJoinedAt: "2026-09-01T00:00:00.000Z",
      },
      {
        userId: "u2",
        name: "Trần Gia Bảo",
        email: "bao@example.com",
        code: null,
        firstJoinedAt: "2026-09-02T00:00:00.000Z",
      },
    ]);
    expect(ctx.reservedCodes).toEqual(["12B2-09"]);
    expect(prismaMock.classStudentCode.findMany).toHaveBeenCalledWith({
      where: { classId: "cls1" },
      select: { userId: true, code: true },
    });
  });

  it("firstJoinedAt là lần vào lớp ĐẦU TIÊN, không lọc leftAt", async () => {
    prismaMock.class.findUnique.mockResolvedValue({ status: "ACTIVE" });
    prismaMock.classMembership.findMany.mockResolvedValue([{ userId: "u1" }]);
    prismaMock.user.findMany.mockResolvedValue([
      { id: "u1", name: "Nguyễn Minh Anh", email: "anh@example.com" },
    ]);
    prismaMock.classMembership.groupBy.mockResolvedValue([
      { userId: "u1", _min: { joinedAt: new Date("2026-09-05T00:00:00.000Z") } },
    ]);
    prismaMock.classStudentCode.findMany.mockResolvedValue([]);

    const ctx = await getCodeContext("cls1");

    expect(ctx.members.map((member) => member.firstJoinedAt)).toEqual(["2026-09-05T00:00:00.000Z"]);
    const groupByArgs = prismaMock.classMembership.groupBy.mock.calls[0][0];
    expect(groupByArgs.where).toEqual({ classId: "cls1", userId: { in: ["u1"] } });
    expect(groupByArgs.where).not.toHaveProperty("leftAt");
  });

  it("em chưa có tên ⇒ dùng email làm tên hiển thị", async () => {
    prismaMock.class.findUnique.mockResolvedValue({ status: "ACTIVE" });
    prismaMock.classMembership.findMany.mockResolvedValue([{ userId: "u1" }]);
    prismaMock.user.findMany.mockResolvedValue([
      { id: "u1", name: "   ", email: "chua-dat-ten@example.com" },
    ]);
    prismaMock.classStudentCode.findMany.mockResolvedValue([]);

    const ctx = await getCodeContext("cls1");

    expect(ctx.members).toEqual([
      {
        userId: "u1",
        name: "chua-dat-ten@example.com",
        email: "chua-dat-ten@example.com",
        code: null,
        firstJoinedAt: "1970-01-01T00:00:00.000Z",
      },
    ]);
  });
});

describe("getCodeMap", () => {
  it("chỉ trả mã của em trong lớp, khoá theo userId", async () => {
    prismaMock.class.findUnique.mockResolvedValue({ status: "ACTIVE" });
    prismaMock.classMembership.findMany.mockResolvedValue([{ userId: "u1" }, { userId: "u2" }]);
    prismaMock.classStudentCode.findMany.mockResolvedValue([{ userId: "u1", code: "12B2-01" }]);

    const map = await getCodeMap("cls1");

    expect([...map.entries()]).toEqual([["u1", "12B2-01"]]);
    expect(prismaMock.classStudentCode.findMany).toHaveBeenCalledWith({
      where: { classId: "cls1", userId: { in: ["u1", "u2"] } },
      select: { userId: true, code: true },
    });
  });

  it("lớp chưa có ai ⇒ Map rỗng, không truy vấn mã", async () => {
    prismaMock.class.findUnique.mockResolvedValue({ status: "ACTIVE" });
    prismaMock.classMembership.findMany.mockResolvedValue([]);

    const map = await getCodeMap("cls1");

    expect(map.size).toBe(0);
    expect(prismaMock.classStudentCode.findMany).not.toHaveBeenCalled();
  });

  it("nhận memberIds ⇒ không đọc lại roster", async () => {
    prismaMock.classStudentCode.findMany.mockResolvedValue([{ userId: "u1", code: "12B2-01" }]);

    const map = await getCodeMap("cls1", ["u1"]);

    expect([...map.entries()]).toEqual([["u1", "12B2-01"]]);
    expect(prismaMock.class.findUnique).not.toHaveBeenCalled();
    expect(prismaMock.classMembership.findMany).not.toHaveBeenCalled();
  });
});

describe("saveCodes", () => {
  it("lớp OPEN ⇒ DomainError 400, không ghi dòng nào", async () => {
    prismaMock.class.findUnique.mockResolvedValue({ kind: "OPEN" });

    const attempt = saveCodes("cls1", [{ userId: "u1", code: "12B2-01", expected: null }], "actor");
    const error = await attempt.catch((thrown: unknown) => thrown);

    expect(error).toBeInstanceOf(DomainError);
    expect((error as DomainError).message).toBe("errors.studentCodes.openClass");
    expect((error as DomainError).status).toBe(400);
    expect(prismaMock.classStudentCode.deleteMany).not.toHaveBeenCalled();
    expect(prismaMock.classStudentCode.createMany).not.toHaveBeenCalled();
  });

  it("userId không còn trong lớp ⇒ StudentCodeConflictError notMember, không ghi", async () => {
    prismaMock.class.findUnique.mockResolvedValue({ kind: "MANAGED", status: "ACTIVE" });
    prismaMock.classMembership.findMany.mockResolvedValue([{ userId: "u1" }]);
    prismaMock.user.findMany.mockResolvedValue([
      { id: "u1", name: "Nguyễn Minh Anh", email: "anh@example.com" },
    ]);
    prismaMock.classStudentCode.findMany.mockResolvedValue([]);

    const attempt = saveCodes(
      "cls1",
      [{ userId: "u-ghost", code: "12B2-01", expected: null }],
      "actor",
    );
    const error = await attempt.catch((thrown: unknown) => thrown);

    expect(error).toBeInstanceOf(StudentCodeConflictError);
    expect((error as StudentCodeConflictError).conflicts).toEqual([
      { userId: "u-ghost", reason: "notMember" },
    ]);
    expect(prismaMock.classStudentCode.deleteMany).not.toHaveBeenCalled();
    expect(prismaMock.classStudentCode.createMany).not.toHaveBeenCalled();
  });

  it("một dòng trùng mã của em khác ⇒ cả lô bị từ chối, không ghi", async () => {
    prismaMock.class.findUnique.mockResolvedValue({ kind: "MANAGED", status: "ACTIVE" });
    prismaMock.classMembership.findMany.mockResolvedValue([
      { userId: "u1" },
      { userId: "u2" },
      { userId: "u3" },
      { userId: "u4" },
    ]);
    prismaMock.user.findMany.mockResolvedValue([
      { id: "u1", name: "Nguyễn Minh Anh", email: "anh@example.com" },
      { id: "u2", name: "Trần Gia Bảo", email: "bao@example.com" },
      { id: "u3", name: "Lê Ngọc Châu", email: "chau@example.com" },
      { id: "u4", name: "Võ Thành Đạt", email: "dat@example.com" },
    ]);
    prismaMock.classStudentCode.findMany.mockResolvedValue([{ userId: "u2", code: "12B2-02" }]);

    const attempt = saveCodes(
      "cls1",
      [
        { userId: "u1", code: "12B2-02", expected: null },
        { userId: "u3", code: "12B2-10", expected: null },
        { userId: "u4", code: "12B2-11", expected: null },
      ],
      "actor",
    );
    const error = await attempt.catch((thrown: unknown) => thrown);

    expect(error).toBeInstanceOf(StudentCodeConflictError);
    expect((error as StudentCodeConflictError).conflicts).toEqual([
      { userId: "u1", code: "12B2-02", reason: "taken", takenBy: "Trần Gia Bảo" },
    ]);
    expect(prismaMock.classStudentCode.deleteMany).not.toHaveBeenCalled();
    expect(prismaMock.classStudentCode.createMany).not.toHaveBeenCalled();
  });

  it("code null ⇒ xoá mã của em đó, không tạo dòng nào", async () => {
    prismaMock.class.findUnique.mockResolvedValue({ kind: "MANAGED", status: "ACTIVE" });
    prismaMock.classMembership.findMany.mockResolvedValue([{ userId: "u1" }]);
    prismaMock.user.findMany.mockResolvedValue([
      { id: "u1", name: "Nguyễn Minh Anh", email: "anh@example.com" },
    ]);
    prismaMock.classStudentCode.findMany.mockResolvedValue([{ userId: "u1", code: "12B2-01" }]);

    const result = await saveCodes(
      "cls1",
      [{ userId: "u1", code: null, expected: "12B2-01" }],
      "actor",
    );

    expect(result).toEqual({ saved: 1 });
    expect(prismaMock.classStudentCode.deleteMany).toHaveBeenCalledWith({
      where: { classId: "cls1", userId: { in: ["u1"] } },
    });
    expect(prismaMock.classStudentCode.createMany).not.toHaveBeenCalled();
  });

  it("hoán đổi A↔B trong một lô: xoá trước rồi tạo, không vấp unique (classId, codeNorm)", async () => {
    prismaMock.class.findUnique.mockResolvedValue({ kind: "MANAGED", status: "ACTIVE" });
    prismaMock.classMembership.findMany.mockResolvedValue([{ userId: "u1" }, { userId: "u2" }]);
    prismaMock.user.findMany.mockResolvedValue([
      { id: "u1", name: "Nguyễn Minh Anh", email: "anh@example.com" },
      { id: "u2", name: "Trần Gia Bảo", email: "bao@example.com" },
    ]);
    prismaMock.classStudentCode.findMany.mockResolvedValue([
      { userId: "u1", code: "AA-01" },
      { userId: "u2", code: "AA-02" },
    ]);

    const result = await saveCodes(
      "cls1",
      [
        { userId: "u1", code: "aa-02", expected: "AA-01" },
        { userId: "u2", code: "aa-01", expected: "AA-02" },
      ],
      "actor",
    );

    expect(result).toEqual({ saved: 2 });
    expect(prismaMock.classStudentCode.deleteMany).toHaveBeenCalledWith({
      where: { classId: "cls1", userId: { in: ["u1", "u2"] } },
    });
    expect(prismaMock.classStudentCode.createMany).toHaveBeenCalledTimes(1);
    expect(prismaMock.classStudentCode.createMany.mock.calls[0][0]).toEqual({
      data: [
        {
          classId: "cls1",
          userId: "u1",
          code: "aa-02",
          codeNorm: "AA-02",
          updatedById: "actor",
        },
        {
          classId: "cls1",
          userId: "u2",
          code: "aa-01",
          codeNorm: "AA-01",
          updatedById: "actor",
        },
      ],
    });
    expect(prismaMock.classStudentCode.deleteMany.mock.invocationCallOrder[0]).toBeLessThan(
      prismaMock.classStudentCode.createMany.mock.invocationCallOrder[0],
    );
  });

  it("chạy trong transaction Serializable", async () => {
    prismaMock.class.findUnique.mockResolvedValue({ kind: "MANAGED", status: "ACTIVE" });
    prismaMock.classMembership.findMany.mockResolvedValue([{ userId: "u1" }]);
    prismaMock.user.findMany.mockResolvedValue([
      { id: "u1", name: "Nguyễn Minh Anh", email: "anh@example.com" },
    ]);
    prismaMock.classStudentCode.findMany.mockResolvedValue([]);

    await saveCodes("cls1", [{ userId: "u1", code: "12B2-01", expected: null }], "actor");

    expect(prismaMock.$transaction).toHaveBeenCalledWith(expect.any(Function), {
      isolationLevel: "Serializable",
    });
  });

  it("saveCodes reads the roster and codes through the transaction client, not the global client", async () => {
    const tx = {
      class: { findUnique: vi.fn() },
      classMembership: { findMany: vi.fn(), groupBy: vi.fn() },
      user: { findMany: vi.fn() },
      classStudentCode: { findMany: vi.fn(), deleteMany: vi.fn(), createMany: vi.fn() },
    };
    prismaMock.$transaction.mockImplementationOnce(async (cb: (c: unknown) => unknown) => cb(tx));

    tx.class.findUnique.mockResolvedValue({ kind: "MANAGED", status: "ACTIVE" });
    tx.classMembership.findMany.mockResolvedValue([{ userId: "u1" }]);
    tx.user.findMany.mockResolvedValue([{ id: "u1", name: "An", email: "u1@example.com" }]);
    tx.classMembership.groupBy.mockResolvedValue([
      { userId: "u1", _min: { joinedAt: new Date("2026-09-05T00:00:00.000Z") } },
    ]);
    tx.classStudentCode.findMany.mockResolvedValue([]);
    tx.classStudentCode.deleteMany.mockResolvedValue({ count: 1 });
    tx.classStudentCode.createMany.mockResolvedValue({ count: 1 });

    const result = await saveCodes(
      "cls1",
      [{ userId: "u1", code: "12B2-01", expected: null }],
      "actor",
    );

    expect(result).toEqual({ saved: 1 });
    expect(tx.classMembership.findMany).toHaveBeenCalled();
    expect(tx.user.findMany).toHaveBeenCalled();
    expect(tx.classStudentCode.findMany).toHaveBeenCalled();
    expect(prismaMock.classMembership.findMany).not.toHaveBeenCalled();
    expect(prismaMock.user.findMany).not.toHaveBeenCalled();
    expect(prismaMock.classStudentCode.findMany).not.toHaveBeenCalled();
  });

  it("P2034 lần đầu, lần hai thành công ⇒ trả { saved }, chỉ thử lại một lần", async () => {
    prismaMock.$transaction.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError("serialization failure", {
        code: "P2034",
        clientVersion: "test",
      }),
    );
    prismaMock.class.findUnique.mockResolvedValue({ kind: "MANAGED", status: "ACTIVE" });
    prismaMock.classMembership.findMany.mockResolvedValue([{ userId: "u1" }]);
    prismaMock.user.findMany.mockResolvedValue([
      { id: "u1", name: "Nguyễn Minh Anh", email: "anh@example.com" },
    ]);
    prismaMock.classStudentCode.findMany.mockResolvedValue([]);

    const result = await saveCodes(
      "cls1",
      [{ userId: "u1", code: "12B2-01", expected: null }],
      "actor",
    );

    expect(result).toEqual({ saved: 1 });
    expect(prismaMock.$transaction).toHaveBeenCalledTimes(2);
  });

  it("P2034 cả hai lần, đọc lại không thấy xung đột ⇒ stale cho mọi dòng, không thử lần ba", async () => {
    prismaMock.$transaction
      .mockRejectedValueOnce(
        new Prisma.PrismaClientKnownRequestError("serialization failure", {
          code: "P2034",
          clientVersion: "test",
        }),
      )
      .mockRejectedValueOnce(
        new Prisma.PrismaClientKnownRequestError("serialization failure", {
          code: "P2034",
          clientVersion: "test",
        }),
      );
    // Đọc lại NGOÀI transaction: hai em vẫn là thành viên và chưa có mã ⇒ không xung đột thật.
    prismaMock.class.findUnique.mockResolvedValue({ status: "ACTIVE" });
    prismaMock.classMembership.findMany.mockResolvedValue([{ userId: "u1" }, { userId: "u2" }]);
    prismaMock.user.findMany.mockResolvedValue([
      { id: "u1", name: "Nguyễn Minh Anh", email: "anh@example.com" },
      { id: "u2", name: "Trần Gia Bảo", email: "bao@example.com" },
    ]);
    prismaMock.classStudentCode.findMany.mockResolvedValue([]);

    const attempt = saveCodes(
      "cls1",
      [
        { userId: "u1", code: "12B2-01", expected: null },
        { userId: "u2", code: null, expected: null },
      ],
      "actor",
    );
    const error = await attempt.catch((thrown: unknown) => thrown);

    expect(error).toBeInstanceOf(StudentCodeConflictError);
    expect((error as StudentCodeConflictError).conflicts).toEqual([
      { userId: "u1", reason: "stale" },
      { userId: "u2", reason: "stale" },
    ]);
    expect(prismaMock.$transaction).toHaveBeenCalledTimes(2);
  });

  it("P2002 ⇒ đọc lại thấy mã đã thuộc em khác ⇒ báo taken, không thử lại", async () => {
    prismaMock.$transaction.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError("unique constraint", {
        code: "P2002",
        clientVersion: "test",
      }),
    );
    prismaMock.class.findUnique.mockResolvedValue({ status: "ACTIVE" });
    prismaMock.classMembership.findMany.mockResolvedValue([{ userId: "u1" }, { userId: "u2" }]);
    prismaMock.user.findMany.mockResolvedValue([
      { id: "u1", name: "Nguyễn Minh Anh", email: "anh@example.com" },
      { id: "u2", name: "Trần Gia Bảo", email: "bao@example.com" },
    ]);
    prismaMock.classStudentCode.findMany.mockResolvedValue([{ userId: "u2", code: "12B2-02" }]);

    const attempt = saveCodes("cls1", [{ userId: "u1", code: "12B2-02", expected: null }], "actor");
    const error = await attempt.catch((thrown: unknown) => thrown);

    expect(error).toBeInstanceOf(StudentCodeConflictError);
    expect((error as StudentCodeConflictError).conflicts).toEqual([
      { userId: "u1", code: "12B2-02", reason: "taken", takenBy: "Trần Gia Bảo" },
    ]);
    expect(prismaMock.$transaction).toHaveBeenCalledTimes(1);
  });

  it("lỗi khác ⇒ ném lại nguyên vẹn, không thử lại", async () => {
    const boom = new Error("boom");
    prismaMock.$transaction.mockRejectedValueOnce(boom);

    const attempt = saveCodes("cls1", [{ userId: "u1", code: "12B2-01", expected: null }], "actor");

    await expect(attempt).rejects.toBe(boom);
    expect(prismaMock.$transaction).toHaveBeenCalledTimes(1);
  });

  it("lưu mã ở dạng NFC", async () => {
    prismaMock.class.findUnique.mockResolvedValue({ kind: "MANAGED", status: "ACTIVE" });
    prismaMock.classMembership.findMany.mockResolvedValue([{ userId: "u1" }]);
    prismaMock.user.findMany.mockResolvedValue([
      { id: "u1", name: "Trần Gia Bảo", email: "bao@example.com" },
    ]);
    prismaMock.classStudentCode.findMany.mockResolvedValue([]);

    await saveCodes(
      "cls1",
      [{ userId: "u1", code: "Bảo-01".normalize("NFD"), expected: null }],
      "actor",
    );

    expect(prismaMock.classStudentCode.createMany.mock.calls[0][0]).toEqual({
      data: [
        {
          classId: "cls1",
          userId: "u1",
          code: "Bảo-01",
          codeNorm: "BẢO-01",
          updatedById: "actor",
        },
      ],
    });
  });

  it("P2034 lần đầu, lần hai vấp xung đột thật trong transaction ⇒ báo taken, không đọc lại ngoài transaction", async () => {
    const tx = {
      class: { findUnique: vi.fn() },
      classMembership: { findMany: vi.fn(), groupBy: vi.fn() },
      user: { findMany: vi.fn() },
      classStudentCode: { findMany: vi.fn(), deleteMany: vi.fn(), createMany: vi.fn() },
    };
    prismaMock.$transaction
      .mockRejectedValueOnce(
        new Prisma.PrismaClientKnownRequestError("serialization failure", {
          code: "P2034",
          clientVersion: "test",
        }),
      )
      .mockImplementationOnce(async (cb: (client: unknown) => unknown) => cb(tx));

    tx.class.findUnique.mockResolvedValue({ kind: "MANAGED", status: "ACTIVE" });
    tx.classMembership.findMany.mockResolvedValue([{ userId: "u1" }, { userId: "u2" }]);
    tx.user.findMany.mockResolvedValue([
      { id: "u1", name: "Nguyễn Minh Anh", email: "anh@example.com" },
      { id: "u2", name: "Trần Gia Bảo", email: "bao@example.com" },
    ]);
    tx.classMembership.groupBy.mockResolvedValue([]);
    tx.classStudentCode.findMany.mockResolvedValue([{ userId: "u2", code: "12B2-02" }]);

    const attempt = saveCodes("cls1", [{ userId: "u1", code: "12B2-02", expected: null }], "actor");
    const error = await attempt.catch((thrown: unknown) => thrown);

    expect(error).toBeInstanceOf(StudentCodeConflictError);
    expect((error as StudentCodeConflictError).conflicts).toEqual([
      { userId: "u1", code: "12B2-02", reason: "taken", takenBy: "Trần Gia Bảo" },
    ]);
    expect(prismaMock.$transaction).toHaveBeenCalledTimes(2);
    expect(tx.classMembership.findMany).toHaveBeenCalledTimes(1);
    // Đọc lại NGOÀI transaction không chạy: client toàn cục không bị đụng tới.
    expect(prismaMock.classMembership.findMany).not.toHaveBeenCalled();
    expect(prismaMock.classStudentCode.findMany).not.toHaveBeenCalled();
  });

  it("P2002, lượt đọc lại ngoài transaction lỗi ⇒ vẫn trả xung đột stale, không phải lỗi thô", async () => {
    prismaMock.$transaction.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError("unique constraint", {
        code: "P2002",
        clientVersion: "test",
      }),
    );
    // Lượt đọc lại NGOÀI transaction tự nó lỗi (pool timeout) — không được thành 500.
    prismaMock.class.findUnique.mockResolvedValue({ status: "ACTIVE" });
    prismaMock.classMembership.findMany.mockRejectedValue(new Error("pool timeout"));

    const attempt = saveCodes(
      "cls1",
      [
        { userId: "u1", code: "12B2-01", expected: null },
        { userId: "u2", code: null, expected: null },
      ],
      "actor",
    );
    const error = await attempt.catch((thrown: unknown) => thrown);

    expect(error).toBeInstanceOf(StudentCodeConflictError);
    expect((error as StudentCodeConflictError).conflicts).toEqual([
      { userId: "u1", reason: "stale" },
      { userId: "u2", reason: "stale" },
    ]);
    expect(prismaMock.$transaction).toHaveBeenCalledTimes(1);
  });
});

describe("getClassMemberIds", () => {
  it("dùng client được truyền vào thay cho prisma toàn cục", async () => {
    const db = {
      class: { findUnique: vi.fn().mockResolvedValue({ status: "ACTIVE" }) },
      classMembership: {
        findMany: vi.fn().mockResolvedValue([{ userId: "u1" }, { userId: "u1" }, { userId: "u2" }]),
      },
    };

    const ids = await getClassMemberIds(
      "cls1",
      db as unknown as Parameters<typeof getClassMemberIds>[1],
    );

    expect(ids).toEqual(["u1", "u2"]);
    expect(prismaMock.class.findUnique).not.toHaveBeenCalled();
    expect(prismaMock.classMembership.findMany).not.toHaveBeenCalled();
    expect(db.class.findUnique).toHaveBeenCalledWith({
      where: { id: "cls1" },
      select: { status: true },
    });
  });
});

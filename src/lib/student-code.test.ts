import { describe, expect, it } from "vitest";
import {
  PASTE_MAX_LINES,
  checkBatch,
  normalizeCode,
  parsePattern,
  planAuto,
  planPaste,
  sortMembers,
  validateCodeFormat,
  type CodeContext,
  type CodeMember,
  type PasteRow,
} from "@/lib/student-code";

const m = (
  userId: string,
  name: string,
  code: string | null,
  firstJoinedAt = "2026-09-05T00:00:00.000Z",
  email = `${userId}@example.com`,
): CodeMember => ({ userId, name, email, code, firstJoinedAt });

const members: CodeMember[] = [
  m("u-anh", "Phạm Minh Anh", "12B2-01", "2026-09-01T00:00:00.000Z", "anh.pham@example.com"),
  m("u-bao", "Trần Gia Bảo", "12B2-02", "2026-09-02T00:00:00.000Z", "bao.tran@example.com"),
  m("u-chau", "Lê Ngọc Châu", "12B2-03", "2026-09-03T00:00:00.000Z", "chau.le@example.com"),
  m("u-dat", "Võ Thành Đạt", "12B2-04", "2026-09-04T00:00:00.000Z", "dat.vo@example.com"),
  m("u-ha", "Nguyễn Thu Hà", "12B2-05", "2026-09-05T00:00:00.000Z", "ha.nguyen@example.com"),
  m("u-huy", "Đặng Quốc Huy", "12B2-06", "2026-09-06T00:00:00.000Z", "huy.dang@example.com"),
  m("u-lan", "Nguyễn Thị Lan", "12B2-07", "2026-09-07T00:00:00.000Z", "lan.nguyen@example.com"),
  m("u-ngoc", "Hoàng Bảo Ngọc", "12B2-08", "2026-09-08T00:00:00.000Z", "ngoc.hoang@example.com"),
  m("u-linh", "Bùi Khánh Linh", null, "2026-09-09T00:00:00.000Z", "linh.bui@example.com"),
  m("u-minh", "Trịnh Đức Minh", null, "2026-09-10T00:00:00.000Z", "minh.trinh@example.com"),
];

const makeCtx = (): CodeContext => ({
  members: members.map((member) => ({ ...member })),
  reservedCodes: ["12B2-09"],
});

describe("student-code", () => {
  it("normalizeCode", () => {
    expect(normalizeCode("  12b2-01 ")).toBe("12B2-01");
    expect(normalizeCode("Bảo-01".normalize("NFD"))).toBe(normalizeCode("Bảo-01".normalize("NFC")));
  });

  it("validateCodeFormat", () => {
    expect(validateCodeFormat("  12B2-01 ")).toBeNull();
    expect(validateCodeFormat("ĐỘI-01")).toBeNull();
    expect(validateCodeFormat("Bảo-01".normalize("NFD"))).toBeNull();
    expect(validateCodeFormat("   ")).toBe("empty");
    expect(validateCodeFormat("A".repeat(21))).toBe("tooLong");
    expect(validateCodeFormat("12B2 01")).toBe("badChars");
  });

  it("parsePattern", () => {
    expect(parsePattern("12B2-##")).toEqual({
      ok: true,
      pattern: { prefix: "12B2-", suffix: "", digits: 2 },
    });
    expect(parsePattern("HS###")).toEqual({
      ok: true,
      pattern: { prefix: "HS", suffix: "", digits: 3 },
    });
    expect(parsePattern("12B2")).toEqual({ ok: false, error: "patternNoHash" });
    expect(parsePattern("#-##")).toEqual({ ok: false, error: "patternManyHash" });
    expect(parsePattern("")).toEqual({ ok: false, error: "patternEmpty" });
    expect(parsePattern("12B2 0#")).toEqual({ ok: false, error: "patternBadChars" });
    expect(parsePattern(`${"A".repeat(20)}#`)).toEqual({ ok: false, error: "patternTooLong" });
  });

  it("parsePattern: NFD input is normalized to NFC", () => {
    const typed = "Bảo-##".normalize("NFD");
    const result = parsePattern(typed);
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.error);
    expect(result.pattern.prefix).toBe("Bảo-".normalize("NFC"));
    expect(result.pattern.prefix).not.toBe("Bảo-".normalize("NFD"));
  });

  it("sortMembers by Vietnamese given name", () => {
    const fixture = [
      m("u-dat", "Võ Thành Đạt", null),
      m("u-anh", "Phạm Minh Anh", null),
      m("u-chau", "Lê Ngọc Châu", null),
      m("u-bao", "Trần Gia Bảo", null),
    ];
    expect(sortMembers(fixture, "name").map((member) => member.name)).toEqual([
      "Phạm Minh Anh",
      "Trần Gia Bảo",
      "Lê Ngọc Châu",
      "Võ Thành Đạt",
    ]);
    expect(fixture.map((member) => member.name)).toEqual([
      "Võ Thành Đạt",
      "Phạm Minh Anh",
      "Lê Ngọc Châu",
      "Trần Gia Bảo",
    ]);
  });

  it("sortMembers by first joined then name", () => {
    const fixture = [
      m("u-b", "Trần Bảo", null, "2026-09-01T00:00:00.000Z"),
      m("u-a", "Lê An", null, "2026-09-01T00:00:00.000Z"),
      m("u-c", "Võ Châu", null, "2026-08-01T00:00:00.000Z"),
    ];
    expect(sortMembers(fixture, "joined").map((member) => member.userId)).toEqual([
      "u-c",
      "u-a",
      "u-b",
    ]);
  });

  it("sortMembers falls back to email when name is empty", () => {
    const fixture = [
      m("u-z", "   ", null, "2026-09-01T00:00:00.000Z", "z@example.com"),
      m("u-a", "", null, "2026-09-01T00:00:00.000Z", "a@example.com"),
    ];
    expect(sortMembers(fixture, "name").map((member) => member.email)).toEqual([
      "a@example.com",
      "z@example.com",
    ]);
  });

  it("planAuto blank: skips reserved 12B2-09, keeps existing codes", () => {
    const ctx = makeCtx();
    const before = ctx.members.map((member) => ({ ...member }));
    expect(planAuto(ctx, { pattern: "12B2-##", start: 1, order: "name", scope: "blank" })).toEqual({
      ok: true,
      rows: [
        { userId: "u-linh", name: "Bùi Khánh Linh", oldCode: null, newCode: "12B2-10" },
        { userId: "u-minh", name: "Trịnh Đức Minh", oldCode: null, newCode: "12B2-11" },
      ],
      skippedReserved: ["12B2-09"],
    });
    expect(ctx.members).toEqual(before);
  });

  it("planAuto all: renumbers everyone, old codes not counted as used", () => {
    expect(
      planAuto(makeCtx(), { pattern: "12B2-##", start: 1, order: "name", scope: "all" }),
    ).toEqual({
      ok: true,
      rows: [
        { userId: "u-anh", name: "Phạm Minh Anh", oldCode: "12B2-01", newCode: "12B2-01" },
        { userId: "u-bao", name: "Trần Gia Bảo", oldCode: "12B2-02", newCode: "12B2-02" },
        { userId: "u-chau", name: "Lê Ngọc Châu", oldCode: "12B2-03", newCode: "12B2-03" },
        { userId: "u-dat", name: "Võ Thành Đạt", oldCode: "12B2-04", newCode: "12B2-04" },
        { userId: "u-ha", name: "Nguyễn Thu Hà", oldCode: "12B2-05", newCode: "12B2-05" },
        { userId: "u-huy", name: "Đặng Quốc Huy", oldCode: "12B2-06", newCode: "12B2-06" },
        { userId: "u-lan", name: "Nguyễn Thị Lan", oldCode: "12B2-07", newCode: "12B2-07" },
        { userId: "u-linh", name: "Bùi Khánh Linh", oldCode: null, newCode: "12B2-08" },
        { userId: "u-minh", name: "Trịnh Đức Minh", oldCode: null, newCode: "12B2-10" },
        { userId: "u-ngoc", name: "Hoàng Bảo Ngọc", oldCode: "12B2-08", newCode: "12B2-11" },
      ],
      skippedReserved: ["12B2-09"],
    });
  });

  it("planAuto overflow", () => {
    const blankMembers = Array.from({ length: 10 }, (_, index) =>
      m(`u-${index}`, `Học Sinh ${index}`, null),
    );
    expect(
      planAuto(
        { members: blankMembers, reservedCodes: [] },
        { pattern: "A#", start: 1, order: "name", scope: "all" },
      ),
    ).toEqual({ ok: false, error: "overflow", max: 9 });
  });

  it.each([-1, 1.5, Number.NaN])("planAuto start %s ⇒ startInvalid", (start) => {
    expect(
      planAuto(makeCtx(), { pattern: "12B2-##", start, order: "name", scope: "blank" }),
    ).toEqual({ ok: false, error: "startInvalid" });
  });

  it("planAuto start 999999999 with ## ⇒ overflow, returns immediately", () => {
    expect(
      planAuto(makeCtx(), {
        pattern: "12B2-##",
        start: 999999999,
        order: "name",
        scope: "blank",
      }),
    ).toEqual({ ok: false, error: "overflow", max: 99 });
  });

  it("planPaste: BOM + CRLF + uppercase email + spaces + tab", () => {
    const text = "\uFEFFLINH.BUI@example.com , 12B2-10\r\nminh.trinh@example.com\t12B2-11\r\n\r\n";
    expect(planPaste(makeCtx(), text)).toEqual({
      ok: true,
      rows: [
        {
          line: 1,
          email: "LINH.BUI@example.com",
          code: "12B2-10",
          status: "new",
          userId: "u-linh",
          oldCode: null,
        },
        {
          line: 2,
          email: "minh.trinh@example.com",
          code: "12B2-11",
          status: "new",
          userId: "u-minh",
          oldCode: null,
        },
      ],
    });
  });

  it("planPaste: NFD email and code are normalized to NFC before matching", () => {
    const nfcEmail = "bảo@example.com".normalize("NFC");
    const ctx: CodeContext = {
      members: [m("u-bao-nfc", "Trần Gia Bảo", null, "2026-09-01T00:00:00.000Z", nfcEmail)],
      reservedCodes: [],
    };
    const typedEmail = nfcEmail.normalize("NFD");
    const typedCode = "BẢO-01".normalize("NFD");
    const plan = planPaste(ctx, `${typedEmail}, ${typedCode}`);
    if (!plan.ok) throw new Error(plan.error);

    expect(plan.rows).toHaveLength(1);
    const row = plan.rows[0];
    expect(row?.email).toBe(nfcEmail);
    expect(row?.code).toBe("BẢO-01".normalize("NFC"));
    expect(row?.status).toBe("new");
    expect(row?.userId).toBe("u-bao-nfc");
  });

  it("planPaste: every status", () => {
    const text = [
      "linh.bui@example.com, 12B2-10",
      "minh.trinh@example.com, 12B2-11",
      "anh.pham@example.com, 12B2-20",
      "bao.tran@example.com, 12B2-02",
      "outsider@example.com, 12B2-30",
      "just-an-email@example.com",
      "chau.le@example.com, 12B2 30",
      "anh.pham@example.com, 12B2-21",
      "dat.vo@example.com, 12B2-20",
      "ha.nguyen@example.com, 12B2-09",
      "huy.dang@example.com, 12B2-03",
    ].join("\n");
    const plan = planPaste(makeCtx(), text);
    if (!plan.ok) throw new Error(plan.error);
    expect(
      plan.rows.map((row) => [row.line, row.status, row.refLine ?? null, row.ownerName ?? null]),
    ).toEqual([
      [1, "new", null, null],
      [2, "new", null, null],
      [3, "change", null, null],
      [4, "same", null, null],
      [5, "notInClass", null, null],
      [6, "badFormat", null, null],
      [7, "badCode", null, null],
      [8, "duplicateStudent", 3, null],
      [9, "duplicateCode", 3, null],
      [10, "reserved", null, null],
      [11, "takenByOther", null, "Lê Ngọc Châu"],
    ]);
  });

  it("planPaste: valid swap A↔B", () => {
    expect(
      planPaste(makeCtx(), "anh.pham@example.com, 12B2-02\nbao.tran@example.com, 12B2-01"),
    ).toEqual({
      ok: true,
      rows: [
        {
          line: 1,
          email: "anh.pham@example.com",
          code: "12B2-02",
          status: "change",
          userId: "u-anh",
          oldCode: "12B2-01",
        },
        {
          line: 2,
          email: "bao.tran@example.com",
          code: "12B2-01",
          status: "change",
          userId: "u-bao",
          oldCode: "12B2-02",
        },
      ],
    });
  });

  it("planPaste: cascade — B's row rejected ⇒ A taking B's code also rejected", () => {
    expect(
      planPaste(makeCtx(), "anh.pham@example.com, 12B2-02\nbao.tran@example.com, bad code"),
    ).toEqual({
      ok: true,
      rows: [
        {
          line: 1,
          email: "anh.pham@example.com",
          code: "12B2-02",
          status: "takenByOther",
          userId: "u-anh",
          oldCode: "12B2-01",
          ownerName: "Trần Gia Bảo",
        },
        { line: 2, email: "bao.tran@example.com", code: "bad code", status: "badCode" },
      ],
    });
  });

  it("planPaste: two-step cascade needs a second pass", () => {
    const text = [
      "anh.pham@example.com, 12B2-02",
      "bao.tran@example.com, 12B2-03",
      "chau.le@example.com, bad code",
    ].join("\n");
    const plan = planPaste(makeCtx(), text);
    if (!plan.ok) throw new Error(plan.error);
    expect(plan.rows.map((r) => [r.line, r.status, r.ownerName ?? null])).toEqual([
      [1, "takenByOther", "Trần Gia Bảo"],
      [2, "takenByOther", "Lê Ngọc Châu"],
      [3, "badCode", null],
    ]);
  });

  it("planPaste: line order does not change statuses", () => {
    const lines = [
      "linh.bui@example.com, 12B2-10",
      "anh.pham@example.com, 12B2-20",
      "bao.tran@example.com, 12B2-02",
    ];
    const forward = planPaste(makeCtx(), lines.join("\n"));
    const backward = planPaste(makeCtx(), [...lines].reverse().join("\n"));
    if (!forward.ok || !backward.ok) throw new Error("planPaste failed");
    const statusByEmail = (rows: PasteRow[]) =>
      Object.fromEntries(rows.map((row) => [row.email.toLowerCase(), row.status]));
    expect(statusByEmail(forward.rows)).toEqual({
      "linh.bui@example.com": "new",
      "anh.pham@example.com": "change",
      "bao.tran@example.com": "same",
    });
    expect(statusByEmail(backward.rows)).toEqual(statusByEmail(forward.rows));
  });

  it("planPaste: 501 non-empty lines ⇒ tooManyLines", () => {
    const text = Array.from(
      { length: PASTE_MAX_LINES + 1 },
      (_, index) => `u${index}@example.com, C${index}`,
    ).join("\n");
    expect(planPaste(makeCtx(), text)).toEqual({ ok: false, error: "tooManyLines" });
  });

  it("checkBatch", () => {
    const ctx = makeCtx();
    expect(checkBatch(ctx, [{ userId: "u-ghost", code: "12B2-30", expected: null }])).toEqual([
      { userId: "u-ghost", reason: "notMember" },
    ]);
    expect(checkBatch(ctx, [{ userId: "u-anh", code: "12B2 30", expected: "12B2-01" }])).toEqual([
      { userId: "u-anh", reason: "badCode" },
    ]);
    expect(
      checkBatch(ctx, [
        { userId: "u-bao", code: "12B2-10", expected: "12B2-02" },
        { userId: "u-bao", code: "12B2-11", expected: "12B2-02" },
      ]),
    ).toEqual([{ userId: "u-bao", reason: "duplicateStudent" }]);
    expect(checkBatch(ctx, [{ userId: "u-huy", code: "12B2-03", expected: "12B2-06" }])).toEqual([
      { userId: "u-huy", code: "12B2-03", reason: "taken", takenBy: "Lê Ngọc Châu" },
    ]);
    expect(checkBatch(ctx, [{ userId: "u-linh", code: "12B2-09", expected: null }])).toEqual([
      { userId: "u-linh", reason: "reserved" },
    ]);
    expect(
      checkBatch(ctx, [
        { userId: "u-anh", code: "12B2-02", expected: "12B2-01" },
        { userId: "u-bao", code: "12B2-01", expected: "12B2-02" },
      ]),
    ).toEqual([]);
    expect(checkBatch(ctx, [{ userId: "u-anh", code: null, expected: "12B2-01" }])).toEqual([]);
    expect(
      checkBatch(ctx, [
        { userId: "u-linh", code: "12B2-10", expected: null },
        { userId: "u-minh", code: "12B2-10", expected: null },
      ]),
    ).toEqual([
      { userId: "u-linh", code: "12B2-10", reason: "taken", takenBy: "Trịnh Đức Minh" },
      { userId: "u-minh", code: "12B2-10", reason: "taken", takenBy: "Bùi Khánh Linh" },
    ]);
  });

  it("checkBatch stale detection", () => {
    const ctx = makeCtx();
    expect(checkBatch(ctx, [{ userId: "u-ha", code: "12B2-99", expected: null }])).toEqual([
      { userId: "u-ha", reason: "stale", current: "12B2-05" },
    ]);
    expect(checkBatch(ctx, [{ userId: "u-bao", code: "12B2-99", expected: "12B2-01" }])).toEqual([
      { userId: "u-bao", reason: "stale", current: "12B2-02" },
    ]);
    expect(checkBatch(ctx, [{ userId: "u-ha", code: "12B2-99", expected: "  12b2-05  " }])).toEqual(
      [],
    );
  });

  it("checkBatch: xung đột stale mang mã em đang giữ trên server", () => {
    const assignment = { userId: "u1", code: "12B2-08", expected: "12B2-07" };
    const ctx: CodeContext = {
      members: [m("u1", "Nguyễn Thị Lan", "12B2-09")],
      reservedCodes: [],
    };
    expect(checkBatch(ctx, [assignment])).toEqual([
      { userId: "u1", reason: "stale", current: "12B2-09" },
    ]);

    const blankCtx: CodeContext = {
      members: [m("u1", "Bùi Khánh Linh", null)],
      reservedCodes: [],
    };
    expect(checkBatch(blankCtx, [assignment])).toEqual([
      { userId: "u1", reason: "stale", current: null },
    ]);
  });

  it("checkBatch detects taken when existing code is NFC and new is NFD", () => {
    const nfcCode = "BẢO-01".normalize("NFC");
    const nfdCode = "BẢO-01".normalize("NFD");
    const nfcCtx: CodeContext = {
      members: [m("u-1", "Học Sinh 1", nfcCode), m("u-2", "Học Sinh 2", null)],
      reservedCodes: [],
    };
    expect(checkBatch(nfcCtx, [{ userId: "u-2", code: nfdCode, expected: null }])).toEqual([
      { userId: "u-2", code: nfdCode, reason: "taken", takenBy: "Học Sinh 1" },
    ]);
  });
});

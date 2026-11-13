import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import {
  filterLogs,
  groupErrors,
  paginate,
  readLogLines,
  readLogLinesWithMeta,
} from "./log-reader";
import type { LogLine } from "./types";

const dirs: string[] = [];

function makeDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "obsr-"));
  dirs.push(dir);
  return dir;
}

function line(overrides: Partial<LogLine> = {}): LogLine {
  return {
    ts: "2025-03-10T10:00:00.000Z",
    level: "error",
    source: "api",
    msg: "boom",
    version: "test",
    ...overrides,
  };
}

function writeRaw(file: string, rows: string[]): void {
  fs.writeFileSync(file, `${rows.join("\n")}\n`, "utf8");
}

afterEach(() => {
  for (const dir of dirs) fs.rmSync(dir, { recursive: true, force: true });
  dirs.length = 0;
});

describe("readLogLines", () => {
  it("đọc error.log rồi .1 theo thứ tự mới → cũ và bỏ dòng hỏng", () => {
    const dir = makeDir();
    writeRaw(path.join(dir, "error.log"), [
      JSON.stringify(line({ ts: "2025-03-10T09:00:00.000Z", msg: "kế" })),
      JSON.stringify(line({ ts: "2025-03-10T10:00:00.000Z", msg: "mới nhất" })),
    ]);
    writeRaw(path.join(dir, "error.log.1"), [
      JSON.stringify(line({ ts: "2025-03-09T10:00:00.000Z", msg: "cũ" })),
      "{ dòng hỏng",
      JSON.stringify({ ts: "2025-03-09T11:00:00.000Z", level: "error", source: "api" }),
    ]);

    const lines = readLogLines(dir, "error.log");

    expect(lines.map((row) => row.msg)).toEqual(["mới nhất", "kế", "cũ"]);
  });

  it("bỏ cache khi file đổi kích thước", () => {
    const dir = makeDir();
    const file = path.join(dir, "error.log");
    writeRaw(file, [JSON.stringify(line({ msg: "một" }))]);
    expect(readLogLines(dir, "error.log")).toHaveLength(1);

    writeRaw(file, [
      JSON.stringify(line({ msg: "một" })),
      JSON.stringify(line({ msg: "hai", ts: "2025-03-10T11:00:00.000Z" })),
    ]);

    expect(readLogLines(dir, "error.log").map((row) => row.msg)).toEqual(["hai", "một"]);
  });

  it("chỉ báo truncatedBefore theo dòng mới nhất của .5", () => {
    const dir = makeDir();
    writeRaw(path.join(dir, "error.log"), [JSON.stringify(line())]);
    expect(readLogLinesWithMeta(dir, "error.log").truncatedBefore).toBeNull();

    writeRaw(path.join(dir, "error.log.5"), [
      JSON.stringify(line({ ts: "2025-03-01T09:00:00.000Z", msg: "xưa hơn" })),
      JSON.stringify(line({ ts: "2025-03-01T10:00:00.000Z", msg: "xưa" })),
    ]);

    const meta = readLogLinesWithMeta(dir, "error.log");
    expect(meta.lines).toHaveLength(3);
    expect(meta.truncatedBefore).toBe("2025-03-01T10:00:00.000Z");
  });

  it("thiếu LOG_DIR ⇒ rỗng", () => {
    expect(readLogLines(undefined, "error.log")).toEqual([]);
  });
});

describe("groupErrors", () => {
  const now = new Date("2025-03-10T12:00:00.000Z");

  it("gộp theo fp, đếm đủ và cộng hourly đúng giờ", () => {
    const rows: LogLine[] = [
      line({ ts: "2025-03-09T06:00:00.000Z", fp: "fp-a", msg: "cũ" }),
      line({ ts: "2025-03-10T10:10:00.000Z", fp: "fp-a" }),
      line({ ts: "2025-03-10T11:30:00.000Z", fp: "fp-a" }),
      line({ ts: "2025-03-10T11:50:00.000Z", fp: "fp-a", msg: "mới" }),
    ];

    const groups = groupErrors(rows, now);

    expect(groups).toHaveLength(1);
    const group = groups[0]!;
    expect(group.count).toBe(4);
    expect(group.firstSeen).toBe("2025-03-09T06:00:00.000Z");
    expect(group.lastSeen).toBe("2025-03-10T11:50:00.000Z");
    expect(group.msg).toBe("mới");
    expect(group.latest.ts).toBe("2025-03-10T11:50:00.000Z");
    expect(group.hourly).toHaveLength(24);
    expect(group.hourly.reduce((sum, value) => sum + value, 0)).toBe(3);
    expect(group.hourly[23]).toBe(2);
    expect(group.hourly[22]).toBe(1);
  });

  it("bỏ dòng không có fp hoặc không phải error/warn", () => {
    const khongFp: LogLine = {
      ts: "2025-03-10T11:00:00.000Z",
      level: "error",
      source: "api",
      msg: "không fp",
      version: "test",
    };
    const rows: LogLine[] = [
      khongFp,
      line({ fp: "fp-info", level: "info", ts: "2025-03-10T11:00:00.000Z" }),
      line({ fp: "fp-warn", level: "warn", ts: "2025-03-10T11:00:00.000Z" }),
    ];

    expect(groupErrors(rows, now).map((group) => group.fp)).toEqual(["fp-warn"]);
  });

  it("sắp xếp theo lastSeen giảm dần", () => {
    const rows: LogLine[] = [
      line({ fp: "fp-cu", ts: "2025-03-10T09:00:00.000Z" }),
      line({ fp: "fp-moi", ts: "2025-03-10T11:00:00.000Z" }),
    ];

    expect(groupErrors(rows, now).map((group) => group.fp)).toEqual(["fp-moi", "fp-cu"]);
  });

  it("firstSeenTruncated khi nhóm bắt đầu tại hoặc trước mốc bị cắt", () => {
    const rows: LogLine[] = [line({ ts: "2025-03-01T10:00:00.000Z", fp: "fp-trunc" })];

    const cut = groupErrors(rows, now, { truncatedBefore: "2025-03-01T10:00:00.000Z" });
    expect(cut[0]!.firstSeenTruncated).toBe(true);

    const other = groupErrors(rows, now, { truncatedBefore: "2025-02-01T10:00:00.000Z" });
    expect(other[0]!.firstSeenTruncated).toBe(false);

    const none = groupErrors(rows, now);
    expect(none[0]!.firstSeenTruncated).toBe(false);
  });

  it("cắt firstSeen theo dòng mới nhất của error.log.5", () => {
    const dir = makeDir();
    writeRaw(path.join(dir, "error.log.5"), [
      JSON.stringify(line({ ts: "2025-03-10T08:00:00.000Z", fp: "fp-a", msg: "a cũ" })),
      JSON.stringify(line({ ts: "2025-03-10T09:00:00.000Z", fp: "fp-b", msg: "b cũ" })),
    ]);
    writeRaw(path.join(dir, "error.log"), [
      JSON.stringify(line({ ts: "2025-03-10T11:00:00.000Z", fp: "fp-c", msg: "c" })),
      JSON.stringify(line({ ts: "2025-03-10T12:00:00.000Z", fp: "fp-b", msg: "b mới" })),
    ]);

    const meta = readLogLinesWithMeta(dir, "error.log");
    expect(meta.truncatedBefore).toBe("2025-03-10T09:00:00.000Z");

    const groups = groupErrors(meta.lines, new Date("2025-03-10T13:00:00.000Z"), {
      truncatedBefore: meta.truncatedBefore,
    });
    const byFp = new Map(groups.map((group) => [group.fp, group]));
    expect(byFp.get("fp-a")?.firstSeenTruncated).toBe(true);
    expect(byFp.get("fp-b")?.firstSeenTruncated).toBe(true);
    expect(byFp.get("fp-c")?.firstSeenTruncated).toBe(false);
  });

  it("không có error.log.5 ⇒ truncatedBefore null, không nhóm nào bị cắt", () => {
    const dir = makeDir();
    writeRaw(path.join(dir, "error.log"), [
      JSON.stringify(line({ ts: "2025-03-10T08:00:00.000Z", fp: "fp-a" })),
      JSON.stringify(line({ ts: "2025-03-10T09:00:00.000Z", fp: "fp-b" })),
    ]);

    const meta = readLogLinesWithMeta(dir, "error.log");
    expect(meta.truncatedBefore).toBeNull();

    const groups = groupErrors(meta.lines, new Date("2025-03-10T13:00:00.000Z"), {
      truncatedBefore: meta.truncatedBefore,
    });
    expect(groups.every((group) => group.firstSeenTruncated === false)).toBe(true);
  });
});

describe("filterLogs", () => {
  const rows: LogLine[] = [
    line({ level: "info", ts: "2025-03-10T09:00:00.000Z", msg: "info" }),
    line({ level: "warn", ts: "2025-03-10T10:00:00.000Z", msg: "warn", requestId: "req-42" }),
    line({ level: "error", ts: "2025-03-10T11:00:00.000Z", msg: "error" }),
  ];

  it("mỗi mức lọc đúng phạm vi", () => {
    expect(filterLogs(rows, { level: "all" })).toHaveLength(3);
    expect(filterLogs(rows, { level: "info" })).toHaveLength(3);
    expect(filterLogs(rows, { level: "warn" }).map((row) => row.msg)).toEqual(["warn", "error"]);
    expect(filterLogs(rows, { level: "error" }).map((row) => row.msg)).toEqual(["error"]);
  });

  it("q khớp requestId, không phân biệt hoa thường", () => {
    const found = filterLogs(rows, { level: "all", q: "REQ-4" });
    expect(found.map((row) => row.msg)).toEqual(["warn"]);
  });

  it("lọc theo khoảng thời gian", () => {
    const found = filterLogs(rows, {
      level: "all",
      from: new Date("2025-03-10T09:30:00.000Z"),
      to: new Date("2025-03-10T10:30:00.000Z"),
    });
    expect(found.map((row) => row.msg)).toEqual(["warn"]);
  });
});

describe("paginate", () => {
  const rows: LogLine[] = Array.from({ length: 450 }, (_, index) => line({ msg: `dòng ${index}` }));

  it("450 dòng ⇒ 200/200/50, cursor cuối null", () => {
    const first = paginate(rows, null);
    expect(first.items).toHaveLength(200);
    expect(first.nextCursor).toBe("200");

    const second = paginate(rows, first.nextCursor);
    expect(second.items).toHaveLength(200);
    expect(second.nextCursor).toBe("400");

    const third = paginate(rows, second.nextCursor);
    expect(third.items).toHaveLength(50);
    expect(third.nextCursor).toBeNull();
  });

  it("cursor không hợp lệ ⇒ bắt đầu từ 0", () => {
    expect(paginate(rows, "abc").items).toHaveLength(200);
    expect(paginate(rows, "-1").items[0]?.msg).toBe("dòng 0");
  });
});

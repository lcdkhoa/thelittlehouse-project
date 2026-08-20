import { describe, expect, it } from "vitest";
import { buildVtt, formatVttTime } from "./asr-vtt";

describe("formatVttTime", () => {
  it("đệm đủ HH:MM:SS.mmm khi dưới một giờ", () => {
    expect(formatVttTime(3.14)).toBe("00:00:03.140");
  });

  // Đây là lỗi ĐO ĐƯỢC của `result.vtt` ngày 2026-08-19: model in "60:03.140", tức
  // phút = 60 trong dạng MM:SS. WebVTT đòi HH:MM:SS.mmm khi vượt một giờ và phần phút
  // phải nằm trong 00–59, nên chuỗi của model không parse được.
  it("tràn sang trường GIỜ sau mốc 60 phút", () => {
    expect(formatVttTime(3603.14)).toBe("01:00:03.140");
  });

  it("xử lý được đầu vào nhiều giờ", () => {
    expect(formatVttTime(7325.5)).toBe("02:02:05.500");
  });

  it("kẹp mốc âm về 0", () => {
    expect(formatVttTime(-1)).toBe("00:00:00.000");
  });

  it("LÀM TRÒN mili giây chứ không cắt cụt", () => {
    expect(formatVttTime(1.0009)).toBe("00:00:01.001");
  });

  it("làm tròn lên đúng khi tràn qua mốc giây", () => {
    expect(formatVttTime(1.9999)).toBe("00:00:02.000");
  });

  it("0 giây cho đúng mốc gốc", () => {
    expect(formatVttTime(0)).toBe("00:00:00.000");
  });
});

describe("buildVtt", () => {
  it("in header WEBVTT và một cue cho mỗi segment", () => {
    expect(buildVtt([{ start: 0, end: 1.5, text: "Xin chao" }])).toBe(
      "WEBVTT\n\n00:00:00.000 --> 00:00:01.500\nXin chao\n",
    );
  });

  it("hai segment cách nhau bằng một dòng trống", () => {
    expect(
      buildVtt([
        { start: 0, end: 1, text: "a" },
        { start: 1, end: 2, text: "b" },
      ]),
    ).toBe("WEBVTT\n\n00:00:00.000 --> 00:00:01.000\na\n\n00:00:01.000 --> 00:00:02.000\nb\n");
  });

  // Cue dài bằng 0 đã ĐO ĐƯỢC trong `result.vtt`: "60:03.140 --> 60:03.140".
  it("bỏ cue dài bằng 0", () => {
    expect(buildVtt([{ start: 2, end: 2, text: "x" }])).toBe("WEBVTT\n");
  });

  it("bỏ cue có end trước start", () => {
    expect(buildVtt([{ start: 5, end: 4, text: "x" }])).toBe("WEBVTT\n");
  });

  it("bỏ cue rỗng", () => {
    expect(buildVtt([{ start: 0, end: 1, text: "   " }])).toBe("WEBVTT\n");
  });

  it("cắt khoảng trắng mà model đặt trước mỗi segment", () => {
    expect(buildVtt([{ start: 0, end: 1, text: "  Xin chao  " }])).toContain("\nXin chao\n");
  });

  // Một dòng trống bên trong cue sẽ KẾT THÚC cue đó theo chuẩn WebVTT, tức phần chữ
  // còn lại bị đọc thành mốc thời gian rác.
  it("gộp xuống dòng bên trong segment để nó không tách cue", () => {
    expect(buildVtt([{ start: 0, end: 1, text: "a\n\nb" }])).toContain("\na b\n");
  });

  it("trả tài liệu chỉ có header khi danh sách rỗng", () => {
    expect(buildVtt([])).toBe("WEBVTT\n");
  });

  it("bỏ segment có số không hữu hạn thay vì in ra NaN", () => {
    expect(buildVtt([{ start: NaN, end: 1, text: "x" }])).toBe("WEBVTT\n");
    expect(buildVtt([{ start: 0, end: Infinity, text: "x" }])).toBe("WEBVTT\n");
  });

  it("giữ segment hợp lệ và chỉ bỏ segment xấu nằm giữa", () => {
    const out = buildVtt([
      { start: 0, end: 1, text: "giu lai" },
      { start: 1, end: 1, text: "bo di" },
      { start: 2, end: 3, text: "giu tiep" },
    ]);
    expect(out).toContain("giu lai");
    expect(out).toContain("giu tiep");
    expect(out).not.toContain("bo di");
  });

  it("mốc vượt một giờ trong cue thật cũng ra đúng dạng giờ", () => {
    expect(buildVtt([{ start: 3606.36, end: 3608.6, text: "cuoi bai" }])).toBe(
      "WEBVTT\n\n01:00:06.360 --> 01:00:08.600\ncuoi bai\n",
    );
  });
});

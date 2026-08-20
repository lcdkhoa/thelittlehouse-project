/**
 * Dựng WebVTT từ `segments[]` của Workers AI — THUẦN: không Prisma, không React,
 * không `server-only`. Đo được rồi mới viết, xem D-394.
 *
 * Vì sao KHÔNG dùng `result.vtt` mà model đã trả sẵn (ba lỗi đo ngày 2026-08-19):
 *   1. Qua mốc 60 phút nó in `60:03.140`, tức phút = 60 trong dạng `MM:SS`. WebVTT
 *      bắt buộc `HH:MM:SS.mmm` khi vượt một giờ, và phần phút phải nằm trong 00–59.
 *   2. Nó chứa cue dài bằng 0 (`60:03.140 --> 60:03.140`).
 *   3. Mỗi cue chỉ MỘT TỪ — 634 từ cho 10 phút audio — không đọc được như phụ đề.
 *
 * `segments[]` thì đúng và đủ: segment cuối của tệp 3.610 giây đo được là
 * `{ start: 3606.36, end: 3608.6 }`.
 *
 * Ghi chú về mốc 60 phút: `PROBE.md` từng coi lỗi định dạng này là "ảnh hưởng gần như
 * bằng 0" vì tin rằng 3.600 giây là trần cứng của model. Đo lại 2026-08-19: **không
 * phải** — tệp 3.610 giây trả 200. Nên hàm này phải tự sinh trường giờ.
 */

export interface AsrSegment {
  start: number;
  end: number;
  text: string;
}

/**
 * Giây → `HH:MM:SS.mmm`.
 *
 * Mốc âm bị kẹp về 0. Mili giây **làm tròn** chứ không cắt cụt, và phép làm tròn chạy
 * TRƯỚC khi tách giờ/phút/giây — làm ngược lại thì 1,9999 s ra `00:00:01.1000`.
 */
export function formatVttTime(seconds: number): string {
  const total = Math.max(0, Math.round(seconds * 1000));
  const ms = total % 1000;
  const s = Math.floor(total / 1000) % 60;
  const m = Math.floor(total / 60000) % 60;
  const h = Math.floor(total / 3600000);
  const p = (n: number, w = 2) => String(n).padStart(w, "0");
  return `${p(h)}:${p(m)}:${p(s)}.${p(ms, 3)}`;
}

/**
 * Dựng tài liệu WebVTT. Danh sách rỗng — hoặc mọi segment đều bị loại — vẫn trả một
 * tài liệu hợp lệ chỉ có header, chứ không trả chuỗi rỗng: một tệp `.vtt` rỗng làm
 * trình phát báo lỗi tải phụ đề.
 */
export function buildVtt(segments: AsrSegment[]): string {
  const cues: string[] = [];
  for (const seg of segments) {
    if (!Number.isFinite(seg.start) || !Number.isFinite(seg.end)) continue;
    if (seg.end <= seg.start) continue;
    // Một DÒNG TRỐNG bên trong cue kết thúc cue đó theo chuẩn WebVTT, nên phần chữ
    // còn lại sẽ bị đọc thành mốc thời gian rác. Ép cả segment về một dòng.
    const text = seg.text.replace(/\s+/g, " ").trim();
    if (!text) continue;
    cues.push(`${formatVttTime(seg.start)} --> ${formatVttTime(seg.end)}\n${text}\n`);
  }
  return cues.length === 0 ? "WEBVTT\n" : `WEBVTT\n\n${cues.join("\n")}`;
}

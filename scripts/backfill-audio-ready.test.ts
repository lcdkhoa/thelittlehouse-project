import { describe, expect, it } from "vitest";
import { decideAudioReady } from "./backfill-audio-ready";

describe("decideAudioReady", () => {
  it("đủ handle và object có thật ⇒ READY", () => {
    expect(
      decideAudioReady({
        providerKey: "audio/a.mp3",
        url: "https://r2/a.mp3",
        objectPresent: true,
      }),
    ).toEqual({ ready: true });
  });

  // `objectExists` chỉ trả false khi R2 nói không có; mọi lỗi S3 khác nó NÉM. Nên
  // false ở đây thật sự nghĩa là bits không tồn tại — không được đóng dấu READY.
  it("object không tồn tại ⇒ KHÔNG đóng dấu", () => {
    expect(
      decideAudioReady({
        providerKey: "audio/a.mp3",
        url: "https://r2/a.mp3",
        objectPresent: false,
      }),
    ).toEqual({ ready: false, reason: "no-object" });
  });

  it("thiếu providerKey ⇒ không có gì để hỏi R2 ⇒ KHÔNG đóng dấu", () => {
    expect(
      decideAudioReady({ providerKey: null, url: "https://r2/a.mp3", objectPresent: true }),
    ).toEqual({ ready: false, reason: "missing-handle" });
  });

  it("thiếu url ⇒ không bài học nào trỏ vào được ⇒ KHÔNG đóng dấu", () => {
    expect(
      decideAudioReady({ providerKey: "audio/a.mp3", url: null, objectPresent: true }),
    ).toEqual({ ready: false, reason: "missing-handle" });
  });

  it("chuỗi rỗng cũng bị coi là thiếu handle, không phải handle hợp lệ", () => {
    expect(decideAudioReady({ providerKey: "", url: "", objectPresent: true })).toEqual({
      ready: false,
      reason: "missing-handle",
    });
  });

  // Thứ tự kiểm phải là handle TRƯỚC, object SAU: thiếu handle thì lý do phải nói
  // đúng chuyện thiếu handle, chứ không đổ cho R2.
  it("thiếu handle VÀ không có object ⇒ lý do là missing-handle", () => {
    expect(decideAudioReady({ providerKey: null, url: null, objectPresent: false })).toEqual({
      ready: false,
      reason: "missing-handle",
    });
  });
});

"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";

export type TrashedMediaMode = "hide" | "badge";
export type TrashedMediaState = "ok" | "hide" | "badge";

interface Ctx {
  urls: Set<string>;
  mode: TrashedMediaMode;
}

const TrashedMediaCtx = createContext<Ctx | null>(null);

/**
 * Bao quanh một vùng nội dung để nói: những URL này đang ở thùng rác.
 *
 * `mode` do **BỀ MẶT** quyết định, không phải vai người xem: player truyền
 * `"hide"`, editor truyền `"badge"`. Rẽ theo vai sẽ làm giáo viên đang mô phỏng
 * học sinh chặt (`simulate=1`, D-349) thấy badge của editor thay vì ô trống —
 * đúng lớp lệch D-349 vừa dọn xong.
 */
export function TrashedMediaProvider({
  urls,
  mode,
  children,
}: {
  urls: string[];
  mode: TrashedMediaMode;
  children: ReactNode;
}) {
  const value = useMemo(() => ({ urls: new Set(urls), mode }), [urls, mode]);
  return <TrashedMediaCtx.Provider value={value}>{children}</TrashedMediaCtx.Provider>;
}

/** `"ok"` khi không có provider — mặc định an toàn là hiện ảnh như trước. */
export function useTrashedMedia(src: string): TrashedMediaState {
  const ctx = useContext(TrashedMediaCtx);
  if (!ctx || !src || !ctx.urls.has(src)) return "ok";
  return ctx.mode;
}

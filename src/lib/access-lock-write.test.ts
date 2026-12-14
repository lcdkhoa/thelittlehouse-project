import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/entitlements", () => ({ requireFeatureForTier: vi.fn() }));

import { resolveLockWrite } from "./access-lock-write";
import { requireFeatureForTier } from "@/lib/entitlements";
import { verifyModulePassword } from "@/lib/module-password";

const gate = vi.mocked(requireFeatureForTier);
const D1 = new Date("2026-10-10T00:00:00Z");
const D2 = new Date("2026-10-20T00:00:00Z");
const none = async () => null;
const fromSet = async () => ({ availableFrom: D1, availableUntil: null });

beforeEach(() => vi.clearAllMocks());

describe("resolveLockWrite (BR-8)", () => {
  it("không có trường khoá ⇒ data rỗng, không gác", async () => {
    expect(
      await resolveLockWrite({}, { ownerTier: "free", isAdmin: false, loadCurrent: none }),
    ).toEqual({});
    expect(gate).not.toHaveBeenCalled();
  });

  it("đặt mật khẩu ⇒ gác trên tier CHỦ KHOÁ với isAdmin và băm mật khẩu", async () => {
    const data = await resolveLockWrite(
      { password: "pw" },
      { ownerTier: "premium", isAdmin: false, loadCurrent: none },
    );
    expect(gate).toHaveBeenCalledWith("premium", "module_access_lock", { isAdmin: false });
    expect(verifyModulePassword("pw", data.passwordHash as string)).toBe(true);
  });

  it("chuyển tiếp isAdmin: true tới requireFeatureForTier", async () => {
    await resolveLockWrite(
      { password: "pw" },
      { ownerTier: "free", isAdmin: true, loadCurrent: none },
    );
    expect(gate).toHaveBeenCalledWith("free", "module_access_lock", { isAdmin: true });
  });

  it("gỡ mật khẩu ⇒ không gác, ghi null", async () => {
    expect(
      await resolveLockWrite(
        { password: null },
        { ownerTier: "free", isAdmin: false, loadCurrent: none },
      ),
    ).toEqual({ passwordHash: null });
    expect(gate).not.toHaveBeenCalled();
  });

  it("mốc lịch chuyển null → có giá trị ⇒ gác", async () => {
    await resolveLockWrite(
      { availableFrom: D1 },
      { ownerTier: "free", isAdmin: false, loadCurrent: none },
    );
    expect(gate).toHaveBeenCalledTimes(1);
  });

  it("form gửi lại mốc đã có + gỡ mốc kia ⇒ KHÔNG gác (chủ đã hạ gói vẫn gỡ được)", async () => {
    const data = await resolveLockWrite(
      { availableFrom: D1, availableUntil: null },
      { ownerTier: "free", isAdmin: false, loadCurrent: fromSet },
    );
    expect(gate).not.toHaveBeenCalled();
    expect(data).toEqual({ availableFrom: D1, availableUntil: null });
  });

  it("đổi mốc đã có sang ngày khác ⇒ không gác", async () => {
    await resolveLockWrite(
      { availableFrom: D2 },
      { ownerTier: "free", isAdmin: false, loadCurrent: fromSet },
    );
    expect(gate).not.toHaveBeenCalled();
  });

  describe("cửa sổ hiệu lực khi chỉ gửi MỘT mốc (zod chỉ thấy body)", () => {
    const untilSet = async () => ({ availableFrom: null, availableUntil: D1 });

    it("until mới < from đã lưu ⇒ 400 gắn field availableUntil", async () => {
      const err = await resolveLockWrite(
        { availableUntil: new Date("2026-10-01T00:00:00Z") },
        { ownerTier: "free", isAdmin: false, loadCurrent: fromSet },
      ).catch((e) => e);
      expect(err).toMatchObject({
        message: "teach.module.scheduleWindowInvalid",
        status: 400,
        field: "availableUntil",
      });
    });

    it("from mới > until đã lưu ⇒ 400 gắn field availableUntil", async () => {
      const err = await resolveLockWrite(
        { availableFrom: D2 },
        { ownerTier: "free", isAdmin: false, loadCurrent: untilSet },
      ).catch((e) => e);
      expect(err).toMatchObject({ status: 400, field: "availableUntil" });
    });

    it("mốc mới nằm đúng phía ⇒ qua", async () => {
      const data = await resolveLockWrite(
        { availableUntil: D2 },
        { ownerTier: "free", isAdmin: false, loadCurrent: fromSet },
      );
      expect(data).toEqual({ availableUntil: D2 });
    });

    it("gỡ một mốc (null) ⇒ không đọc hàng hiện tại, không lỗi", async () => {
      const load = vi.fn(fromSet);
      await resolveLockWrite(
        { availableUntil: null },
        { ownerTier: "free", isAdmin: false, loadCurrent: load },
      );
      expect(load).not.toHaveBeenCalled();
    });

    it("gửi cả hai mốc ⇒ để zod lo, không đọc hàng hiện tại", async () => {
      const load = vi.fn(fromSet);
      await resolveLockWrite(
        { availableFrom: D1, availableUntil: D2 },
        { ownerTier: "free", isAdmin: false, loadCurrent: load },
      );
      expect(load).toHaveBeenCalledTimes(1); // chỉ cho nhánh gác tier (không tăng thêm)
    });
  });

  it("cổng ném ⇒ lỗi lan ra, không trả data", async () => {
    gate.mockRejectedValueOnce(new Error("FEATURE_LOCKED"));
    await expect(
      resolveLockWrite(
        { password: "pw" },
        { ownerTier: "free", isAdmin: false, loadCurrent: none },
      ),
    ).rejects.toThrow("FEATURE_LOCKED");
  });
});

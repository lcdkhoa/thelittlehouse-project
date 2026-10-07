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
    expect(await resolveLockWrite({}, { ownerTier: "free", loadCurrent: none })).toEqual({});
    expect(gate).not.toHaveBeenCalled();
  });

  it("đặt mật khẩu ⇒ gác trên tier CHỦ KHOÁ và băm mật khẩu", async () => {
    const data = await resolveLockWrite(
      { password: "pw" },
      { ownerTier: "premium", loadCurrent: none },
    );
    expect(gate).toHaveBeenCalledWith("premium", "module_access_lock");
    expect(verifyModulePassword("pw", data.passwordHash as string)).toBe(true);
  });

  it("gỡ mật khẩu ⇒ không gác, ghi null", async () => {
    expect(
      await resolveLockWrite({ password: null }, { ownerTier: "free", loadCurrent: none }),
    ).toEqual({ passwordHash: null });
    expect(gate).not.toHaveBeenCalled();
  });

  it("mốc lịch chuyển null → có giá trị ⇒ gác", async () => {
    await resolveLockWrite({ availableFrom: D1 }, { ownerTier: "free", loadCurrent: none });
    expect(gate).toHaveBeenCalledTimes(1);
  });

  it("form gửi lại mốc đã có + gỡ mốc kia ⇒ KHÔNG gác (chủ đã hạ gói vẫn gỡ được)", async () => {
    const data = await resolveLockWrite(
      { availableFrom: D1, availableUntil: null },
      { ownerTier: "free", loadCurrent: fromSet },
    );
    expect(gate).not.toHaveBeenCalled();
    expect(data).toEqual({ availableFrom: D1, availableUntil: null });
  });

  it("đổi mốc đã có sang ngày khác ⇒ không gác", async () => {
    await resolveLockWrite({ availableFrom: D2 }, { ownerTier: "free", loadCurrent: fromSet });
    expect(gate).not.toHaveBeenCalled();
  });

  it("cổng ném ⇒ lỗi lan ra, không trả data", async () => {
    gate.mockRejectedValueOnce(new Error("FEATURE_LOCKED"));
    await expect(
      resolveLockWrite({ password: "pw" }, { ownerTier: "free", loadCurrent: none }),
    ).rejects.toThrow("FEATURE_LOCKED");
  });
});

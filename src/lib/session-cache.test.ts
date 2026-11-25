import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

const { refreshUserSessions } = vi.hoisted(() => ({
  refreshUserSessions: vi.fn(),
}));

vi.mock("@/lib/auth-server", () => ({
  auth: {
    $context: Promise.resolve({ internalAdapter: { refreshUserSessions } }),
  },
}));

import { refreshUserSessionCache } from "./session-cache";

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
});

describe("refreshUserSessionCache", () => {
  it("looks up the user and refreshes the Better Auth session cache", async () => {
    const user = { id: "u1", email: "a@b.com", tier: "premium" };
    prismaMock.user.findUnique.mockResolvedValue(user);
    refreshUserSessions.mockResolvedValue(undefined);

    await refreshUserSessionCache("u1");

    expect(prismaMock.user.findUnique).toHaveBeenCalledWith({ where: { id: "u1" } });
    expect(refreshUserSessions).toHaveBeenCalledWith(user);
  });

  it("no-ops when the user no longer exists", async () => {
    prismaMock.user.findUnique.mockResolvedValue(null);

    await refreshUserSessionCache("ghost");

    expect(refreshUserSessions).not.toHaveBeenCalled();
  });

  it("swallows errors from the lookup and logs instead of throwing", async () => {
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    prismaMock.user.findUnique.mockRejectedValue(new Error("db down"));

    await expect(refreshUserSessionCache("u1")).resolves.toBeUndefined();

    expect(consoleSpy).toHaveBeenCalledWith(
      expect.stringContaining("failed to refresh session cache for user u1"),
      expect.any(Error),
    );
    consoleSpy.mockRestore();
  });

  it("swallows errors from refreshUserSessions and logs instead of throwing", async () => {
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    prismaMock.user.findUnique.mockResolvedValue({ id: "u1" });
    refreshUserSessions.mockRejectedValue(new Error("redis down"));

    await expect(refreshUserSessionCache("u1")).resolves.toBeUndefined();

    expect(consoleSpy).toHaveBeenCalled();
    consoleSpy.mockRestore();
  });
});

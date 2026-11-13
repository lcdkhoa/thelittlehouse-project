import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

vi.mock("./prisma", () => ({ prisma: prismaMock }));

const { mockReportError } = vi.hoisted(() => ({ mockReportError: vi.fn() }));
vi.mock("./observability", () => ({ reportError: mockReportError }));

import {
  LOGIN_PATHS,
  loginMethodFromPath,
  normalizeLoginIp,
  recordLoginEvent,
} from "./login-events";

beforeEach(() => {
  resetPrismaMock();
  mockReportError.mockReset();
});

describe("normalizeLoginIp", () => {
  it("converts empty strings, whitespace, null, or undefined to null", () => {
    expect(normalizeLoginIp("")).toBeNull();
    expect(normalizeLoginIp("   ")).toBeNull();
    expect(normalizeLoginIp(null)).toBeNull();
    expect(normalizeLoginIp(undefined)).toBeNull();
  });

  it("preserves valid IP strings", () => {
    expect(normalizeLoginIp("192.168.1.1")).toBe("192.168.1.1");
    expect(normalizeLoginIp("2001:0db8:0000:0000:0000:0000:0000:0000")).toBe(
      "2001:0db8:0000:0000:0000:0000:0000:0000",
    );
  });
});

describe("loginMethodFromPath", () => {
  it("resolves known Better Auth endpoint paths to specific login methods", () => {
    expect(loginMethodFromPath(LOGIN_PATHS.EMAIL_PASSWORD)).toBe("password");
    expect(loginMethodFromPath("/sign-in/email")).toBe("password");

    expect(loginMethodFromPath(LOGIN_PATHS.GOOGLE_CALLBACK)).toBe("google");
    expect(loginMethodFromPath("/callback/google")).toBe("google");
    expect(loginMethodFromPath("/callback/:id")).toBe("google");

    expect(loginMethodFromPath(LOGIN_PATHS.MAGIC_LINK_VERIFY)).toBe("magic-link");
    expect(loginMethodFromPath("/magic-link/verify")).toBe("magic-link");

    expect(loginMethodFromPath(LOGIN_PATHS.EMAIL_VERIFICATION)).toBe("email-verification");
    expect(loginMethodFromPath("/verify-email")).toBe("email-verification");

    expect(loginMethodFromPath(LOGIN_PATHS.ONE_TIME_TOKEN_VERIFY)).toBe("one-time-token");
    expect(loginMethodFromPath("/one-time-token/verify")).toBe("one-time-token");
  });

  it("falls back to 'other' for missing or unknown paths", () => {
    expect(loginMethodFromPath(undefined)).toBe("other");
    expect(loginMethodFromPath("")).toBe("other");
    expect(loginMethodFromPath("/unknown/endpoint")).toBe("other");
  });
});

describe("recordLoginEvent", () => {
  it("creates a LoginEvent row in Prisma with normalized IP and resolved method", async () => {
    prismaMock.loginEvent.create.mockResolvedValue({ id: "le-1" });

    await recordLoginEvent({
      userId: "u-123",
      ip: "10.0.0.1",
      userAgent: "Mozilla/5.0",
      path: "/sign-in/email",
    });

    expect(prismaMock.loginEvent.create).toHaveBeenCalledWith({
      data: {
        userId: "u-123",
        ip: "10.0.0.1",
        userAgent: "Mozilla/5.0",
        method: "password",
      },
    });
    expect(mockReportError).not.toHaveBeenCalled();
  });

  it("catches Prisma errors and calls reportError without throwing", async () => {
    const error = new Error("DB connection failed");
    prismaMock.loginEvent.create.mockRejectedValue(error);

    await expect(
      recordLoginEvent({
        userId: "u-123",
        ip: "",
        userAgent: null,
        path: undefined,
      }),
    ).resolves.toBeUndefined();

    expect(mockReportError).toHaveBeenCalledWith(error, { source: "auth", level: "warn" });
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

vi.mock("./prisma", () => ({ prisma: prismaMock }));

const { mockReportError } = vi.hoisted(() => ({ mockReportError: vi.fn() }));
vi.mock("./observability", () => ({ reportError: mockReportError }));

import {
  DEVICE_COOKIE,
  LOGIN_PATHS,
  loginMethodFromPath,
  normalizeLoginIp,
  parseDeviceId,
  recordLoginEvent,
} from "./login-events";

beforeEach(() => {
  resetPrismaMock();
  mockReportError.mockReset();
});

describe("DEVICE_COOKIE", () => {
  it("exports the expected cookie name 'lh_did'", () => {
    expect(DEVICE_COOKIE).toBe("lh_did");
  });
});

describe("parseDeviceId", () => {
  it("accepts valid lowercase, uppercase, and mixed-case UUIDs and normalizes them to lowercase", () => {
    const lower = "12345678-1234-4234-8234-123456789abc";
    const upper = "12345678-1234-4234-8234-123456789ABC";
    const mixed = "12345678-1234-4234-8234-123456789aBc";

    expect(parseDeviceId(lower)).toBe(lower);
    expect(parseDeviceId(upper)).toBe(lower);
    expect(parseDeviceId(mixed)).toBe(lower);
  });

  it("trims surrounding whitespace on valid UUIDs", () => {
    const uuid = "12345678-1234-4234-8234-123456789abc";
    expect(parseDeviceId(`  ${uuid}  `)).toBe(uuid);
  });

  it("returns null for non-string, null, undefined, or empty values", () => {
    expect(parseDeviceId(null)).toBeNull();
    expect(parseDeviceId(undefined)).toBeNull();
    expect(parseDeviceId("")).toBeNull();
    expect(parseDeviceId("   ")).toBeNull();
    expect(parseDeviceId(123 as unknown as string)).toBeNull();
  });

  it("returns null for malformed, garbage, or invalid characters", () => {
    expect(parseDeviceId("not-a-uuid")).toBeNull();
    expect(parseDeviceId("12345678123442348234123456789abc")).toBeNull(); // missing dashes
    expect(parseDeviceId("12345678-1234-4234-8234-123456789abg")).toBeNull(); // 'g' is invalid hex
    expect(parseDeviceId("12345678-1234-4234-8234")).toBeNull(); // too short
  });

  it("returns null for UUIDs with extra characters or exceeding 36 characters", () => {
    expect(parseDeviceId("12345678-1234-4234-8234-123456789abc-extra")).toBeNull();
    expect(parseDeviceId("12345678-1234-4234-8234-123456789abc1")).toBeNull();
    expect(parseDeviceId("a".repeat(100))).toBeNull();
  });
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

    expect(loginMethodFromPath(LOGIN_PATHS.DEVICE_LINK_CLAIM)).toBe("one-time-token");
    expect(loginMethodFromPath("/device-link/claim")).toBe("one-time-token");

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
  it("creates a LoginEvent row in Prisma with normalized IP, resolved method, and parsed deviceId", async () => {
    prismaMock.loginEvent.create.mockResolvedValue({ id: "le-1" });

    await recordLoginEvent({
      userId: "u-123",
      ip: "10.0.0.1",
      userAgent: "Mozilla/5.0",
      deviceId: "12345678-1234-4234-8234-123456789ABC",
      path: "/sign-in/email",
    });

    expect(prismaMock.loginEvent.create).toHaveBeenCalledWith({
      data: {
        userId: "u-123",
        ip: "10.0.0.1",
        userAgent: "Mozilla/5.0",
        deviceId: "12345678-1234-4234-8234-123456789abc",
        method: "password",
      },
    });
    expect(mockReportError).not.toHaveBeenCalled();
  });

  it("passes null deviceId when omitted or invalid", async () => {
    prismaMock.loginEvent.create.mockResolvedValue({ id: "le-2" });

    await recordLoginEvent({
      userId: "u-123",
      deviceId: "garbage-id",
    });

    expect(prismaMock.loginEvent.create).toHaveBeenCalledWith({
      data: {
        userId: "u-123",
        ip: null,
        userAgent: null,
        deviceId: null,
        method: "other",
      },
    });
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

import { describe, expect, it, vi } from "vitest";

/**
 * Tests cho GET /api/health — liveness probe của Docker healthcheck.
 * KHÔNG chạm DB: một cú chớp mạng tới Supabase không được phép làm Docker
 * giết container.
 */

// api-helpers import chuyền tới @/lib/auth → auth-server → prisma; mock để đồ
// thị module không đòi DATABASE_URL sống lúc import (cùng khuôn với
// src/app/api/cron/notifications-cleanup/route.test.ts).
vi.mock("@/lib/auth", () => {
  class AuthError extends Error {}
  return { AuthError };
});

vi.mock("@/lib/prisma", () => ({ prisma: {} }));

import { GET } from "./route";

describe("GET /api/health", () => {
  it("trả 200 với status ok", async () => {
    const res = await GET();
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data.status).toBe("ok");
  });

  it("trả uptime là số không âm và version hợp lệ", async () => {
    const res = await GET();
    const body = await res.json();
    expect(typeof body.data.uptime).toBe("number");
    expect(body.data.uptime).toBeGreaterThanOrEqual(0);
    expect(typeof body.data.version).toBe("string");
    expect(body.data.version).toBeTruthy();
  });

  it("KHÔNG truy vấn DB — prisma bị mock rỗng mà vẫn 200", async () => {
    // prisma được mock thành {} ở trên: mọi lời gọi prisma.* sẽ ném TypeError.
    // Test này xanh chính là bằng chứng route không chạm DB.
    const res = await GET();
    expect(res.status).toBe(200);
  });

  // ─── Cờ cấu hình (D-401) ────────────────────────────────────────────────
  // Endpoint này public qua Cloudflare tunnel, nên nó CHỈ được trả một cờ.
  // Danh sách tên biến thiếu nằm ở log container, không ở đây.
  describe("cờ config", () => {
    it("trả 'incomplete' khi còn biến bắt buộc chưa đặt", async () => {
      vi.resetModules();
      vi.doMock("@/lib/env-requirements", () => ({
        checkEnv: () => ({
          ok: false,
          missing: [{ id: "app.url", anyOf: ["NEXT_PUBLIC_APP_URL"] }],
          missingCritical: [{ id: "app.url", anyOf: ["NEXT_PUBLIC_APP_URL"] }],
          clientGaps: [],
        }),
      }));
      const { GET: GETReloaded } = await import("./route");

      const body = await (await GETReloaded()).json();

      expect(body.data.config).toBe("incomplete");
      // Không được lộ tên biến ra ngoài Internet.
      expect(JSON.stringify(body)).not.toMatch(/NEXT_PUBLIC_APP_URL/);
      vi.doUnmock("@/lib/env-requirements");
    });

    it("trả 'ok' khi cấu hình đầy đủ", async () => {
      vi.resetModules();
      vi.doMock("@/lib/env-requirements", () => ({
        checkEnv: () => ({ ok: true, missing: [], missingCritical: [], clientGaps: [] }),
      }));
      const { GET: GETReloaded } = await import("./route");

      const body = await (await GETReloaded()).json();

      expect(body.data.config).toBe("ok");
      vi.doUnmock("@/lib/env-requirements");
    });

    it("vẫn trả status ok khi cấu hình thiếu — probe đo tiến trình sống, không đo cấu hình", async () => {
      vi.resetModules();
      vi.doMock("@/lib/env-requirements", () => ({
        checkEnv: () => ({ ok: false, missing: [], missingCritical: [], clientGaps: [] }),
      }));
      const { GET: GETReloaded } = await import("./route");

      const res = await GETReloaded();
      const body = await res.json();

      // Nếu probe đỏ theo cấu hình, Docker sẽ giết và dựng lại container liên
      // tục — biến một tính năng hỏng thành downtime toàn trang.
      expect(res.status).toBe(200);
      expect(body.data.status).toBe("ok");
      vi.doUnmock("@/lib/env-requirements");
    });
  });
});

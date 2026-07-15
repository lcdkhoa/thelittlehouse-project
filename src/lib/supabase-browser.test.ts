import { beforeEach, describe, expect, it, vi } from "vitest";

const { createClient } = vi.hoisted(() => ({ createClient: vi.fn() }));
vi.mock("@supabase/supabase-js", () => ({ createClient }));

const ORIGINAL_ENV = { ...process.env };

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  process.env = { ...ORIGINAL_ENV };
  delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
});

describe("getSupabaseBrowser", () => {
  it("returns null when env vars are not set", async () => {
    const { getSupabaseBrowser } = await import("./supabase-browser");
    expect(getSupabaseBrowser()).toBeNull();
    expect(createClient).not.toHaveBeenCalled();
  });

  it("returns null when only the URL is set", async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://x.supabase.co";
    const { getSupabaseBrowser } = await import("./supabase-browser");
    expect(getSupabaseBrowser()).toBeNull();
  });

  it("creates a client with realtime-appropriate auth options when both env vars are set", async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://x.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-key";
    const fakeClient = { channel: vi.fn() };
    createClient.mockReturnValue(fakeClient);

    const { getSupabaseBrowser } = await import("./supabase-browser");
    const client = getSupabaseBrowser();
    expect(client).toBe(fakeClient);
    expect(createClient).toHaveBeenCalledWith("https://x.supabase.co", "anon-key", {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
  });

  it("caches the client as a singleton across calls", async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://x.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-key";
    createClient.mockReturnValue({ channel: vi.fn() });

    const { getSupabaseBrowser } = await import("./supabase-browser");
    const a = getSupabaseBrowser();
    const b = getSupabaseBrowser();
    expect(a).toBe(b);
    expect(createClient).toHaveBeenCalledTimes(1);
  });
});

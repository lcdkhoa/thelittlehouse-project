import { mkdtempSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  DEFAULT_MODELS,
  buildUserPrompt,
  callOrca,
  createSseAccumulator,
  maskSecret,
  parseModels,
  parsePositiveInt,
  resolveApiKey,
} from "./call";

/** Luồng SSE THẬT chụp từ OrcaRouter ngày 2026-11-30 (deepseek-v4.1-flash, có chunk `reasoning`). */
const FIX = path.join(__dirname, "fixtures");
const SSE_STOP = readFileSync(path.join(FIX, "sse-stop.txt"));
const SSE_LENGTH = readFileSync(path.join(FIX, "sse-length.txt"));
const KEY = "sk-orca-TEST-1234567890abcdef";

const tmp = () => realpathSync(mkdtempSync(path.join(tmpdir(), "orca-call-")));

function streamOf(bytes: Buffer, chunkSize = 7): ReadableStream<Uint8Array> {
  return new ReadableStream({
    start(c) {
      for (let i = 0; i < bytes.length; i += chunkSize)
        c.enqueue(new Uint8Array(bytes.subarray(i, i + chunkSize)));
      c.close();
    },
  });
}

function accumulate(bytes: Buffer, chunkSize: number) {
  const acc = createSseAccumulator();
  const dec = new TextDecoder();
  for (let i = 0; i < bytes.length; i += chunkSize)
    acc.push(dec.decode(bytes.subarray(i, i + chunkSize), { stream: true }));
  acc.push(dec.decode());
  return acc.end();
}

describe("createSseAccumulator — luồng thật", () => {
  it.each([1, 7, 64, 100_000])("cắt chunk %i byte vẫn ra cùng kết quả", (size) => {
    const s = accumulate(SSE_STOP, size);
    expect(s.content).toBe("OK diff");
    expect(s.finish).toBe("stop");
    expect(s.model).toBe("deepseek-v4.1-flash");
    expect(s.usage).toMatchObject({ total_tokens: 51 });
  });

  it("không cộng `reasoning` vào nội dung", () => {
    expect(accumulate(SSE_STOP, 1).content).not.toContain("need answer");
  });

  it("cạn max_tokens: finish `length`, nội dung rỗng", () => {
    const s = accumulate(SSE_LENGTH, 13);
    expect(s).toMatchObject({ content: "", finish: "length" });
  });

  it("luồng KHÔNG kết thúc bằng `\\n` vẫn đọc được dòng cuối (bug 4 của D-455)", () => {
    const text = SSE_STOP.toString("utf8");
    const cut = Buffer.from(text.slice(0, text.lastIndexOf("\n\ndata: [DONE]")));
    expect(cut.toString().endsWith("}")).toBe(true);
    expect(accumulate(cut, 5).usage).toMatchObject({ total_tokens: 51 });
  });

  it("chữ nhiều byte bị cắt giữa chunk không vỡ", () => {
    const ev = (c: string) =>
      `data: ${JSON.stringify({ choices: [{ delta: { content: c } }] })}\n\n`;
    const bytes = Buffer.from(ev("Thêm ") + ev("hàm mới ⇒ xong"));
    expect(accumulate(bytes, 1).content).toBe("Thêm hàm mới ⇒ xong");
  });

  it("dòng rác / không phải `data:` bị bỏ qua; sự kiện lỗi được ghi nhận", () => {
    const acc = createSseAccumulator();
    acc.push(': keep-alive\ndata: {broken\ndata: {"error":{"message":"boom"}}\n');
    expect(acc.end().error).toEqual({ message: "boom" });
  });
});

describe("resolveApiKey", () => {
  const cfg = (home: string, v: string) =>
    writeFileSync(
      path.join(home, ".claude.json"),
      JSON.stringify({ mcpServers: { orcarouter: { env: { ORCAROUTER_API_KEY: v } } } }),
    );

  it("thứ tự: env → .env.local → .env → ~/.claude.json", () => {
    const repo = tmp();
    const home = tmp();
    cfg(home, "from-cfg");
    expect(resolveApiKey({ env: {}, repoDir: repo, homeDir: home })).toEqual({
      key: "from-cfg",
      source: "~/.claude.json",
    });
    writeFileSync(path.join(repo, ".env"), "ORCAROUTER_API_KEY=from-env-file\n");
    expect(resolveApiKey({ env: {}, repoDir: repo, homeDir: home }).source).toBe(".env");
    writeFileSync(path.join(repo, ".env.local"), 'ORCAROUTER_API_KEY="from-local"\n');
    expect(resolveApiKey({ env: {}, repoDir: repo, homeDir: home })).toEqual({
      key: "from-local",
      source: ".env.local",
    });
    expect(
      resolveApiKey({ env: { ORCAROUTER_API_KEY: " from-env " }, repoDir: repo, homeDir: home }),
    ).toEqual({
      key: "from-env",
      source: "env",
    });
  });

  it("giá trị rỗng/khoảng trắng hoặc placeholder `${…}` coi như không có", () => {
    const repo = tmp();
    const home = tmp();
    writeFileSync(path.join(repo, ".env.local"), "ORCAROUTER_API_KEY=\n");
    cfg(home, "${ORCAROUTER_API_KEY}");
    expect(() =>
      resolveApiKey({ env: { ORCAROUTER_API_KEY: "   " }, repoDir: repo, homeDir: home }),
    ).toThrow(/Không thấy ORCAROUTER_API_KEY/);
  });

  it("~/.claude.json hỏng ⇒ không ném lỗi JSON, báo thiếu khoá", () => {
    const home = tmp();
    writeFileSync(path.join(home, ".claude.json"), "{not json");
    expect(() => resolveApiKey({ env: {}, repoDir: tmp(), homeDir: home })).toThrow(/Không thấy/);
  });
});

describe("parseModels / parsePositiveInt — biến rỗng không lọt qua", () => {
  it.each([undefined, "", " , ,"])("ORCA_MODELS=%j ⇒ mặc định", (raw) => {
    expect(parseModels(raw)).toEqual(DEFAULT_MODELS);
  });
  it("tách, bỏ khoảng trắng", () => {
    expect(parseModels(" a/b , c/d ")).toEqual(["a/b", "c/d"]);
  });
  it.each([undefined, "", "  "])("%j ⇒ giá trị mặc định", (raw) => {
    expect(parsePositiveInt("X", raw, 42)).toBe(42);
  });
  it.each(["0", "-1", "abc", "1.5"])("%j ⇒ ném", (raw) => {
    expect(() => parsePositiveInt("ORCA_MAX_TOKENS", raw, 42)).toThrow(/ORCA_MAX_TOKENS/);
  });
  it("số hợp lệ", () => {
    expect(parsePositiveInt("X", " 160000 ", 1)).toBe(160000);
  });
});

describe("maskSecret", () => {
  it("che khoá và mọi Bearer token", () => {
    expect(maskSecret(`bad header Authorization: Bearer ${KEY} (${KEY})`, KEY)).toBe(
      "bad header Authorization: Bearer *** (***)",
    );
    expect(maskSecret("Bearer abcdefghijkl", "")).toBe("Bearer ***");
  });
});

describe("buildUserPrompt", () => {
  it("gửi nguyên nội dung file, file chưa có ⇒ đánh dấu", () => {
    const repo = tmp();
    writeFileSync(path.join(repo, "a.ts"), "export const a = 1;\n");
    const p = buildUserPrompt("BRIEF", repo, ["a.ts", "src/new.ts"]);
    expect(p).toContain("BRIEF\n\n# FILES");
    expect(p).toContain(
      "===== FILE: a.ts =====\nexport const a = 1;\n\n===== END FILE: a.ts =====",
    );
    expect(p).toContain("===== FILE: src/new.ts =====\n<<FILE DOES NOT EXIST YET>>");
  });
  it.each([".env.local", "sub/.env", "../outside.ts", "C:\\x.ts"])("từ chối gửi %s", (f) => {
    expect(() => buildUserPrompt("B", tmp(), [f])).toThrow(/Từ chối/);
  });
});

describe("callOrca", () => {
  const base = { key: KEY, models: ["m1", "m2"], maxTokens: 999, user: "U", idleTimeoutMs: 5_000 };

  it("gửi request stream đúng dạng, trả nội dung từ luồng thật", async () => {
    let sent: RequestInit | undefined;
    const fetchImpl = (async (_url: string, init: RequestInit) => {
      sent = init;
      return new Response(streamOf(SSE_STOP), { status: 200 });
    }) as unknown as typeof fetch;
    const r = await callOrca({ ...base, fetchImpl });
    expect(r).toMatchObject({ status: 200, content: "OK diff", finish: "stop" });
    const body = JSON.parse(String(sent!.body));
    expect(body).toMatchObject({
      model: "m1",
      models: ["m1", "m2"],
      max_tokens: 999,
      stream: true,
    });
    expect(body.messages.map((m: { role: string }) => m.role)).toEqual(["system", "user"]);
    expect((sent!.headers as Record<string, string>).Authorization).toBe(`Bearer ${KEY}`);
  });

  it("HTTP lỗi ⇒ ném, KHÔNG lộ khoá trong message", async () => {
    const fetchImpl = (async () =>
      new Response(`free_rate_limited for key ${KEY}`, { status: 429 })) as unknown as typeof fetch;
    const err = await callOrca({ ...base, fetchImpl }).catch((e: Error) => e);
    expect(String(err)).toMatch(/HTTP 429: free_rate_limited for key \*\*\*/);
    expect(String(err)).not.toContain(KEY);
  });

  it("fetch ném với header trong message ⇒ che khoá", async () => {
    const fetchImpl = (async () => {
      throw new Error(`Invalid header value: Bearer ${KEY}`);
    }) as unknown as typeof fetch;
    const err = await callOrca({ ...base, fetchImpl }).catch((e: Error) => e);
    expect(String(err)).not.toContain(KEY);
  });

  it("im lặng quá ngưỡng ⇒ huỷ với thông báo timeout", async () => {
    const fetchImpl = ((_u: string, init: RequestInit) =>
      new Promise((_res, rej) =>
        init.signal!.addEventListener("abort", () => rej(new Error("aborted"))),
      )) as unknown as typeof fetch;
    await expect(callOrca({ ...base, idleTimeoutMs: 30, fetchImpl })).rejects.toThrow(
      /Không nhận được dữ liệu/,
    );
  });

  /** Luồng thật, mỗi chunk cách nhau `gapMs`; dừng hẳn sau `stallAfter` chunk (nếu có). */
  const pacedFetch = (bytes: Buffer, gapMs: number, stallAfter?: number) =>
    ((_u: string, init: RequestInit) => {
      const parts: Buffer[] = [];
      for (let i = 0; i < bytes.length; i += 300) parts.push(bytes.subarray(i, i + 300));
      const body = new ReadableStream<Uint8Array>({
        async start(c) {
          // Như fetch thật: huỷ request thì luồng body lỗi theo.
          init.signal!.addEventListener("abort", () => c.error(init.signal!.reason));
          for (let i = 0; i < parts.length; i++) {
            if (stallAfter !== undefined && i === stallAfter) return; // treo, không đóng
            await new Promise((r) => setTimeout(r, gapMs));
            if (init.signal!.aborted) return;
            c.enqueue(new Uint8Array(parts[i]));
          }
          c.close();
        },
      });
      return Promise.resolve(new Response(body, { status: 200 }));
    }) as unknown as typeof fetch;

  it("luồng có dữ liệu đều đặn DÀI hơn ngưỡng im lặng vẫn chạy xong (đồng hồ được đặt lại mỗi chunk)", async () => {
    // 7 chunk × 30 ms ≈ 210 ms tổng > ngưỡng im lặng 150 ms: chỉ xong được nếu mỗi chunk đặt lại
    // đồng hồ. Khoảng cách 30 ms so với 150 ms ⇒ dư 5 lần cho máy CI chậm.
    const r = await callOrca({ ...base, idleTimeoutMs: 150, fetchImpl: pacedFetch(SSE_STOP, 30) });
    expect(r.content).toBe("OK diff");
  });

  it("luồng treo GIỮA chừng (đã có header + vài chunk) ⇒ huỷ với thông báo timeout", async () => {
    await expect(
      callOrca({ ...base, idleTimeoutMs: 60, fetchImpl: pacedFetch(SSE_STOP, 5, 2) }),
    ).rejects.toThrow(/Luồng bị ngắt: Không nhận được dữ liệu/);
  });

  it("sự kiện lỗi trong luồng ⇒ ném", async () => {
    const bytes = Buffer.from(`data: {"error":{"message":"upstream 503"}}\n\n`);
    const fetchImpl = (async () =>
      new Response(streamOf(bytes), { status: 200 })) as unknown as typeof fetch;
    await expect(callOrca({ ...base, fetchImpl })).rejects.toThrow(/upstream 503/);
  });
});

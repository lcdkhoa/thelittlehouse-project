/**
 * Gọi OrcaRouter bằng HTTP thẳng (D-475, thay `.superpowers/orca/orca-call.mjs` của D-440).
 * Không đi qua MCP vì brief + toàn bộ file sửa có thể tới ~130k ký tự: chép vào một tin nhắn
 * MCP là đốt token của controller.
 *
 * Những chỗ trông như thừa đều là bug đã gặp:
 * - **Stream** — `fetch` của Node cắt sau 300 s chờ header; model suy luận lâu hơn thế (443 s).
 * - **Flush cuối luồng** — luồng không kết thúc bằng `\n` thì dòng cuối (thường là `usage`) mất
 *   (bug 4 của D-455).
 * - **`finish_reason: "length"` là THẤT BẠI** — model tiêu hết `max_tokens` vào suy luận, trả 0 chữ.
 * - **Biến môi trường rỗng** (`ORCA_MODELS=`) không được lọt qua thành `[""]` / `0`.
 * - **Che khoá trước khi cắt chuỗi** — Node nhúng giá trị header vào message lỗi.
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { parse as parseDotenv } from "dotenv";
import { resolveRepoPath } from "./diff";

export const ORCA_URL = "https://api.orcarouter.ai/v1/chat/completions";
export const DEFAULT_MODELS = ["deepseek/deepseek-v4.1-flash-free", "z-ai/glm-5.3-flash-free"];
export const DEFAULT_MAX_TOKENS = 60_000;
export const DEFAULT_IDLE_TIMEOUT_S = 600;
/** Gói free từ chối MỘT request dài hơn khoảng này (HTTP 400 `free_rate_limited`, đo 2026-11-09). */
export const FREE_PROMPT_CHAR_LIMIT = 130_000;

export const SYSTEM_PROMPT =
  "You are a Principal/Senior Software Engineer. Solve the task accurately. Return ONLY: (1) A 3-bullet digest of changes, and (2) Valid unified git diffs (`--- a/file`, `+++ b/file`) relative to the repo root, with enough unchanged context lines to apply cleanly. Every hunk header must have correct line counts. For a NEW file use `--- /dev/null` and `+++ b/path`. Follow the repository conventions given in the spec. NO conversational filler, NO explanations.";

const KEY_NAME = "ORCAROUTER_API_KEY";

export type KeySource = "env" | ".env.local" | ".env" | "~/.claude.json";

/**
 * Thứ tự: biến môi trường (cách chuẩn, `.mcp.json` cũng đọc nó) → `.env.local` → `.env` (máy
 * chỉ có `.env`) → `~/.claude.json` (cấu hình MCP cấp user cũ). Không bao giờ in giá trị.
 */
export function resolveApiKey(opts: { env: NodeJS.ProcessEnv; repoDir: string; homeDir: string }): {
  key: string;
  source: KeySource;
} {
  const fromEnv = opts.env[KEY_NAME]?.trim();
  if (fromEnv) return { key: fromEnv, source: "env" };
  for (const name of [".env.local", ".env"] as const) {
    const file = path.join(opts.repoDir, name);
    if (!existsSync(file)) continue;
    const v = parseDotenv(readFileSync(file))[KEY_NAME]?.trim();
    if (v) return { key: v, source: name };
  }
  const cfgFile = path.join(opts.homeDir, ".claude.json");
  if (existsSync(cfgFile)) {
    try {
      const cfg = JSON.parse(readFileSync(cfgFile, "utf8"));
      const v = cfg?.mcpServers?.orcarouter?.env?.[KEY_NAME];
      if (typeof v === "string" && v.trim() && !v.includes("${"))
        return { key: v.trim(), source: "~/.claude.json" };
    } catch {
      // File hỏng ⇒ coi như không có; thông báo dưới đây đủ hướng dẫn.
    }
  }
  throw new Error(
    `Không thấy ${KEY_NAME}. Đặt biến môi trường một lần mỗi máy (xem scripts/orca/README.md), ` +
      "rồi mở lại terminal / Claude Code.",
  );
}

export function parseModels(raw: string | undefined): string[] {
  const list = (raw ?? "")
    .split(",")
    .map((m) => m.trim())
    .filter(Boolean);
  return list.length ? list : DEFAULT_MODELS;
}

export function parsePositiveInt(name: string, raw: string | undefined, fallback: number): number {
  if (raw === undefined || raw.trim() === "") return fallback;
  const n = Number(raw.trim());
  if (!Number.isInteger(n) || n <= 0)
    throw new Error(`${name} phải là số nguyên dương, nhận "${raw}".`);
  return n;
}

export function maskSecret(text: string, secret: string): string {
  let out = secret ? text.split(secret).join("***") : text;
  out = out.replace(/Bearer\s+[A-Za-z0-9._~+/=-]{8,}/g, "Bearer ***");
  return out;
}

/** Đọc file repo để gửi đi; mọi đường dẫn đi qua cùng một cổng chặn với lúc ghi. */
export function buildUserPrompt(brief: string, repoDir: string, files: string[]): string {
  let user = `${brief}\n\n# FILES (full current content)\n`;
  for (const f of files) {
    const abs = resolveRepoPath(repoDir, f);
    const body = existsSync(abs) ? readFileSync(abs, "utf8") : "<<FILE DOES NOT EXIST YET>>";
    user += `\n===== FILE: ${f} =====\n${body}\n===== END FILE: ${f} =====\n`;
  }
  return user;
}

export type SseState = {
  content: string;
  model?: string;
  finish?: string;
  usage?: unknown;
  error?: unknown;
};

/** Gom luồng SSE kiểu OpenAI. `end()` xử lý nốt phần còn lại khi luồng không kết thúc bằng `\n`. */
export function createSseAccumulator() {
  const state: SseState = { content: "" };
  let buf = "";
  const handle = (rawLine: string) => {
    const line = rawLine.trim();
    if (!line.startsWith("data:")) return;
    const data = line.slice(5).trim();
    if (data === "[DONE]") return;
    let ev: {
      error?: unknown;
      model?: string;
      usage?: unknown;
      choices?: { delta?: { content?: string }; finish_reason?: string | null }[];
    };
    try {
      ev = JSON.parse(data);
    } catch {
      return;
    }
    if (ev.error) state.error = ev.error;
    state.model = ev.model ?? state.model;
    state.usage = ev.usage ?? state.usage;
    const ch = ev.choices?.[0];
    if (ch?.delta?.content) state.content += ch.delta.content;
    if (ch?.finish_reason) state.finish = ch.finish_reason;
  };
  return {
    state,
    push(text: string) {
      buf += text;
      let nl: number;
      while ((nl = buf.indexOf("\n")) >= 0) {
        handle(buf.slice(0, nl));
        buf = buf.slice(nl + 1);
      }
    },
    end() {
      if (buf) handle(buf);
      buf = "";
      return state;
    },
  };
}

export type CallResult = SseState & { status: number; seconds: number };

export async function callOrca(opts: {
  key: string;
  models: string[];
  maxTokens: number;
  user: string;
  idleTimeoutMs: number;
  fetchImpl?: typeof fetch;
  now?: () => number;
}): Promise<CallResult> {
  const doFetch = opts.fetchImpl ?? fetch;
  const now = opts.now ?? Date.now;
  const started = now();
  const ctrl = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  // Đồng hồ IM LẶNG, không phải tổng: model suy luận vẫn đẩy chunk `reasoning` đều đặn (đo
  // 2026-11-30), nên chỉ một kết nối treo thật mới chạm ngưỡng.
  const arm = () => {
    clearTimeout(timer);
    timer = setTimeout(
      () =>
        ctrl.abort(
          new Error(`Không nhận được dữ liệu trong ${Math.round(opts.idleTimeoutMs / 1000)} s.`),
        ),
      opts.idleTimeoutMs,
    );
  };
  try {
    arm();
    let res: Response;
    try {
      res = await doFetch(ORCA_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${opts.key}` },
        body: JSON.stringify({
          model: opts.models[0],
          models: opts.models,
          temperature: 0.1,
          max_tokens: opts.maxTokens,
          stream: true,
          stream_options: { include_usage: true },
          messages: [
            { role: "system", content: SYSTEM_PROMPT },
            { role: "user", content: opts.user },
          ],
        }),
        signal: ctrl.signal,
      });
    } catch (err) {
      const reason = ctrl.signal.aborted ? ctrl.signal.reason : err;
      throw new Error(
        maskSecret(
          `Gọi OrcaRouter thất bại: ${String((reason as Error)?.message ?? reason)}`,
          opts.key,
        ),
      );
    }
    if (!res.ok || !res.body) {
      const body = maskSecret(await res.text().catch(() => ""), opts.key);
      throw new Error(`HTTP ${res.status}: ${body.slice(0, 400)}`);
    }
    const acc = createSseAccumulator();
    const decoder = new TextDecoder();
    try {
      for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
        arm();
        acc.push(decoder.decode(chunk, { stream: true }));
      }
    } catch (err) {
      const reason = ctrl.signal.aborted ? ctrl.signal.reason : err;
      throw new Error(
        maskSecret(`Luồng bị ngắt: ${String((reason as Error)?.message ?? reason)}`, opts.key),
      );
    }
    acc.push(decoder.decode());
    const state = acc.end();
    if (state.error)
      throw new Error(
        maskSecret(`Lỗi trong luồng: ${JSON.stringify(state.error)}`, opts.key).slice(0, 400),
      );
    return { ...state, status: res.status, seconds: Math.round((now() - started) / 1000) };
  } finally {
    clearTimeout(timer);
  }
}

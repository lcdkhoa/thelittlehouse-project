/**
 * `npm run orca -- <lệnh>` — công cụ giao việc cho OrcaRouter (D-475). Hướng dẫn: README.md cạnh file.
 *
 *   call <brief> <out> <file...>   gửi brief + toàn bộ file repo, ghi câu trả lời ra <out>
 *   normalize <in> <out>           bóc diff khỏi câu trả lời, sửa khung
 *   split <in> <outdir>            tách new.diff / mod.diff / del.txt
 *   merge <in> <out>               gộp nhiều khối cùng một file
 *   apply <diff> [--check] [--trim]  dự phòng khi `git apply` từ chối
 *
 * Mã thoát: 0 xong · 1 lỗi · 2 sai cú pháp · 5 model cạn `max_tokens` · 6 câu trả lời rỗng ·
 * 7 luồng kết thúc không phải `stop` (thiếu finish_reason, content_filter…).
 */
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  DEFAULT_IDLE_TIMEOUT_S,
  DEFAULT_MAX_TOKENS,
  FREE_PROMPT_CHAR_LIMIT,
  buildUserPrompt,
  callOrca,
  parseModels,
  parsePositiveInt,
  resolveApiKey,
} from "./call";
import { mergeDiff, normalizeDiff, planApply, splitDiff } from "./diff";

export type CliDeps = {
  cwd: string;
  env: NodeJS.ProcessEnv;
  homeDir: string;
  log: (m: string) => void;
  warn: (m: string) => void;
  fetchImpl?: typeof fetch;
};

const USAGE = `Dùng: npm run orca -- <lệnh>
  call <brief> <out> <file...>      gửi brief + file repo tới OrcaRouter
  normalize <in> <out>              bóc + sửa khung diff
  split <in> <outdir>               tách new.diff / mod.diff / del.txt
  merge <in> <out>                  gộp khối cùng file
  apply <diff> [--check] [--trim]   áp diff khi git apply từ chối
Biến: ORCAROUTER_API_KEY, ORCA_MODELS, ORCA_MAX_TOKENS, ORCA_IDLE_TIMEOUT_SECONDS`;

/**
 * Đường dẫn I/O của controller (brief, out, file diff) — được phép nằm ngoài repo, tương đối theo
 * thư mục người gọi (`INIT_CWD` của npm; `npm run` luôn chuyển cwd về gốc repo). File repo
 * (`call <file...>`, đường dẫn trong diff) thì luôn tương đối gốc repo.
 */
const io = (deps: CliDeps, p: string) => path.resolve(deps.env.INIT_CWD || deps.cwd, p);

async function cmdCall(args: string[], deps: CliDeps): Promise<number> {
  const [brief, out, ...files] = args;
  if (!brief || !out || files.length === 0) return usage(deps);
  const { key, source } = resolveApiKey({
    env: deps.env,
    repoDir: deps.cwd,
    homeDir: deps.homeDir,
  });
  const models = parseModels(deps.env.ORCA_MODELS);
  const maxTokens = parsePositiveInt(
    "ORCA_MAX_TOKENS",
    deps.env.ORCA_MAX_TOKENS,
    DEFAULT_MAX_TOKENS,
  );
  const idle = parsePositiveInt(
    "ORCA_IDLE_TIMEOUT_SECONDS",
    deps.env.ORCA_IDLE_TIMEOUT_SECONDS,
    DEFAULT_IDLE_TIMEOUT_S,
  );
  const user = buildUserPrompt(readFileSync(io(deps, brief), "utf8"), deps.cwd, files);
  if (user.length > FREE_PROMPT_CHAR_LIMIT && models.some((m) => m.endsWith("-free")))
    deps.warn(
      `⚠ Prompt ${user.length} ký tự > ~${FREE_PROMPT_CHAR_LIMIT}: gói free hay từ chối (HTTP 400). Tách lượt hoặc gửi đoạn trích.`,
    );
  const r = await callOrca({
    key,
    models,
    maxTokens,
    user,
    idleTimeoutMs: idle * 1000,
    fetchImpl: deps.fetchImpl,
  });
  writeFileSync(io(deps, out), r.content);
  deps.log(
    JSON.stringify({
      status: r.status,
      model: r.model,
      finish: r.finish,
      usage: r.usage,
      keySource: source,
      promptChars: user.length,
      outChars: r.content.length,
      seconds: r.seconds,
    }),
  );
  if (r.finish === "length") {
    deps.warn(
      `✗ Model cạn max_tokens (${maxTokens}) — câu trả lời bị cắt. Tăng ORCA_MAX_TOKENS rồi gọi lại.`,
    );
    return 5;
  }
  if (!r.content.trim()) {
    deps.warn('✗ Câu trả lời rỗng (model chỉ suy luận). Gọi lại, thêm câu "MUST output diffs".');
    return 6;
  }
  if (r.finish !== "stop") {
    deps.warn(
      `✗ Luồng kết thúc với finish_reason=${JSON.stringify(r.finish ?? null)} (không phải "stop") — câu trả lời có thể dở dang. Đọc kỹ hoặc gọi lại.`,
    );
    return 7;
  }
  return 0;
}

function cmdNormalize(args: string[], deps: CliDeps): number {
  const [inp, out] = args;
  if (!inp || !out) return usage(deps);
  const r = normalizeDiff(readFileSync(io(deps, inp), "utf8"));
  writeFileSync(io(deps, out), r.text);
  // Số dòng văn xuôi bị bỏ phải hiện ra cho controller soát — bỏ im lặng là thứ review vòng 2 bắt.
  deps.log(`files: ${r.files}${r.dropped ? `, bỏ ${r.dropped} dòng văn xuôi ngoài hunk` : ""}`);
  return 0;
}

function cmdSplit(args: string[], deps: CliDeps): number {
  const [inp, outDir] = args;
  if (!inp || !outDir) return usage(deps);
  const r = splitDiff(readFileSync(io(deps, inp), "utf8"));
  const dir = io(deps, outDir);
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, "new.diff"), r.created);
  writeFileSync(path.join(dir, "mod.diff"), r.modified);
  writeFileSync(path.join(dir, "del.txt"), r.deleted.join("\n"));
  deps.log(
    `new=${r.created ? r.created.split(/^diff --git /m).length - 1 : 0} del=${r.deleted.length} mod=${r.modified ? r.modified.split(/^diff --git /m).length - 1 : 0}`,
  );
  return 0;
}

function cmdMerge(args: string[], deps: CliDeps): number {
  const [inp, out] = args;
  if (!inp || !out) return usage(deps);
  const r = mergeDiff(readFileSync(io(deps, inp), "utf8"));
  writeFileSync(io(deps, out), r.text);
  deps.log(`files=${r.files}`);
  return 0;
}

function cmdApply(args: string[], deps: CliDeps): number {
  const flags = new Set(args.filter((a) => a.startsWith("--")));
  const [diffFile] = args.filter((a) => !a.startsWith("--"));
  const unknown = [...flags].filter((f) => f !== "--check" && f !== "--trim");
  if (!diffFile || unknown.length) return usage(deps);
  const plan = planApply(readFileSync(io(deps, diffFile), "utf8"), {
    root: deps.cwd,
    trim: flags.has("--trim"),
    readText: (abs) => readFileSync(abs, "utf8"),
    exists: existsSync,
  });
  const check = flags.has("--check");
  for (const n of plan.notes) deps.log(`  ${n}`);
  for (const w of plan.writes) {
    deps.log(`${check ? "OK   " : "WROTE"} ${w.path}${w.created ? " (new)" : ""}`);
    if (!check) {
      mkdirSync(path.dirname(w.abs), { recursive: true });
      writeFileSync(w.abs, w.content);
    }
  }
  for (const d of plan.deletes) {
    deps.log(`${check ? "OK   " : "DELETED"} ${d.path}`);
    if (!check) rmSync(d.abs);
  }
  return 0;
}

function usage(deps: CliDeps): number {
  deps.warn(USAGE);
  return 2;
}

export async function runCli(argv: string[], deps: CliDeps): Promise<number> {
  const [cmd, ...args] = argv;
  try {
    switch (cmd) {
      case "call":
        return await cmdCall(args, deps);
      case "normalize":
        return cmdNormalize(args, deps);
      case "split":
        return cmdSplit(args, deps);
      case "merge":
        return cmdMerge(args, deps);
      case "apply":
        return cmdApply(args, deps);
      case undefined:
      case "help":
      case "--help":
        deps.log(USAGE);
        return cmd === undefined ? 2 : 0;
      default:
        return usage(deps);
    }
  } catch (err) {
    deps.warn(`✗ ${err instanceof Error ? err.message : String(err)}`);
    return 1;
  }
}

// Chỉ chạy khi gọi trực tiếp; import từ test thì không tự thi hành.
const entry = process.argv[1];
if (entry && path.resolve(entry) === path.resolve(fileURLToPath(import.meta.url))) {
  runCli(process.argv.slice(2), {
    cwd: process.cwd(),
    env: process.env,
    homeDir: homedir(),
    log: (m) => console.log(m),
    warn: (m) => console.error(m),
  }).then((code) => {
    process.exitCode = code;
  });
}

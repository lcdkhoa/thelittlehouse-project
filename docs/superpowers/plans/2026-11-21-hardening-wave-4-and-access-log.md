# Plan — gia cố đợt 4 + access log (2026-11-21)

Spec: `docs/superpowers/specs/2026-11-21-hardening-wave-4-and-access-log-design.md`.
Nhánh `fix/hardening-wave-4`. Implementer: OrcaRouter (D-440). Mỗi task một commit; controller
chạy test, lint, tsc và đột biến sau mỗi task.

| Task | Nội dung                                                        | File                                                                                                 |
| ---- | --------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| T1   | W1 gỡ `expo()` + W2 thu hồi phiên                               | `src/lib/auth-server.ts`, `src/app/api/account/password/route.ts` + test                             |
| T2   | W3 `requireAdminPage` + gọi ở 19 trang + test cấu trúc          | `src/lib/admin-page-guard.ts`, `src/app/admin/**/page.tsx` + test                                    |
| T3   | W4 kiểm `r2Key` + `sizeBytes` thật                              | `src/lib/course-backup-upload.ts`, `src/lib/course-backup-restore.ts` + test                         |
| T4   | L1 `request-meta.ts` + che token trong path + làm giàu dòng lỗi | `src/lib/observability/{request-meta,redact,index,types}.ts`, `src/instrumentation.ts` + test        |
| T5   | L2 access log + `noteRequestUser`                               | `src/lib/observability/{access-log,log-file}.ts`, `src/instrumentation.ts`, `src/lib/auth.ts` + test |

Cổng mỗi task: `npx vitest run <file test liên quan>`, `npx eslint <file>`, `npx tsc --noEmit`,
đột biến (gỡ dòng sửa ⇒ test đỏ). Cuối nhánh: `npm run build`, đo `next start` (T5), review
Opus 4 vai, Decision Log, memory.

Luật cho implementer: không đọc `.env*`, không ghi DB, không merge/push/tag, không `npm run
format`, chỉ sửa file trong task.

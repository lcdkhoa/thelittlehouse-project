# OrcaRouter trong repo (D-475)

OrcaRouter là implementer ưu tiên (D-440, `docs/agent-handbook/CONTROLLER.md`). Mọi thứ cần để
gọi nó đi theo repo. Mỗi máy chỉ cần làm thêm một việc: đặt khoá.

| Thành phần                     | Vai trò                                                              |
| ------------------------------ | -------------------------------------------------------------------- |
| `.mcp.json`                    | MCP `orcarouter` cấp project (tra model: `orcarouter_model_card`, …) |
| `npm run orca -- …`            | gửi brief + toàn bộ file bằng HTTP stream, rồi xử lý diff trả về     |
| `.claude/commands/orca-dev.md` | lệnh `/orca-dev`: quy trình controller → OrcaRouter → review         |

## Máy mới: đặt khoá một lần

`.mcp.json` đọc `${ORCAROUTER_API_KEY}` từ **biến môi trường**. Claude Code không đọc `.env.local`.
Sau khi đặt khoá, mở lại terminal và Claude Code.

```powershell
# Windows (biến cấp user, không cần admin)
[Environment]::SetEnvironmentVariable("ORCAROUTER_API_KEY", "<khoá>", "User")
# Máy cũ đã có khoá trong ~/.claude.json: chép sang mà không in khoá ra màn hình
[Environment]::SetEnvironmentVariable("ORCAROUTER_API_KEY", (Get-Content ~/.claude.json -Raw | ConvertFrom-Json).mcpServers.orcarouter.env.ORCAROUTER_API_KEY, "User")
```

```bash
# macOS / Linux
echo 'export ORCAROUTER_API_KEY="<khoá>"' >> ~/.zshrc   # hoặc ~/.bashrc
```

Lần đầu mở repo, Claude Code hỏi có bật server trong `.mcp.json` không ⇒ chọn bật. Nếu
`~/.claude.json` còn khai `orcarouter` cấp user thì nên xoá (`claude mcp remove orcarouter -s user`):
cùng tên thì bản project thắng, nên bản user không còn tác dụng ở repo này.

`npm run orca -- call` tìm khoá theo thứ tự: biến môi trường → `.env.local` → `.env` →
`~/.claude.json`. Nó không bao giờ in khoá.

## Quy trình một lượt

```bash
npm run orca -- call <brief.md> <out.md> src/a.ts src/a.test.ts   # đường dẫn file: tương đối gốc repo
npm run orca -- normalize <out.md> <n.diff>
git apply --check --recount <n.diff> && git apply --recount <n.diff>
# git apply từ chối (header @@ hỏng, lệch thụt lề):
npm run orca -- apply <n.diff> --check        # chỉ kiểm, không ghi
npm run orca -- apply <n.diff> [--trim]       # --trim: cắt dòng context tới khi khớp duy nhất
npx prettier --write <file đã đổi>
```

Phụ trợ: `split <n.diff> <dir>` (tách `new.diff` / `mod.diff` / `del.txt`), `merge <in> <out>` (gộp
nhiều khối cùng một file trước khi `apply`).

| Biến môi trường             | Mặc định                                                            |
| --------------------------- | ------------------------------------------------------------------- |
| `ORCA_MODELS`               | `deepseek/deepseek-v4.1-flash-free,z-ai/glm-5.3-flash-free`         |
| `ORCA_MAX_TOKENS`           | `60000` (DeepSeek hay tiêu hết vào suy luận ⇒ `160000`)             |
| `ORCA_IDLE_TIMEOUT_SECONDS` | `600`: huỷ khi luồng im lặng quá lâu, không giới hạn tổng thời gian |

Mã thoát của `call`: `0` xong · `1` lỗi (HTTP, khoá, file bị chặn) · `5` model cạn `max_tokens`
(nội dung bị cắt) · `6` câu trả lời rỗng (gọi lại, thêm câu "MUST output diffs").

## Ranh giới an toàn

Output của model là dữ liệu không tin được. `apply` và `call` đưa mọi đường dẫn qua cùng một cổng
(`resolveRepoPath`). Cổng này từ chối:

- đường dẫn tuyệt đối, `..` ra ngoài repo, symlink hoặc junction trỏ ra ngoài;
- `.git/`, `node_modules/`;
- `.env*`, `*.pem`, `*.key`;
- `.claude/settings*.json`, `.mcp.json`.

`apply` kiểm **mọi** file trước khi ghi file nào. Gói free từ chối prompt dài hơn khoảng 130k ký
tự, nên `call` cảnh báo trước khi gửi.

Test dùng câu trả lời và luồng SSE **thật** trong `fixtures/` (chụp 2026-11-30). Trọng tài là
`git apply` thật. Bản D-455 dùng input tự dựng: 80 test xanh mà vẫn sót 4 bug.

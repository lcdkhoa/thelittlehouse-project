# OrcaRouter trong repo (D-475)

OrcaRouter là implementer ưu tiên (D-440, `docs/agent-handbook/CONTROLLER.md`). Mọi thứ cần để
gọi nó đi theo repo. Mỗi máy chỉ cần làm thêm một việc: đặt khoá.

| Thành phần                    | Vai trò                                                              |
| ----------------------------- | -------------------------------------------------------------------- |
| `.mcp.json`                   | MCP `orcarouter` cấp project (tra model: `orcarouter_model_card`, …) |
| `npm run orca -- …`           | gửi brief + toàn bộ file bằng HTTP stream, rồi xử lý diff trả về     |
| `.claude/commands/lh-orca.md` | lệnh `/lh-orca`: quy trình controller → OrcaRouter → review          |

## Máy mới: đặt khoá một lần

`.mcp.json` đọc `${ORCAROUTER_API_KEY}` từ **biến môi trường**. Claude Code không đọc `.env.local`.
Sau khi đặt khoá, mở lại terminal và Claude Code.

```powershell
# Windows (biến cấp user, không cần admin)
[Environment]::SetEnvironmentVariable("ORCAROUTER_API_KEY", "<khoá>", "User")
# Máy cũ đã có khoá trong ~/.claude.json: chép sang mà không in khoá ra màn hình.
# Kiểm khoá trước: đặt $null sẽ XOÁ biến môi trường mà không báo gì.
$k = (Get-Content ~/.claude.json -Raw | ConvertFrom-Json).mcpServers.orcarouter.env.ORCAROUTER_API_KEY
if ($k) { [Environment]::SetEnvironmentVariable("ORCAROUTER_API_KEY", $k, "User"); "đã đặt" } else { "không thấy khoá trong ~/.claude.json" }
```

```bash
# macOS / Linux
echo 'export ORCAROUTER_API_KEY="<khoá>"' >> ~/.zshrc   # hoặc ~/.bashrc
```

Lần đầu mở repo, Claude Code hỏi có bật server trong `.mcp.json` không ⇒ chọn bật. Nếu
`~/.claude.json` còn khai `orcarouter` cấp user thì nên xoá (`claude mcp remove orcarouter -s user`):
cùng tên thì bản project thắng, nên bản user không còn tác dụng ở repo này. **Đặt biến môi trường
TRƯỚC khi duyệt**: duyệt mà chưa có biến thì bản project hỏng và che mất bản user đang chạy.

Lệnh tên `/lh-orca`, không phải `/orca-dev`: máy owner có `~/.claude/commands/orca-dev.md` cấp user
(dùng chung cho repo khác) và bản đó che bản project cùng tên (review vòng 1, D-475).

`npm run orca -- call` tìm khoá theo thứ tự: biến môi trường → `.env.local` → `.env` →
`~/.claude.json`. Nó không bao giờ in khoá.

## Quy trình một lượt

```bash
npm run orca -- call <brief.md> <out.md> src/a.ts src/a.test.ts
# brief/out/diff: tương đối thư mục đang đứng (INIT_CWD); file repo: tương đối gốc repo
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
(nội dung bị cắt) · `6` câu trả lời rỗng (gọi lại, thêm câu "MUST output diffs") · `7` luồng kết thúc
không phải `stop` (thiếu `finish_reason`, `content_filter`…) — phần đã nhận vẫn được ghi.

## Ranh giới an toàn

Output của model là dữ liệu không tin được. **`normalize`, `apply` và `call`** đưa mọi đường dẫn qua
cùng một cổng (`assertSafeRelPath` / `resolveRepoPath`). `normalize` cũng phải kiểm, vì bước sau nó là
`git apply`. `git apply` ghi được `.env.local` hay `.claude/settings.local.json`, mà hai file đó bị
gitignore nên `git status` không thấy. Cổng này từ chối:

- tên ngoài allowlist ASCII `A-Z a-z 0-9 _ . - @ [ ] ( )` cho từng đoạn đường dẫn, gồm `:`
  (stream NTFS `::$DATA`, `::$INDEX_ALLOCATION`), `~số` (tên 8.3 như `GIT~1`), chấm cuối, dấu cách,
  tên thiết bị (`nul`, `con`…) và chữ Unicode nhìn giống ASCII;
- đường dẫn tuyệt đối, `..` ra ngoài repo, symlink hoặc junction trỏ ra ngoài, symlink hỏng;
- `.git/`, `node_modules/`;
- `.env*`, `*.pem`, `*.key`;
- `.claude/settings*.json`, `.mcp.json`.

`normalize` còn làm thêm ba việc để thứ được kiểm là thứ `git apply` ghi:

- viết lại mọi header về `diff --git a/<p> b/<p>`, `--- a/<p>`, `+++ b/<p>` từ đường dẫn đã kiểm.
  `git apply -p1` bỏ thành phần đầu của bất kỳ đường dẫn nào, nên `--- q/.mcp.json` sẽ ghi vào
  `.mcp.json`;
- ném lỗi khi gặp `rename`/`copy`/`similarity`/`mode`/nhị phân: `git apply` ghi theo đích của các dòng
  đó mà không đi qua `---`/`+++`;
- chỉ bỏ văn xuôi **sau** một hunk có header đếm được và đã đủ dòng, rồi báo số dòng đã bỏ. Trong
  hunk `@@` trần thì không bỏ gì. Một dòng lạ dính liền hunk mà phía sau còn dòng diff thì ném lỗi,
  để không áp nửa hunk.

`apply` kiểm **mọi** file trước khi ghi file nào. File bị xoá chỉ được xoá khi các dòng `-` khớp
đúng nội dung. Hunk xếp lộn được áp theo số dòng `@@`; khi có nhiều chỗ khớp, chọn chỗ gần dòng
được khai nhất, và nếu hai chỗ cách đều thì ném lỗi. Gói free từ chối prompt dài hơn khoảng 130k ký
tự, nên `call` cảnh báo trước khi gửi.

Test dùng câu trả lời và luồng SSE **thật** trong `fixtures/` (chụp 2026-11-30). Trọng tài là
`git apply` thật. Bản D-455 dùng input tự dựng: 80 test xanh mà vẫn sót 4 bug.

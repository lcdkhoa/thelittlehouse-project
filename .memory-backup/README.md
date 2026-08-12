# Ảnh chụp memory của Claude Code

`memory.zip` ở đây là bản sao thư mục memory mà Claude Code dùng cho repo này. Thư mục đó nằm
**ngoài** repo (`<HOME>/.claude/projects/<slug>/memory/`), nên đổi máy là mất sạch ngữ cảnh —
zip này để mang nó theo. `manifest.json` là bản kê dạng text (số file, tên file, sha256) để đọc
được `git diff` mà không cần giải nén.

## Ở máy cũ, trước khi đi

```bash
npm run memory:pack        # gói + commit; thêm --dry-run để xem trước, --no-commit để tự commit
git push
```

Chạy lại khi memory **không đổi** thì script không ghi gì và không tạo commit — zip được dựng tất
định nên bytes không đổi theo thời gian.

## Ở máy mới

```bash
git pull
npm install                # cần cho tsx; xem mục dưới nếu bước này chết
npm run memory:restore     # thêm --dry-run để xem trước
```

Memory đang có ở máy đó (nếu có) được dời sang `memory.bak-<timestamp>` cạnh thư mục đích chứ
không bị ghi đè — xoá tay khi đã chắc.

## Nếu `npm install` chết trước khi bạn kịp restore

`postinstall` chạy `prisma generate`, mà `prisma.config.ts` đọc `DIRECT_URL` từ `.env.local` — file
chưa có trên máy mới. Hai đường thoát:

1. `npm install --ignore-scripts` rồi `npm run memory:restore`.
2. Giải nén tay. Đường dẫn đích = `<HOME>/.claude/projects/<slug>/memory/`, trong đó `<slug>` là
   đường dẫn tuyệt đối của repo với **mọi ký tự không phải chữ/số đổi thành dấu gạch ngang**
   (`D:\personal_repo\littlehouse-project` → `D--personal-repo-littlehouse-project`).

   ```powershell
   # PowerShell
   Expand-Archive .memory-backup\memory.zip -DestinationPath "$HOME\.claude\projects\<slug>\memory"
   ```

   ```bash
   # macOS / Linux
   unzip .memory-backup/memory.zip -d ~/.claude/projects/<slug>/memory
   ```

Nếu quy ước `<slug>` của Claude Code đổi, `npm run memory:restore -- --target "<đường-dẫn>"` ghi đè
đường dẫn suy ra.

Code: `scripts/memory-pack.ts`, `scripts/memory-restore.ts`, `scripts/memory-archive.ts`.

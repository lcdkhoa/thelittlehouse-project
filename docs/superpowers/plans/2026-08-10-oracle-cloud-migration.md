# Chuyển hosting sang Oracle Cloud (Docker Compose thuần) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: dùng `superpowers:executing-plans` để thi hành plan này
> theo từng task. **KHÔNG dùng `superpowers:subagent-driven-development`** — `CLAUDE.md` của repo bắt
> buộc Inline Execution. Các bước dùng cú pháp checkbox (`- [ ]`) để theo dõi.

**Goal:** Đưa littlehouse-project chạy được trên máy Oracle Ampere A1 free bằng Docker Compose thuần
sau Cloudflare Tunnel, chạy **song song** với Vercel trên một hostname tạm cho tới khi đủ tin cậy để
cắt domain chính sang.

**Architecture:** Một container Next.js (standalone output) + một container `cloudflared`, nối nhau
qua một Docker network nội bộ. **Không publish port nào ra ngoài** — Cloudflare Tunnel mở kết nối
_đi ra_, nên iptables giữ nguyên chỉ mở 22 và Security List không phải đụng tới. Image build **ngay
trên máy Oracle** (aarch64) để tránh cross-compile/QEMU. GitHub Actions chỉ chạy kiểm thử, rồi SSH
vào máy ra lệnh build + swap container.

**Tech Stack:** Docker Engine + Compose v2, Node 24 (bookworm-slim), Next.js 16 standalone,
`cloudflared`, GitHub Actions, cron của host. Không k8s, không API gateway, không PaaS UI.

---

## Global Constraints

Mọi task đều ngầm chịu các ràng buộc dưới đây.

- **Ngân sách $0.** Mọi thứ phải nằm trong Oracle Always Free + Cloudflare free + GitHub Actions free.
  Không thêm dịch vụ trả phí, không registry trả phí.
- **Kiến trúc máy là `aarch64` (ARM64).** Build image **trên chính máy Oracle**. Không build ARM trên
  GitHub Actions runner x86 (phải qua QEMU, rất chậm; ARM runner cho repo private là trả phí).
- **Không mở thêm port công khai.** iptables trên máy giữ nguyên trạng thái hiện tại (chỉ `22`).
  Không sửa Security List trên OCI Console. Mọi lưu lượng web đi qua Cloudflare Tunnel.
- **Không k8s, không API gateway, không dashboard tự viết.** Đã chốt: một app, một node, Compose thuần.
- **KHÔNG bật cron trên Oracle trước khi cắt domain.** Cả 4 cron đều **ghi** vào DB production:
  `subscriptions` (`expireDueSubscriptions` + `tx.notification.create`),
  `notifications-cleanup` (`cleanupExpiredNotifications` xoá), `demo-accounts` (`prisma.user.update`),
  `media-purge` (thông báo + xoá media R2). Chạy đồng thời ở cả Vercel lẫn Oracle ⇒ thông báo nhân đôi,
  xử lý hai lần. Cron chỉ được chuyển ở **Task 11**, và phải **tắt bên Vercel trước**.
- **Test theo `CLAUDE.md`.** File mới trong `src/app/api/**` **bắt buộc** có `.test.ts` cùng thư mục.
  Ngưỡng ~70% coverage trên phần code mới. Không hạ `coverage-baseline.json` hay floor trong
  `vitest.config.ts`. Bug fix phải có test đỏ trước.
- **Prettier chỉ trên file vừa sửa** (`npx prettier --write <file>`). **Tuyệt đối không**
  `npm run format` (đụng ~873 file vì CRLF).
- **Commit** với author `lcdkhoa <lcdkhoa@hotmail.com>`, **không** thêm trailer `Co-Authored-By:`.
- **Không cập nhật `docs/html/` + `docs/md/`** (blueprint). Theo `CLAUDE.md`, blueprint chỉ đổi khi
  thay đổi lớn về _cấu trúc kỹ thuật của 8 chủ đề đã bao phủ_ (DB, auth, RBAC, ghi danh, block editor,
  entitlements, thanh toán thủ công, thanh toán cổng). Đổi hosting không thuộc nhóm đó.
- Làm toàn bộ trên branch `feat/oracle-deploy`, tách khỏi `master`.

---

## File Structure

Trước khi chia task, đây là toàn bộ file sẽ tạo/sửa và trách nhiệm của từng cái.

**Tạo mới trong repo:**

| File                                  | Trách nhiệm                                                        |
| ------------------------------------- | ------------------------------------------------------------------ |
| `src/app/api/health/route.ts`         | Liveness probe cho Docker healthcheck. **Không** chạm DB.          |
| `src/app/api/health/route.test.ts`    | Test cho trên (bắt buộc theo `CLAUDE.md`).                         |
| `Dockerfile`                          | Build 3 stage: deps → builder → runner (standalone).               |
| `.dockerignore`                       | Giữ build context nhỏ; **chặn `.env*` lọt vào image**.             |
| `docker-compose.yml`                  | Hai service `app` + `cloudflared` trên network nội bộ.             |
| `deploy/deploy.sh`                    | Script chạy **trên máy Oracle**: pull → build → swap → verify.     |
| `deploy/run-cron.sh`                  | Gọi một cron endpoint kèm `CRON_SECRET` — **chỉ dùng từ Task 11**. |
| `deploy/crontab.oracle`               | 4 dòng cron thay `vercel.json` — **chỉ cài ở Task 11**.            |
| `.github/workflows/ci.yml`            | PR: lint + typecheck + test.                                       |
| `.github/workflows/deploy-oracle.yml` | Push `master`: SSH vào máy chạy `deploy/deploy.sh`.                |

**Sửa file có sẵn:**

| File             | Sửa gì                                                            |
| ---------------- | ----------------------------------------------------------------- |
| `next.config.ts` | Thêm `output: "standalone"`; **bỏ** khối `env: { DATABASE_URL }`. |
| `.gitignore`     | Thêm `.env.deploy` (file compose-level chứa `TUNNEL_TOKEN`).      |

**Chỉ nằm trên máy Oracle, KHÔNG vào git:**

- `~/littlehouse/.env.local` — env của app (secrets thật). Owner tự đưa lên.
- `~/littlehouse/.env.deploy` — chỉ chứa `TUNNEL_TOKEN`, dùng cho biến `${}` của Compose.

---

## Pha 0 — Chuẩn bị repo (làm ở máy dev)

### Task 1: Health endpoint cho Docker healthcheck

Docker cần một URL trả 200 để biết container đã sẵn sàng, và Compose cần nó để `cloudflared` chỉ
khởi động sau khi app sống. Repo hiện **không có** route nào như vậy (đã kiểm: `src/app/api/health`
không tồn tại).

Route này **cố ý không truy vấn DB**. Đây là _liveness_ (tiến trình còn sống), không phải _readiness_.
Nếu cho nó ping DB, một cú chớp mạng tới Supabase sẽ làm Docker giết và khởi động lại container —
biến sự cố 2 giây thành downtime 30 giây.

**Files:**

- Create: `src/app/api/health/route.ts`
- Test: `src/app/api/health/route.test.ts`

**Interfaces:**

- Consumes: `jsonOk` từ `@/lib/api-helpers` (chữ ký: `jsonOk<T>(data: T, status = 200)` →
  `NextResponse.json({ success: true, data }, { status })`, xem `src/lib/api-helpers.ts:20`).
- Produces: `GET(): Promise<Response>` trả 200 với body `{ success: true, data: { status: "ok", uptime: number } }`.
  Task 4 (`docker-compose.yml`) và Task 6 (`deploy.sh`) đều gọi `GET /api/health` và **chỉ** kiểm HTTP 200.

- [ ] **Step 1: Viết test đỏ trước**

Tạo `src/app/api/health/route.test.ts`:

```ts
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

  it("trả uptime là số không âm", async () => {
    const res = await GET();
    const body = await res.json();
    expect(typeof body.data.uptime).toBe("number");
    expect(body.data.uptime).toBeGreaterThanOrEqual(0);
  });

  it("KHÔNG truy vấn DB — prisma bị mock rỗng mà vẫn 200", async () => {
    // prisma được mock thành {} ở trên: mọi lời gọi prisma.* sẽ ném TypeError.
    // Test này xanh chính là bằng chứng route không chạm DB.
    const res = await GET();
    expect(res.status).toBe(200);
  });
});
```

- [ ] **Step 2: Chạy test, phải thấy ĐỎ**

```bash
npx vitest run src/app/api/health/route.test.ts
```

Kỳ vọng: FAIL với lỗi đại ý `Failed to load url ./route` / `Cannot find module './route'`.
**Thấy đỏ rồi mới được viết implementation.** Nếu nó xanh ngay, nghĩa là bạn đã tạo nhầm file
`route.ts` trước — xoá đi và làm lại.

- [ ] **Step 3: Viết implementation tối thiểu**

Tạo `src/app/api/health/route.ts`:

```ts
import { jsonOk } from "@/lib/api-helpers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// ─── GET /api/health ──────────────────────────────────────────────────────────
// Liveness probe cho Docker healthcheck (docker-compose.yml) và cho
// deploy/deploy.sh sau khi swap container.
//
// CỐ Ý KHÔNG chạm DB. Đây là "tiến trình còn sống", không phải "phụ thuộc còn
// sống": nếu probe ping Supabase thì một cú chớp mạng sẽ khiến Docker giết và
// dựng lại container, biến sự cố 2 giây thành downtime hàng chục giây.
// Không cần auth — không lộ gì ngoài uptime.
export async function GET() {
  return jsonOk({ status: "ok", uptime: Math.floor(process.uptime()) });
}
```

- [ ] **Step 4: Chạy lại test, phải XANH**

```bash
npx vitest run src/app/api/health/route.test.ts
```

Kỳ vọng: 3 test PASS.

- [ ] **Step 5: Format + commit**

```bash
npx prettier --write src/app/api/health/route.ts src/app/api/health/route.test.ts
git add src/app/api/health/route.ts src/app/api/health/route.test.ts
git commit -m "feat(ops): thêm GET /api/health làm liveness probe cho Docker"
```

---

### Task 2: `output: "standalone"` và gỡ `DATABASE_URL` khỏi build

Hai thay đổi trong cùng một file, cùng một lý do (đóng gói được vào image), nên đi chung một task.

**Vì sao `output: "standalone"`:** thiếu nó, image phải ôm nguyên `node_modules` **1.4 GB** (số đo
thật trên máy Oracle). Standalone gom đúng phần cần chạy, thường còn ~150–200 MB.

**Vì sao bỏ khối `env`:** `next.config.ts:14-16` hiện có

```ts
env: {
  DATABASE_URL: process.env.DATABASE_URL,
},
```

Next **nhúng cứng** giá trị này vào bundle lúc build. Hệ quả trên Docker: image sẽ **chứa chuỗi kết
nối DB production**, phải build lại mỗi khi đổi môi trường, và không bao giờ được đẩy lên registry
công khai. Bỏ khối này đi thì server đọc `process.env.DATABASE_URL` bình thường lúc chạy, image trở
nên trung tính với môi trường — build một lần, chạy ở đâu cũng được.

**Đã kiểm trước, không phải suy đoán:** grep `.next/static` (phần gửi tới trình duyệt) của bản build
hiện tại **không** chứa chuỗi kết nối nào — 0 file khớp `pooler.supabase.com`. Chuỗi chỉ xuất hiện
trong `.next/server/chunks` và `.next/required-server-files.json`. Nên **đây không phải lỗ hổng lộ
credential ra client**; nó là vấn đề đóng gói image.

**Files:**

- Modify: `next.config.ts:10-18` (khối `env`) và thêm `output`

**Interfaces:**

- Produces: build sinh ra `.next/standalone/server.js` + `.next/standalone/node_modules`.
  Task 3 (`Dockerfile`) copy đúng ba thứ: `.next/standalone`, `.next/static`, `public`.

- [ ] **Step 1: Sửa `next.config.ts`**

Thay khối:

```ts
const nextConfig: NextConfig = {
  reactStrictMode: true,
  compiler: {
    emotion: true,
  },
  pageExtensions: ["js", "jsx", "ts", "tsx", "md", "mdx"],
  // Ensure environment variables are available at build time
  env: {
    DATABASE_URL: process.env.DATABASE_URL,
  },
```

bằng:

```ts
const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Gói đúng phần cần chạy (server.js + node_modules đã trace) thay vì cả
  // node_modules 1.4 GB — image Docker từ ~1.5 GB xuống ~150-200 MB.
  output: "standalone",
  compiler: {
    emotion: true,
  },
  pageExtensions: ["js", "jsx", "ts", "tsx", "md", "mdx"],
```

Tức là: thêm `output: "standalone"`, **xoá hẳn** khối `env` (cả comment
`// Ensure environment variables are available at build time`).

- [ ] **Step 2: Build lại và xác minh standalone sinh ra**

```bash
rm -rf .next && npm run build
ls .next/standalone/server.js && du -sh .next/standalone
```

Kỳ vọng: `server.js` tồn tại. Ghi lại dung lượng `.next/standalone` để đối chiếu ở Task 3.

- [ ] **Step 3: Xác minh `DATABASE_URL` KHÔNG còn bị nhúng vào bundle server**

```bash
grep -rl "pooler.supabase.com" .next/server .next/standalone 2>/dev/null | wc -l
```

Kỳ vọng: `0`.

Nếu **khác 0**, dừng lại và báo owner — nghĩa là có code nào đó đọc `process.env.DATABASE_URL` ở
tầng bị bundle chứ không phải chỉ ở runtime; phải tìm ra chỗ đó trước khi đi tiếp, vì image sẽ mang
theo secret.

- [ ] **Step 4: Xác minh `sharp` có mặt trong standalone**

`sharp@^0.35.2` là dependency thật (`package.json:109`, kèm override `"sharp": "$sharp"` ở
`package.json:144`) và Next dùng nó để tối ưu ảnh lúc chạy. Output tracing **có thể** bỏ sót nó.

```bash
ls .next/standalone/node_modules/sharp 2>/dev/null && echo "SHARP OK" || echo "SHARP MISSING"
```

Nếu `SHARP MISSING`, thêm vào `next.config.ts` (cùng cấp với `output`):

```ts
  outputFileTracingIncludes: {
    "/**": ["./node_modules/sharp/**"],
  },
```

rồi build lại và kiểm lại cho tới khi `SHARP OK`.

- [ ] **Step 5: Xác minh Prisma Client có mặt trong standalone**

Prisma 7 dùng driver adapter (`@prisma/adapter-pg`, xem `src/lib/prisma.ts`) nên không có binary
query engine, nhưng client sinh ra vẫn phải được trace.

```bash
ls .next/standalone/node_modules/.prisma/client 2>/dev/null || ls .next/standalone/node_modules/@prisma/client 2>/dev/null
```

Kỳ vọng: ít nhất một trong hai đường dẫn tồn tại. Nếu **cả hai đều thiếu**, thêm
`"./node_modules/.prisma/**", "./node_modules/@prisma/client/**"` vào mảng `outputFileTracingIncludes`
ở Step 4 và build lại.

- [ ] **Step 6: Chạy suite để chắc không vỡ gì**

```bash
npm test
npm run typecheck
```

Kỳ vọng: xanh. Nếu có đỏ, đối chiếu memory `known-preexisting-test-env-issues` — mốc đỏ của repo là
**0**, nên bất kỳ test đỏ nào cũng là do thay đổi này gây ra, phải sửa chứ không được bỏ qua.

- [ ] **Step 7: Format + commit**

```bash
npx prettier --write next.config.ts
git add next.config.ts
git commit -m "build: bật output standalone, bỏ DATABASE_URL khỏi khối env của next.config"
```

---

### Task 3: Dockerfile + .dockerignore

**Files:**

- Create: `Dockerfile`
- Create: `.dockerignore`

**Interfaces:**

- Consumes: `.next/standalone` + `.next/static` từ Task 2; `GET /api/health` từ Task 1.
- Produces: image tag `littlehouse:local`, chạy `node server.js`, lắng nghe `0.0.0.0:3000`.
  Task 4 dùng đúng tag này.

- [ ] **Step 1: Tạo `.dockerignore`**

Viết **file này trước Dockerfile** — thiếu nó, `COPY . .` sẽ nhét cả `node_modules`, `.next` cũ và
**`.env.local` chứa secrets thật** vào image.

```
node_modules
.next
.git
.github
coverage
playwright-report
test-results
docs
e2e
*.log

# TUYỆT ĐỐI không để env lọt vào image — secrets được nạp lúc CHẠY qua env_file.
.env
.env.*
!.env.sample

# Artefact chỉ dùng ở máy dev
tsconfig.test.tsbuildinfo
*.pdf
```

- [ ] **Step 2: Tạo `Dockerfile`**

```dockerfile
# syntax=docker/dockerfile:1

# Base bookworm-slim (glibc) chứ KHÔNG phải alpine (musl): sharp và Prisma đều
# có đường dùng glibc mượt hơn, tránh cả một lớp lỗi native khó chẩn đoán.
# Image được build NGAY TRÊN máy Oracle (aarch64) nên không cần buildx/QEMU.

# ─── deps ─────────────────────────────────────────────────────────────────────
FROM node:24-bookworm-slim AS deps
WORKDIR /app
# prisma/ và prisma.config.ts phải có mặt TRƯỚC `npm ci`: package.json khai
# "postinstall": "prisma generate", npm chạy nó ngay trong lệnh ci và sẽ hỏng
# nếu thiếu schema.
COPY package.json package-lock.json ./
COPY prisma ./prisma
COPY prisma.config.ts ./
RUN npm ci

# ─── builder ──────────────────────────────────────────────────────────────────
FROM node:24-bookworm-slim AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# src/lib/prisma.ts NÉM LỖI ngay lúc import nếu thiếu DATABASE_URL, mà next build
# có import đồ thị module đó. Hai biến dưới đây chỉ để build chạy trót lọt; sau
# Task 2 (đã bỏ khối `env` khỏi next.config) chúng KHÔNG bị nhúng vào bundle.
ENV DATABASE_URL=postgresql://build:build@127.0.0.1:5432/build
ENV DIRECT_URL=postgresql://build:build@127.0.0.1:5432/build
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build

# ─── runner ───────────────────────────────────────────────────────────────────
FROM node:24-bookworm-slim AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
# 0.0.0.0 để container khác trong docker network gọi được; KHÔNG publish ra host.
ENV HOSTNAME=0.0.0.0

RUN groupadd --system --gid 1001 nodejs \
 && useradd --system --uid 1001 --gid nodejs nextjs

# standalone KHÔNG tự gom public/ và .next/static — phải copy tay, đây là hành vi
# có tài liệu của Next, không phải workaround.
COPY --from=builder /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static

USER nextjs
EXPOSE 3000
CMD ["node", "server.js"]
```

- [ ] **Step 3: Commit (chưa build được ở máy dev nếu là Windows/x86 — build ở Task 6)**

```bash
git add Dockerfile .dockerignore
git commit -m "build: Dockerfile 3 stage cho Next standalone trên arm64"
```

---

### Task 4: docker-compose.yml

**Files:**

- Create: `docker-compose.yml`
- Modify: `.gitignore` (thêm `.env.deploy`)

**Interfaces:**

- Consumes: image từ Task 3; `GET /api/health` từ Task 1.
- Produces: service `app` reachable tại `http://app:3000` **từ trong network `edge`**, và tại
  `http://127.0.0.1:3000` **trên host** (chỉ loopback). Task 11 dựa vào cổng loopback này để chạy cron.

- [ ] **Step 1: Tạo `docker-compose.yml`**

```yaml
# Hai service, một network nội bộ. KHÔNG có ingress công khai:
# cloudflared mở kết nối ĐI RA tới Cloudflare, nên máy không cần mở port nào.
services:
  app:
    build:
      context: .
      dockerfile: Dockerfile
    image: littlehouse:local
    restart: unless-stopped
    # Secrets nạp lúc CHẠY, không nằm trong image (.dockerignore đã chặn .env*).
    env_file:
      - .env.local
    environment:
      NODE_ENV: production
      PORT: "3000"
      HOSTNAME: "0.0.0.0"
    # Chỉ bind loopback của host — KHÔNG lộ ra Internet, iptables không phải đụng.
    # Cần cổng này để cron của host (Task 11) và deploy.sh gọi vào được.
    ports:
      - "127.0.0.1:3000:3000"
    healthcheck:
      # Dùng fetch của Node 24 để không phải cài curl vào runtime image.
      test:
        [
          "CMD",
          "node",
          "-e",
          "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))",
        ]
      interval: 15s
      timeout: 5s
      retries: 3
      start_period: 30s
    networks:
      - edge

  cloudflared:
    image: cloudflare/cloudflared:latest
    restart: unless-stopped
    command: tunnel --no-autoupdate run
    environment:
      # Lấy từ .env.deploy (khác .env.local!) — xem README ở Task 6.
      TUNNEL_TOKEN: ${TUNNEL_TOKEN:?TUNNEL_TOKEN chua duoc dat trong .env.deploy}
    depends_on:
      app:
        condition: service_healthy
    networks:
      - edge

networks:
  edge:
    driver: bridge
```

**Chú ý một điểm dễ nhầm:** có **hai** file env khác nhau, cùng nằm ở `~/littlehouse/`:

- `.env.local` — biến của **app**, được `env_file` bơm vào container.
- `.env.deploy` — chỉ chứa `TUNNEL_TOKEN`, dùng cho phép nội suy `${...}` của Compose. Compose đọc
  file này khi được truyền qua `--env-file`.

- [ ] **Step 2: Thêm `.env.deploy` vào `.gitignore`**

Mở `.gitignore`, thêm vào cuối:

```
# Token của Cloudflare Tunnel — chỉ tồn tại trên máy Oracle
.env.deploy
```

- [ ] **Step 3: Kiểm cú pháp compose (chạy được ở máy dev nếu có Docker; nếu không, hoãn tới Task 6)**

```bash
docker compose config --quiet && echo "COMPOSE OK"
```

Kỳ vọng: in `COMPOSE OK`. Nếu báo thiếu `TUNNEL_TOKEN` thì đúng như thiết kế — tạo tạm
`.env.deploy` với `TUNNEL_TOKEN=dummy` để kiểm cú pháp rồi xoá.

- [ ] **Step 4: Commit**

```bash
git add docker-compose.yml .gitignore
git commit -m "build: docker compose cho app + cloudflared, khong publish port cong khai"
```

---

## Pha 1 — Dựng máy Oracle chạy song song

> Từ đây trở đi phần lớn là thao tác **trên máy Oracle**. Lệnh SSH mẫu:
> `ssh -i "C:/Users/lcdkhoa/.ssh/ssh-key-2026-08-10.key" ubuntu@146.235.21.21`

### Task 5: Cài Docker Engine + Compose plugin trên máy Oracle

Máy hiện chỉ có `git`, `python3` và `node` (đã kiểm 2026-08-10, xem memory
`oracle-cloud-vs-vercel-benchmark`).

**Files:** không đụng file trong repo.

**Interfaces:**

- Produces: `docker` và `docker compose` chạy được với user `ubuntu` không cần `sudo`.
  Mọi task sau đều giả định điều này.

- [ ] **Step 1: Cài Docker theo repo chính thức (bản trong apt của Ubuntu 22.04 quá cũ)**

```bash
sudo apt-get update
sudo apt-get install -y ca-certificates curl gnupg
sudo install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg | sudo gpg --dearmor -o /etc/apt/keyrings/docker.gpg
sudo chmod a+r /etc/apt/keyrings/docker.gpg
echo "deb [arch=arm64 signed-by=/etc/apt/keyrings/docker.gpg] https://download.docker.com/linux/ubuntu jammy stable" \
  | sudo tee /etc/apt/sources.list.d/docker.list > /dev/null
sudo apt-get update
sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
```

Chú ý `arch=arm64` và tên bản `jammy` (Ubuntu 22.04) — sai một trong hai thì apt báo không tìm thấy gói.

- [ ] **Step 2: Cho user `ubuntu` chạy docker không cần sudo**

```bash
sudo usermod -aG docker ubuntu
```

Sau lệnh này **phải thoát SSH và đăng nhập lại** thì group mới có hiệu lực.

- [ ] **Step 3: Xác minh**

```bash
docker --version
docker compose version
docker run --rm hello-world
```

Kỳ vọng: cả ba chạy được, `hello-world` in ra thông điệp chào và không đòi `sudo`.

- [ ] **Step 4: Xác minh iptables KHÔNG bị Docker mở thêm cổng nào ra ngoài**

Docker tự chèn chain của nó vào iptables. Vì compose chỉ bind `127.0.0.1:3000`, không được có
luật nào mở cổng ra ngoài.

```bash
sudo iptables -L INPUT -n --line-numbers
sudo iptables -t nat -L DOCKER -n
```

Kỳ vọng: chain `INPUT` vẫn như trước (chỉ `22` là NEW được ACCEPT, cuối cùng là REJECT).
Ghi lại output để đối chiếu ở **Task 6 Step 7** (kiểm từ ngoài xem có cổng nào bị mở không).

---

### Task 6: Cloudflare Tunnel tới hostname tạm + deploy lần đầu

**Chọn hostname tạm:** `staging.ngoinhanho.com.vn`. Lý do dùng subdomain của chính domain đang có,
không phải domain lạ: `src/lib/auth-server.ts:74` dựng `trustedOrigins` từ `BETTER_AUTH_URL` cộng
hostname của các brand; và `src/brands/registry.ts` phân giải brand **chỉ** theo Host. Host lạ rơi về
brand mặc định `nha-nho` (`src/brands/nha-nho.ts:116` — brand mặc định không claim host nào), đúng
brand chính, nên staging hiển thị đúng giao diện.

**Files:** không đụng file trong repo.

**Interfaces:**

- Consumes: `docker-compose.yml` (Task 4), `Dockerfile` (Task 3).
- Produces: `https://staging.ngoinhanho.com.vn` phục vụ app từ máy Oracle.

- [ ] **Step 1: Owner tạo tunnel trên Cloudflare dashboard**

Đây là việc **owner tự làm** (cần đăng nhập Cloudflare):

1. Zero Trust → Networks → Tunnels → **Create a tunnel** → chọn **Cloudflared** → đặt tên
   `littlehouse-oracle`.
2. Copy **tunnel token** (chuỗi dài bắt đầu bằng `ey...`).
3. Tab **Public Hostname** → **Add a public hostname**:
   - Subdomain: `staging` · Domain: `ngoinhanho.com.vn`
   - Service: **HTTP** · URL: `app:3000`
     (tên service trong docker network, **không** phải `localhost` — `cloudflared` chạy trong
     container riêng, `localhost` của nó là chính nó.)

- [ ] **Step 2: Đưa mã nguồn lên máy**

```bash
ssh ... 'git clone https://github.com/lcdkhoa/thelittlehouse-project.git ~/littlehouse && cd ~/littlehouse && git checkout feat/oracle-deploy'
```

Repo private nên `git clone` sẽ hỏi credential. Owner tự chạy lệnh này với Personal Access Token,
hoặc thêm deploy key. **Không** đưa PAT vào plan/commit.

- [ ] **Step 3: Owner đưa `.env.local` lên máy**

Owner tự chạy ở máy Windows (agent bị classifier chặn copy secrets):

```
! scp -i "C:/Users/lcdkhoa/.ssh/ssh-key-2026-08-10.key" "D:/personal_repo/littlehouse-project/.env.local" ubuntu@146.235.21.21:/home/ubuntu/littlehouse/.env.local
```

Rồi **bắt buộc** sửa ba biến cho staging (nếu không, đăng nhập sẽ hỏng CSRF):

```bash
ssh ... 'cd ~/littlehouse && chmod 600 .env.local && \
  sed -i "s#^BETTER_AUTH_URL=.*#BETTER_AUTH_URL=https://staging.ngoinhanho.com.vn#" .env.local && \
  sed -i "/^CRON_SECRET=/d" .env.local'
```

- `BETTER_AUTH_URL` → `https://staging.ngoinhanho.com.vn`: `src/lib/auth-server.ts:36` dùng biến này
  làm `appUrl`, và `:74` đưa nó vào `trustedOrigins`. Để nguyên `localhost:3000` thì mọi POST auth từ
  staging bị từ chối vì origin không tin cậy.
- **Xoá `CRON_SECRET`**: đây là cầu chì. Không có biến này, cả 4 cron route trả 401 vô điều kiện
  (`src/app/api/cron/media-purge/route.ts:26-28` và ba route còn lại cùng khuôn). Kể cả ai đó gọi
  nhầm, cron trên Oracle **không thể** chạy trong pha song song.

- [ ] **Step 4: Tạo `.env.deploy` với tunnel token**

```bash
ssh ... 'cd ~/littlehouse && printf "TUNNEL_TOKEN=%s\n" "<DÁN_TOKEN_Ở_ĐÂY>" > .env.deploy && chmod 600 .env.deploy'
```

- [ ] **Step 5: Build + chạy lần đầu**

```bash
cd ~/littlehouse
docker compose --env-file .env.deploy up -d --build
```

Build ước tính ~2–4 phút (đo trực tiếp trên máy: `npm ci` 31.6 s + `next build` 1 m 32 s, cộng thêm
overhead layer của Docker).

- [ ] **Step 6: Xác minh**

```bash
docker compose --env-file .env.deploy ps
curl -s -o /dev/null -w "health: http=%{http_code}\n" http://127.0.0.1:3000/api/health
curl -s -o /dev/null -w "staging: http=%{http_code} ttfb=%{time_starttransfer}s\n" https://staging.ngoinhanho.com.vn/pricing
```

Kỳ vọng: `app` ở trạng thái `healthy`, `cloudflared` `running`, health trả 200, staging trả 200.

- [ ] **Step 7: Xác minh máy VẪN không mở thêm port nào ra Internet**

Từ **máy dev** (không phải từ trong máy Oracle):

```bash
python -c "
import socket
for p in (80,443,3000):
    s=socket.socket(); s.settimeout(4)
    try:
        s.connect(('146.235.21.21',p)); print(f'port {p}: MỞ  <-- SAI, phải đóng'); s.close()
    except Exception as e:
        print(f'port {p}: đóng (đúng) [{type(e).__name__}]')
"
```

Kỳ vọng: cả ba đều **đóng**. Nếu có cổng nào mở, dừng lại — nghĩa là Docker đã chèn luật iptables
ngoài dự kiến, phải xử lý trước khi đi tiếp.

---

### Task 7: Smoke test đủ 4 vai trên staging

`CLAUDE.md` bắt buộc kiểm hành vi theo **từng vai**, không chỉ nhánh happy của một vai. Staging dùng
**DB production thật**, nên chỉ làm thao tác **đọc**; không tạo/xoá dữ liệu.

**Files:** không đụng file trong repo. Kết quả ghi vào phần "Kết quả" ở cuối plan này.

**Interfaces:**

- Consumes: `https://staging.ngoinhanho.com.vn` từ Task 6.

- [ ] **Step 1: Kiểm khách ẩn danh**

```bash
for p in / /pricing /login /help /courses; do
  printf "%-12s " "$p"
  curl -s -o /dev/null -w "http=%{http_code} ttfb=%{time_starttransfer}s\n" "https://staging.ngoinhanho.com.vn$p"
done
```

Kỳ vọng: `/`, `/pricing`, `/login`, `/help` → 200 (đều nằm trong `PUBLIC_PATHS` của
`src/proxy.ts`); `/courses` → 307 về `/login` (đã xác minh: `/courses` **không** public).

- [ ] **Step 2: Owner đăng nhập bằng trình duyệt, lần lượt 4 vai**

Việc này **owner làm tay** trên `https://staging.ngoinhanho.com.vn`. Với mỗi vai, xác nhận:

| Vai                       | Phải thấy                                                                               |
| ------------------------- | --------------------------------------------------------------------------------------- |
| `student`                 | `/courses` liệt kê khoá đã ghi danh; vào `/learn` được; thanh tiến độ đúng              |
| `teacher` (chủ khoá)      | `/teach` liệt kê khoá của mình; mở được `/teach/courses/[id]`                           |
| **co-teacher** (ACCEPTED) | thấy khoá được mời; **ổ khoá tính theo tier của CHỦ khoá**, không phải của mình (D-219) |
| `admin`                   | vào được khu admin; bỏ qua mọi cổng tier                                                |

- [ ] **Step 3: Kiểm ba thứ chắc chắn khác Vercel**

1. **Đăng nhập Google** — nếu dùng, Google Console phải có
   `https://staging.ngoinhanho.com.vn/api/auth/callback/google` trong Authorized redirect URIs.
   Chưa thêm thì nút Google sẽ báo `redirect_uri_mismatch`. Owner tự thêm hoặc chấp nhận bỏ qua ở
   pha staging (ghi rõ vào bảng kết quả là "chưa kiểm").
2. **Ảnh** — mở một trang có ảnh khoá học, xác nhận `next/image` render được (đây là bài kiểm thật
   cho `sharp` ở Task 2 Step 4).
3. **Log geo** — `src/proxy.ts` đọc `x-vercel-ip-country/region/city`; trên Oracle ba header này
   **luôn rỗng**, nên log visit sẽ mất phần geo. Đây là **suy giảm chấp nhận được**, không phải bug;
   nếu sau này cần lại thì Cloudflare gửi `cf-ipcountry`. Chỉ ghi nhận, **không sửa ở plan này**.

- [ ] **Step 4: Chạy Playwright trỏ vào staging**

`playwright.config.ts:13` đọc `PLAYWRIGHT_BASE_URL` và bỏ qua `webServer` khi biến này được đặt.

```bash
PLAYWRIGHT_BASE_URL=https://staging.ngoinhanho.com.vn npx playwright test e2e/auth.spec.ts
```

Kỳ vọng: pass. Nếu đỏ, đọc kỹ trước khi kết luận — có thể là test giả định dữ liệu seed mà DB
production không có, chứ không phải lỗi hosting. Ghi rõ nguyên nhân vào bảng kết quả.

---

## Pha 2 — CI/CD

### Task 8: Workflow CI cho pull request

**Files:**

- Create: `.github/workflows/ci.yml`

**Interfaces:**

- Produces: check `ci` bắt buộc xanh trước khi merge vào `master`. Task 9 chỉ chạy sau khi đã lên `master`.

- [ ] **Step 1: Tạo `.github/workflows/ci.yml`**

```yaml
name: CI

on:
  pull_request:
    branches: [master]
  push:
    branches: [master]

jobs:
  verify:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - uses: actions/setup-node@v4
        with:
          node-version: "24"
          cache: npm

      # postinstall = "prisma generate" nên bước này cũng sinh luôn Prisma Client.
      - run: npm ci

      - run: npm run lint

      - run: npm run typecheck

      # src/lib/prisma.ts ném lỗi lúc import nếu thiếu DATABASE_URL. Test đã mock
      # prisma ở chỗ cần, nhưng đặt biến giả cho chắc — KHÔNG dùng DB thật trong CI.
      - run: npm test
        env:
          DATABASE_URL: postgresql://ci:ci@127.0.0.1:5432/ci
          DIRECT_URL: postgresql://ci:ci@127.0.0.1:5432/ci
```

- [ ] **Step 2: Commit và mở PR để xác minh workflow chạy**

```bash
git add .github/workflows/ci.yml
git commit -m "ci: chay lint + typecheck + test tren pull request"
git push -u origin feat/oracle-deploy
```

Kỳ vọng: tab Actions trên GitHub hiện job `verify` và nó xanh. Nếu `npm run lint` hoặc `typecheck`
đỏ vì nợ cũ chứ không phải do branch này, **dừng lại và báo owner** — đừng nới lỏng workflow để làm
xanh.

---

### Task 9: Script deploy + workflow deploy qua SSH

Build **trên máy Oracle**, không build ở runner (runner là x86; máy là arm64).

Zero-downtime tuyệt đối cần hai container + đổi upstream. **Cố ý không làm** ở plan này: với ~20 user,
một khoảng gián đoạn 2–5 giây lúc swap container là đánh đổi đúng, không phải cẩu thả. Nếu sau này
cần, đó là một plan riêng.

**Files:**

- Create: `deploy/deploy.sh`
- Create: `.github/workflows/deploy-oracle.yml`

**Interfaces:**

- Consumes: `docker-compose.yml` (Task 4), `/api/health` (Task 1).
- Produces: `deploy/deploy.sh` — chạy trên máy Oracle, nhận `$1` = git ref cần deploy (mặc định
  `master`). Exit code khác 0 nếu health check sau swap không xanh.

- [ ] **Step 1: Tạo `deploy/deploy.sh`**

```bash
#!/usr/bin/env bash
# Chạy TRÊN máy Oracle. Build image tại chỗ (arm64) rồi swap container.
# Dùng: ./deploy/deploy.sh [git-ref]   (mặc định: master)
set -euo pipefail

REF="${1:-master}"
APP_DIR="/home/ubuntu/littlehouse"
HEALTH_URL="http://127.0.0.1:3000/api/health"

cd "$APP_DIR"

echo "==> Lấy mã nguồn ($REF)"
git fetch --all --prune
git checkout "$REF"
git reset --hard "origin/$REF"

echo "==> Build image"
docker compose --env-file .env.deploy build app

echo "==> Swap container"
docker compose --env-file .env.deploy up -d

echo "==> Chờ healthy (tối đa 90s)"
for i in $(seq 1 30); do
  if curl -fsS -o /dev/null "$HEALTH_URL"; then
    echo "==> OK sau ${i} lần thử"
    docker image prune -f >/dev/null 2>&1 || true
    exit 0
  fi
  sleep 3
done

echo "!! Health check HỎNG sau 90s — log 50 dòng cuối:" >&2
docker compose --env-file .env.deploy logs --tail=50 app >&2
exit 1
```

- [ ] **Step 2: Đánh dấu executable và commit**

```bash
git add deploy/deploy.sh
git update-index --chmod=+x deploy/deploy.sh
git commit -m "ops: script deploy build tai cho tren may Oracle"
```

- [ ] **Step 3: Owner tạo SSH key riêng cho GitHub Actions**

**Không** dùng lại key cá nhân. Owner chạy ở máy Windows:

```
! ssh-keygen -t ed25519 -C "github-actions-deploy" -f "C:/Users/lcdkhoa/.ssh/gha-deploy" -N ""
```

Rồi thêm public key vào máy Oracle:

```
! ssh -i "C:/Users/lcdkhoa/.ssh/ssh-key-2026-08-10.key" ubuntu@146.235.21.21 "mkdir -p ~/.ssh && chmod 700 ~/.ssh && cat >> ~/.ssh/authorized_keys" < "C:/Users/lcdkhoa/.ssh/gha-deploy.pub"
```

Cuối cùng, trên GitHub → Settings → Secrets and variables → Actions, tạo:

- `ORACLE_SSH_KEY` = **toàn bộ nội dung** file `C:/Users/lcdkhoa/.ssh/gha-deploy` (private key)
- `ORACLE_HOST` = `146.235.21.21`
- `ORACLE_USER` = `ubuntu`

- [ ] **Step 4: Tạo `.github/workflows/deploy-oracle.yml`**

```yaml
name: Deploy to Oracle

on:
  push:
    branches: [master]
  workflow_dispatch:

# Không cho hai lần deploy chồng lên nhau: lần sau chờ lần trước xong.
concurrency:
  group: deploy-oracle
  cancel-in-progress: false

jobs:
  deploy:
    runs-on: ubuntu-latest
    steps:
      - name: Nạp SSH key
        run: |
          mkdir -p ~/.ssh
          printf '%s\n' "${{ secrets.ORACLE_SSH_KEY }}" > ~/.ssh/id_ed25519
          chmod 600 ~/.ssh/id_ed25519
          ssh-keyscan -H "${{ secrets.ORACLE_HOST }}" >> ~/.ssh/known_hosts 2>/dev/null

      - name: Deploy
        run: |
          ssh -i ~/.ssh/id_ed25519 \
            "${{ secrets.ORACLE_USER }}@${{ secrets.ORACLE_HOST }}" \
            'bash /home/ubuntu/littlehouse/deploy/deploy.sh master'
```

Không có bước build/push image: build diễn ra trên máy đích, ngay trong `deploy.sh`.

- [ ] **Step 5: Xác minh bằng `workflow_dispatch`**

Sau khi merge branch vào `master`, vào tab Actions → **Deploy to Oracle** → **Run workflow**.

Kỳ vọng: job xanh, log có dòng `==> OK sau N lần thử`. Rồi kiểm lại từ ngoài:

```bash
curl -s -o /dev/null -w "http=%{http_code}\n" https://staging.ngoinhanho.com.vn/api/health
```

- [ ] **Step 6: Commit**

```bash
git add .github/workflows/deploy-oracle.yml
git commit -m "ci: deploy master sang Oracle qua SSH, build tai cho"
```

---

## Pha 3 — Chạy song song và quyết định

### Task 10: Chạy song song tối thiểu 7 ngày

Không có bước code. Đây là cổng chặn: **không cắt domain trước khi bảng dưới đủ xanh.**

**Files:** cập nhật bảng "Kết quả chạy song song" ở cuối plan này.

- [ ] **Step 1: Mỗi ngày, ghi một dòng đo**

```bash
ssh ... 'for i in 1 2 3; do curl -s -o /dev/null -w "oracle /pricing ttfb=%{time_starttransfer}s http=%{http_code}\n" https://staging.ngoinhanho.com.vn/pricing; done; for i in 1 2 3; do curl -s -o /dev/null -w "vercel /pricing ttfb=%{time_starttransfer}s http=%{http_code}\n" https://ngoinhanho.com.vn/pricing; done'
```

Chạy **từ máy Oracle** để cả hai cùng xuất phát từ Singapore — so từ VN sẽ lẫn nhiễu đường truyền
nhà mạng.

- [ ] **Step 2: Kiểm container có tự chết/restart không**

```bash
ssh ... 'cd ~/littlehouse && docker compose --env-file .env.deploy ps --format "{{.Name}} {{.Status}}"'
```

Kỳ vọng: `Up N days (healthy)`. Bất kỳ con số restart nào cũng phải truy nguyên trước khi cắt domain.

- [ ] **Step 3: Theo dõi RAM/đĩa**

```bash
ssh ... 'free -m | head -2; df -h / | tail -1; docker stats --no-stream --format "{{.Name}} cpu={{.CPUPerc}} mem={{.MemUsage}}"'
```

Mốc tham chiếu đã đo: server thường trú ~386 MB RSS, đĩa 3.3 GB/45 GB sau khi dọn. Đĩa phình nhanh
bất thường thường là do image cũ tích lại — `deploy.sh` đã có `docker image prune -f`.

- [ ] **Step 4: Cổng chặn — chỉ đi tiếp khi TẤT CẢ đều đúng**

- [ ] 7 ngày liên tục không có restart ngoài ý muốn
- [ ] Cả 4 vai đã kiểm tay xong (Task 7 Step 2)
- [ ] TTFB `/pricing` trên Oracle ổn định và không tệ hơn Vercel
- [ ] Deploy qua GitHub Actions đã chạy thành công ít nhất 3 lần
- [ ] Đĩa dùng < 50%, RAM dùng < 30%

---

## Pha 4 — Cắt domain

### Task 11: Chuyển cron sang Oracle (TRƯỚC khi cắt domain)

**Thứ tự trong task này quan trọng hơn nội dung.** Làm sai thứ tự là cron chạy hai nơi trên cùng một
DB production: thông báo nhân đôi, `expireDueSubscriptions` xử lý hai lần, `demo-accounts` cập nhật
user hai lần, `media-purge` xoá media hai lần.

**Files:**

- Create: `deploy/run-cron.sh`
- Create: `deploy/crontab.oracle`
- Modify: `vercel.json` (xoá mảng `crons`)

**Interfaces:**

- Consumes: cổng loopback `127.0.0.1:3000` từ Task 4; `CRON_SECRET` trong `.env.local` trên máy.
- Produces: `deploy/run-cron.sh <ten-cron>` — exit 0 khi endpoint trả 200, khác 0 nếu không.
  `deploy/crontab.oracle` gọi script này 4 lần/ngày.

- [ ] **Step 1: Tạo `deploy/run-cron.sh`**

**Không** dùng `source .env.local` để lấy secret. Hai lý do cụ thể:

1. `DATABASE_URL` trong file đó chứa `?pgbouncer=true`; các giá trị khác có thể chứa `&`, `#` hoặc
   dấu cách. `source` sẽ diễn giải chúng như cú pháp shell — nhẹ thì gán sai, nặng thì `&` đẩy lệnh
   chạy nền.
2. File này được `scp` từ Windows nên **có CRLF**. `source` sẽ để `\r` dính vào cuối giá trị, và
   header `Authorization: Bearer sekret\r` không bao giờ khớp — cron im lặng trả 401 mỗi đêm.

```bash
#!/usr/bin/env bash
# Gọi một cron endpoint của app đang chạy trong container.
# Dùng: ./deploy/run-cron.sh <ten-cron>
set -euo pipefail

NAME="${1:?thieu ten cron}"
ENV_FILE="/home/ubuntu/littlehouse/.env.local"

# Bóc đúng một dòng, cắt bỏ CR của Windows. KHÔNG source cả file (xem comment
# trong plan: giá trị khác chứa ký tự shell sẽ vỡ).
SECRET="$(grep -m1 '^CRON_SECRET=' "$ENV_FILE" | cut -d= -f2- | tr -d '\r\n')"
if [ -z "$SECRET" ]; then
  echo "$(date -u +%FT%TZ) $NAME: KHONG doc duoc CRON_SECRET tu $ENV_FILE" >&2
  exit 1
fi

OUT="$(mktemp)"
trap 'rm -f "$OUT"' EXIT

CODE="$(curl -sS -m 300 -o "$OUT" -w '%{http_code}' \
  -H "Authorization: Bearer $SECRET" \
  "http://127.0.0.1:3000/api/cron/$NAME")"

echo "$(date -u +%FT%TZ) $NAME http=$CODE $(head -c 300 "$OUT")"
[ "$CODE" = "200" ]
```

- [ ] **Step 2: Tạo `deploy/crontab.oracle`**

Giữ nguyên giờ của `vercel.json` (Vercel chạy theo **UTC**), nên crontab cũng phải chạy theo UTC.

```cron
# Cron thay cho mảng "crons" đã gỡ khỏi vercel.json.
# Cài bằng: crontab deploy/crontab.oracle
# Giờ theo UTC để khớp đúng lịch cũ của Vercel.
CRON_TZ=UTC
SHELL=/bin/bash

0 2 * * * /home/ubuntu/littlehouse/deploy/run-cron.sh subscriptions >> /home/ubuntu/cron.log 2>&1
0 3 * * * /home/ubuntu/littlehouse/deploy/run-cron.sh notifications-cleanup >> /home/ubuntu/cron.log 2>&1
0 4 * * * /home/ubuntu/littlehouse/deploy/run-cron.sh demo-accounts >> /home/ubuntu/cron.log 2>&1
0 5 * * * /home/ubuntu/littlehouse/deploy/run-cron.sh media-purge >> /home/ubuntu/cron.log 2>&1
```

- [ ] **Step 3: Commit hai file mới + TẮT cron bên Vercel**

Sửa `vercel.json`, xoá toàn bộ mảng `crons`, còn lại:

```json
{
  "$schema": "https://openapi.vercel.sh/vercel.json"
}
```

```bash
npx prettier --write vercel.json
git add vercel.json deploy/crontab.oracle deploy/run-cron.sh
git update-index --chmod=+x deploy/run-cron.sh
git commit -m "ops: chuyen cron tu Vercel sang crontab tren Oracle"
git push
```

**Chờ deploy Vercel xong và xác nhận** trên Vercel → Settings → Cron Jobs rằng danh sách đã rỗng.
Chỉ khi đó mới sang Step 4.

- [ ] **Step 4: Bật `CRON_SECRET` trên máy Oracle rồi cài crontab**

Owner tự chạy (chứa secret):

```
! ssh -i "C:/Users/lcdkhoa/.ssh/ssh-key-2026-08-10.key" ubuntu@146.235.21.21 "cd ~/littlehouse && git pull && printf 'CRON_SECRET=%s\n' '<GIÁ_TRỊ_THẬT>' >> .env.local && docker compose --env-file .env.deploy up -d && crontab deploy/crontab.oracle && crontab -l"
```

- [ ] **Step 5: Chạy tay một cron vô hại để xác minh đường dây**

`notifications-cleanup` là cái an toàn nhất để thử (chỉ xoá thông báo đã hết hạn).

```bash
ssh ... '~/littlehouse/deploy/run-cron.sh notifications-cleanup'
```

Kỳ vọng: một dòng dạng `2026-... notifications-cleanup http=200 {"success":true,"data":{"deleted":N}}`.

- `http=401` ⇒ `CRON_SECRET` chưa vào được container (quên `docker compose up -d` sau khi sửa
  `.env.local`), **hoặc** secret dính `\r` — script đã `tr -d '\r\n'` nên nếu vẫn 401 thì là lý do đầu.
- `KHONG doc duoc CRON_SECRET` ⇒ dòng `CRON_SECRET=` chưa có trong `.env.local`.

- [ ] **Step 6: Sáng hôm sau kiểm log**

```bash
ssh ... 'tail -20 ~/cron.log'
```

Kỳ vọng: 4 dòng phản hồi JSON, không có dòng lỗi curl.

---

### Task 12: Cắt domain sang Oracle

**Files:** không đụng file trong repo. Toàn bộ là thao tác trên Cloudflare + Vercel.

- [ ] **Step 1: Đổi `BETTER_AUTH_URL` trên máy về domain chính**

```bash
ssh ... 'cd ~/littlehouse && sed -i "s#^BETTER_AUTH_URL=.*#BETTER_AUTH_URL=https://ngoinhanho.com.vn#" .env.local && docker compose --env-file .env.deploy up -d'
```

Bỏ qua bước này là toàn bộ đăng nhập hỏng ngay khi cắt: `trustedOrigins` sẽ vẫn chỉ tin staging.

- [ ] **Step 2: Thêm hostname chính vào tunnel**

Trên Cloudflare Zero Trust → Tunnels → `littlehouse-oracle` → Public Hostname → Add:

- Domain: `ngoinhanho.com.vn` (apex, để trống subdomain) → Service `HTTP` → `app:3000`
- Thêm tiếp `www.ngoinhanho.com.vn` → cùng service
  (`src/proxy.ts` có `canonicalHostRedirect` chuyển 308 từ `www.` về apex — cần `www.` cũng tới được
  app thì cú redirect đó mới xảy ra thay vì lỗi DNS.)

Cloudflare sẽ tự thay bản ghi DNS của apex thành CNAME trỏ vào tunnel.

- [ ] **Step 3: Xác minh ngay lập tức, từ nhiều phía**

```bash
curl -sI https://ngoinhanho.com.vn/pricing | grep -iE "^(http|server|cf-)"
curl -s -o /dev/null -w "apex   http=%{http_code} ttfb=%{time_starttransfer}s\n" https://ngoinhanho.com.vn/pricing
curl -s -o /dev/null -w "www    http=%{http_code}\n" https://www.ngoinhanho.com.vn/pricing
```

Kỳ vọng: **không còn header `x-vercel-id`** (bằng chứng lưu lượng đã rời Vercel), `www` trả 308.

- [ ] **Step 4: Owner đăng nhập lại bằng cả 4 vai trên domain chính**

Lặp bảng ở Task 7 Step 2, lần này trên `https://ngoinhanho.com.vn`. **Bắt buộc** — cookie phiên gắn
theo host, nên đây là đường code khác với staging.

- [ ] **Step 5: GIỮ Vercel còn đó ít nhất 14 ngày**

**Không xoá project Vercel.** Nó là đường lùi: nếu Oracle hỏng, chỉ cần trỏ DNS về lại Vercel là
xong. Chỉ dọn sau khi Oracle chạy ổn 14 ngày.

---

### Task 13: Close-out

- [ ] **Step 1: Thêm entry vào Decision Log**

`Edit` phần đuôi `];` của mảng `DECISIONS[]` trong `docs/changelogs.html` — **không đọc cả file**
(~100k token). Thêm:

```js
,{ "id":"D-368", "date":"<ngày cắt domain>", "decision":"**Rời Vercel Hobby sang Oracle Cloud Ampere A1 (free), Docker Compose thuần sau Cloudflare Tunnel.** Nguyên nhân trực tiếp là trần **Fluid Active CPU 4 giờ/tháng** của gói Hobby (đã dùng 2h56m) — với ~20 học sinh/giáo viên là cạn. Máy free cho ~2.920 CPU-giờ/tháng, gấp ~730×. Bỏ hẳn hướng k8s/API gateway/dashboard tự viết: một app, một node, k8s không mua được HA mà chỉ thêm thuế RAM+độ phức tạp.",
   "notes":"Số đo thật trên máy: `npm ci` 31.6s, `next build` 1m32s (CPU chỉ 218%/400%), đỉnh RAM 2.27GB, `.next` 142MB, server thường trú 386MB, khởi động 150ms. TTFB `/pricing` đo cùng từ Singapore: Vercel 178–508ms (cold 3 051ms) vs Oracle 51–59ms; `/courses` chỉ là redirect 307 mà Vercel mất 722ms còn Oracle 2.7ms — chênh lệch là cold start, không phải công việc thật. Latency DB là HOÀ (Vercel đã ở `sin1`, cạnh Supabase, RTT 2–3ms) nên KHÔNG được dùng nó làm lý do. Cố ý KHÔNG làm: zero-downtime blue/green (blip 2–5s lúc swap là đánh đổi đúng ở quy mô này), HA đa node, ARM build trên CI (runner x86 phải qua QEMU — build ngay trên máy đích thay thế). Bẫy: `next.config.ts` từng nhúng cứng `DATABASE_URL` vào build (đã gỡ); cron phải TẮT bên Vercel TRƯỚC khi bật trên Oracle vì cả 4 đều ghi DB production.",
   "tags":["Ops","Infra","Performance"] }
```

Kiểm `docs/changelogs.html` xem ID lớn nhất hiện tại (`Read` ~20 dòng cuối) và tăng lên 1 — đừng
tin con số `D-368` ở trên nếu đã có entry mới hơn.

- [ ] **Step 2: Cập nhật memory**

Sửa `C:\Users\lcdkhoa\.claude\projects\D--personal-repo-littlehouse-project\memory\oracle-cloud-vs-vercel-benchmark.md`:
đổi phần "Trạng thái máy sau khi dọn" thành mô tả hệ thống đang chạy production, và thêm dòng
"Khuyến nghị đã đưa" → "**Đã thi hành**, xem `docs/superpowers/plans/2026-08-10-oracle-cloud-migration.md`".

- [ ] **Step 3: Sửa `CLAUDE.md` + `AGENTS.md`**

Dòng trong phần Overview hiện ghi _"Deploys to Vercel automatically when a PR is merged to `master`"_
— không còn đúng. Sửa thành mô tả deploy sang Oracle.

**Bắt buộc sửa CẢ HAI file** với nội dung giống hệt nhau (`CLAUDE.md` và `AGENTS.md` ở thư mục gốc);
sửa một file mà quên file kia là lỗi đã từng làm agent khác đi sai suốt 5 ngày (memory
`agents-md-must-mirror-claude-md`).

```bash
npx prettier --write CLAUDE.md AGENTS.md
git add CLAUDE.md AGENTS.md docs/changelogs.html
git commit -m "docs: ghi D-368 chuyen hosting sang Oracle, cap nhat CLAUDE.md + AGENTS.md"
```

---

## Kết quả

### Dựng máy (Task 6, 2026-08-10)

| Hạng mục                      | Kết quả                                              |
| ----------------------------- | ---------------------------------------------------- |
| Image `littlehouse:local`     | **525 MB**                                           |
| Container khoẻ sau            | 4 giây · `next start` 150 ms                         |
| RAM container                 | **417 MB** / 23.4 GB                                 |
| Đĩa sau khi có image          | 7.8 GB / 45 GB (18%)                                 |
| `staging.ngoinhanho.com.vn`   | `/api/health` 200 · `/pricing` 200 · `/login` 200    |
| Port 80/443/3000 **từ ngoài** | **đóng cả ba** (TimeoutError) — mục tiêu cốt lõi đạt |
| TTFB từ VN                    | `/pricing` 476 ms · `/login` 248 ms                  |

**Lỗi thật đã sửa dọc đường:** build đầu hỏng với
`PrismaConfigEnvError: Cannot resolve environment variable: DIRECT_URL`.
`prisma.config.ts:18` khai `url: env("DIRECT_URL")` và `env()` của `prisma/config` **ném lỗi** khi
thiếu biến; `postinstall` = `prisma generate` chạy **ngay trong `npm ci`**, nên stage `deps` cũng
phải có biến chứ không chỉ stage `builder`. **Cùng lỗi đó có sẵn trong `ci.yml`** (env chỉ gắn cho
bước `npm test`, `npm ci` sẽ hỏng y hệt) — đã đưa lên mức job. Commit `33e199c6`.

### Smoke test (Task 7)

Khách ẩn danh trên staging — khớp chính xác `src/proxy.ts`:

| Route                                 | Kết quả                        |
| ------------------------------------- | ------------------------------ |
| `/` · `/pricing` · `/login` · `/help` | 200 (nằm trong `PUBLIC_PATHS`) |
| `/courses` · `/teach` · `/account`    | 307 → `/login?next=…`          |

**Playwright `e2e/auth.spec.ts`: 2 đỏ / 1 xanh trên staging — nhưng ĐỎ Y HỆT trên Vercel
production.** Không phải lỗi di trú. Nguyên nhân: trang login render **tiếng Việt** ("Mật khẩu",
"Đăng ký"), còn test tìm nhãn tiếng Anh (`getByLabel(/password/i)`,
`getByRole("link", {name:/sign up/i})`). Nợ có sẵn giữa e2e và app, **ngoài phạm vi plan này** —
xem mục "cố ý không làm".

| Vai                   | Kết quả | Ghi chú                                                     |
| --------------------- | ------- | ----------------------------------------------------------- |
| ẩn danh               | ✅      | bảng trên                                                   |
| student               |         | owner kiểm tay                                              |
| teacher (chủ khoá)    |         | owner kiểm tay                                              |
| co-teacher (ACCEPTED) |         | owner kiểm tay — **ổ khoá phải theo tier CHỦ khoá** (D-219) |
| admin                 |         | owner kiểm tay                                              |
| Google login          |         | cần thêm redirect URI staging vào Google Console            |
| next/image (sharp)    |         | owner kiểm tay                                              |

### Chạy song song (Task 10)

| Ngày | Oracle `/pricing` ttfb | Vercel `/pricing` ttfb | Restart | RAM | Đĩa | Ghi chú |
| ---- | ---------------------- | ---------------------- | ------- | --- | --- | ------- |
|      |                        |                        |         |     |     |         |

---

## Những thứ CỐ Ý không làm

Ghi ra để phiên sau không tưởng là bỏ sót:

- **Zero-downtime blue/green.** Swap container gián đoạn 2–5 giây. Ở quy mô ~20 user, dựng hai
  container + đổi upstream là chi phí phức tạp không đáng.
- **HA / node thứ hai.** Một máy, một AZ, không SLA. Đây là đánh đổi **có ý thức** để giữ $0. Rủi ro
  đi kèm: máy chết là site chết cho tới khi dựng lại tay.
- **Đừng terminate instance A1 này.** Capacity Ampere A1 ở Singapore khan hiếm; xoá đi có thể không
  xin lại được. Chưa kiểm chứng bằng số đo, nhưng rủi ro đủ lớn để không thử.
- **k8s / k3s, API gateway, dashboard quản lý tự viết.** Đã phân tích và loại: repo tham chiếu của
  owner (`360f-portcontrol-backend`) chạy `replicas: 1`, cpu limit `0.3` — k8s ở đó giải bài toán
  _nhiều service × nhiều team × 3 môi trường_, không phải HA cho một service. littlehouse có một
  service, một môi trường, một người.
- **Sửa geo logging.** `src/proxy.ts` đọc `x-vercel-ip-*`; trên Oracle sẽ rỗng. Chấp nhận suy giảm.
- **Sửa 3 route upload đang đụng trần 4.5 MB của Vercel.** Trần đó biến mất khi rời Vercel, nhưng
  `src/app/api/media/upload-image/route.ts:31` vẫn còn cap 4 MB **trong code** — nới nó là thay đổi
  hành vi sản phẩm, thuộc plan khác.
- **Cập nhật `docs/html/` + `docs/md/`.** Không thuộc 8 chủ đề blueprint bao phủ.
- **Sửa 2 test đỏ trong `e2e/auth.spec.ts`.** Chúng tìm nhãn tiếng Anh
  (`getByLabel(/password/i)`, `getByRole("link", {name:/sign up/i})`) trong khi trang login render
  tiếng Việt. **Đã đối chứng: đỏ y hệt trên Vercel production**, nên là nợ có sẵn chứ không phải hệ
  quả di trú. Sửa nó là đổi hành vi test/locale — thuộc plan khác, đừng gộp vào đây.

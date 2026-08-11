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
# prisma.config.ts:18 khai `url: env("DIRECT_URL")`, và `env()` của prisma/config
# NÉM LỖI khi biến thiếu (PrismaConfigEnvError). Vì postinstall = "prisma generate"
# chạy ngay bên trong `npm ci`, stage NÀY cũng phải có biến — không chỉ stage
# builder. Giá trị giả, `generate` không hề kết nối DB.
ENV DATABASE_URL=postgresql://build:build@127.0.0.1:5432/build
ENV DIRECT_URL=postgresql://build:build@127.0.0.1:5432/build
RUN npm ci

# ─── builder ──────────────────────────────────────────────────────────────────
FROM node:24-bookworm-slim AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# src/lib/prisma.ts NÉM LỖI ngay lúc import nếu thiếu DATABASE_URL, mà next build
# có import đồ thị module đó. Hai biến dưới đây chỉ để build chạy trót lọt; sau
# khi khối `env` đã bị gỡ khỏi next.config.ts, chúng KHÔNG bị nhúng vào bundle.
ENV DATABASE_URL=postgresql://build:build@127.0.0.1:5432/build
ENV DIRECT_URL=postgresql://build:build@127.0.0.1:5432/build
ENV NEXT_TELEMETRY_DISABLED=1
ARG NEXT_PUBLIC_AUTH_GOOGLE=true
ENV NEXT_PUBLIC_AUTH_GOOGLE=$NEXT_PUBLIC_AUTH_GOOGLE
ARG NEXT_PUBLIC_APP_VERSION=v1.0.0
ENV NEXT_PUBLIC_APP_VERSION=$NEXT_PUBLIC_APP_VERSION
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

#!/usr/bin/env bash
# Chạy TRÊN máy Oracle. Build image tại chỗ (arm64) rồi swap container.
# Dùng: ./deploy/deploy.sh [git-ref]   (mặc định: master)
set -euo pipefail

REF="${1:-master}"
APP_DIR="/home/ubuntu/littlehouse"
HEALTH_URL="http://127.0.0.1:3000/api/health"

cd "$APP_DIR"

# ─── Cổng cấu hình (D-401) ────────────────────────────────────────────────────
# Container mới lên nhưng thiếu biến trong .env.local thì trang vẫn "healthy" —
# lỗi chỉ lộ ra khi có người dùng chạm đúng tính năng đó (chuyện đã xảy ra:
# NEXT_PUBLIC_APP_URL thiếu, khách bấm thanh toán mới vỡ). /api/health trả cờ
# `config`; danh sách biến thiếu nằm trong log container, KHÔNG trả ra Internet.
# Cổng này chạy SAU khi swap: nó báo động và trả mã lỗi cho GitHub Actions, chứ
# không ngăn được container đã chạy.
check_env_config() {
  local health_json
  health_json="$(curl -fsS "$HEALTH_URL" 2>/dev/null || true)"
  if [ -z "$health_json" ]; then
    echo "!! Không đọc được $HEALTH_URL — BỎ QUA cổng cấu hình (không phải 'cấu hình đủ')." >&2
    return 0
  fi
  if ! printf '%s' "$health_json" | grep -q '"config":"incomplete"'; then
    echo "==> Cấu hình môi trường: đủ"
    return 0
  fi

  echo "" >&2
  echo "!! THIẾU BIẾN MÔI TRƯỜNG trong .env.local — chi tiết từ log container:" >&2
  docker compose --env-file .env.deploy logs app 2>/dev/null | grep -F "[env-check]" -A 40 | tail -n 40 >&2 || true
  echo "" >&2
  if [ "${ALLOW_INCOMPLETE_ENV:-0}" = "1" ]; then
    echo "!! ALLOW_INCOMPLETE_ENV=1 — bỏ qua theo yêu cầu, deploy vẫn tính là THÀNH CÔNG." >&2
    return 0
  fi
  echo "!! Sửa .env.local rồi chạy: docker compose --env-file .env.deploy up -d --force-recreate app" >&2
  echo "!! Cố tình bỏ qua thì đặt ALLOW_INCOMPLETE_ENV=1." >&2
  exit 1
}

echo "==> Lấy mã nguồn ($REF)"
git fetch --all --prune
if git rev-parse --verify "origin/$REF" >/dev/null 2>&1; then
  git checkout "$REF"
  git reset --hard "origin/$REF"
else
  git checkout "$REF"
  git reset --hard "$REF"
fi

echo "==> Build image ($REF)"
docker compose --env-file .env.deploy build --build-arg NEXT_PUBLIC_APP_VERSION="$REF" app

echo "==> Swap container"
docker compose --env-file .env.deploy up -d

echo "==> Chờ healthy (tối đa 90s)"
for i in $(seq 1 30); do
  if curl -fsS -o /dev/null "$HEALTH_URL"; then
    echo "==> OK sau ${i} lần thử"
    docker image prune -f >/dev/null 2>&1 || true
    check_env_config
    exit 0
  fi
  sleep 3
done

echo "!! Health check HỎNG sau 90s — log 50 dòng cuối:" >&2
docker compose --env-file .env.deploy logs --tail=50 app >&2
exit 1

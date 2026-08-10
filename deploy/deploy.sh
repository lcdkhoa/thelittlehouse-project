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

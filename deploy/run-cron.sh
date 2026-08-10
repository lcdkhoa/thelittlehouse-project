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

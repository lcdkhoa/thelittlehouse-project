import { jsonOk } from "@/lib/api-helpers";
import { checkEnv } from "@/lib/env-requirements";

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
//
// `config` (D-401) là CỜ, không phải báo cáo: endpoint này public qua Cloudflare
// tunnel nên không được liệt kê tên biến đang thiếu. Danh sách đầy đủ in ra log
// container lúc khởi động (src/instrumentation.ts) và deploy/deploy.sh dựa vào
// đúng cờ này để cảnh báo. `status` KHÔNG đổi theo cấu hình — nếu probe đỏ vì
// thiếu biến thì Docker sẽ giết container liên tục.
export async function GET() {
  return jsonOk({
    status: "ok",
    version: process.env.NEXT_PUBLIC_APP_VERSION || "v1.0.0",
    uptime: Math.floor(process.uptime()),
    config: checkEnv().ok ? "ok" : "incomplete",
  });
}

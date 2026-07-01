# VietQR Payment Integration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace VNPay and MoMo payment gateways with a manual VietQR transfer flow, including a client instructions/polling page, automatic admin email alerts, and an admin order management interface.

**Architecture:** Integrate a new `"VIETQR"` mock provider into the existing payment adapter pattern. Modify the checkout endpoint to route to a new `/order?id=<orderCode>` client page and send admin alert emails. Build a `/admin/orders` page for manual approval/cancellation.

**Tech Stack:** Next.js 16 App Router, React 19, TypeScript, Prisma 7, PostgreSQL (Supabase), Material UI (MUI 9), Resend Email.

## Global Constraints
*   Do not use TailwindCSS. Use Material UI components and styling tokens.
*   Enforce strict RBAC: users can only view their own orders; only `admin` roles can list or patch orders.
*   Wrap all API handler bodies in `try/catch` delegating to `handleApiError`.

---

## File Structure & Dependencies Map

```mermaid
graph TD
    A[UpgradeForm.tsx] -->|Checkout API| B[checkout/route.ts]
    B -->|Registry| C[vietqr.ts]
    B -->|Email Templates| D[email/templates.ts]
    E[order/page.tsx] -->|Polling Status| F[status/route.ts]
    G[admin/orders/page.tsx] -->|List/Patch APIs| H[admin/orders APIs]
    H -->|Activation Logic| I[subscription.ts]
```

---

## Tasks

### Task 1: Update Payment Provider Types & Registry

**Files:**
*   Modify: `src/lib/payments/types.ts`
*   Create: `src/lib/payments/vietqr.ts`
*   Modify: `src/lib/payments/index.ts`

**Interfaces:**
*   Consumes: Existing payment types and registry.
*   Produces: `"VIETQR"` in `PaymentProviderName` type and `vietqrProvider` in `PROVIDERS`.

- [ ] **Step 1: Modify types in `src/lib/payments/types.ts`**
    Add `"VIETQR"` to `PaymentProviderName` type definition on line 1:
    ```typescript
    export type PaymentProviderName = "MOMO" | "VNPAY" | "VIETQR";
    ```
- [ ] **Step 2: Create `src/lib/payments/vietqr.ts`**
    Write the VietQR provider adapter that implements `PaymentProvider`:
    ```typescript
    import { PaymentProvider, CreatePaymentCtx, IpnResult, ReturnResult, OrderForPayment } from "./types";

    export const vietqrProvider: PaymentProvider = {
      name: "VIETQR",
      async createPayment(order: OrderForPayment, ctx: CreatePaymentCtx) {
        const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
        return {
          redirectUrl: `${appUrl}/order?id=${order.orderCode}`,
        };
      },
      verifyIpn(params: Record<string, string>): IpnResult {
        return {
          valid: false,
          orderCode: "",
          gatewayTxnRef: "",
          amount: 0,
          success: false,
          raw: {},
        };
      },
      verifyReturn(params: Record<string, string>): ReturnResult {
        return {
          valid: false,
          orderCode: "",
          success: false,
        };
      },
    };
    ```
- [ ] **Step 3: Register provider in `src/lib/payments/index.ts`**
    Import `vietqrProvider` and add it to `PROVIDERS` registry around line 7:
    ```typescript
    import { vietqrProvider } from "./vietqr";
    // ... inside PROVIDERS:
    VIETQR: vietqrProvider,
    ```
- [ ] **Step 4: Verify build succeeds**
    Run `npm run build` in the terminal and verify that no TypeScript compilation errors occur.
- [ ] **Step 5: Commit changes**
    ```bash
    git add src/lib/payments/types.ts src/lib/payments/vietqr.ts src/lib/payments/index.ts
    git commit -m "feat(payments): register VIETQR provider adapter"
    ```

---

### Task 2: Create Admin Notification Email Template

**Files:**
*   Modify: `src/lib/email/templates.ts`

**Interfaces:**
*   Produces: `adminOrderNotificationEmail(to, order, user)` returning `EmailMessage`.

- [ ] **Step 1: Add translation strings and email helper**
    Open `src/lib/email/templates.ts` and add the `adminOrderNotificationEmail` function at the bottom:
    ```typescript
    export function adminOrderNotificationEmail(
      to: string,
      order: { orderCode: string; amount: number; planKey: string; interval: string },
      user: { name?: string | null; email: string },
    ): EmailMessage {
      const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
      const adminUrl = `${appUrl}/admin/orders?status=PENDING`;
      const subject = `[Little House] Yêu cầu kích hoạt đơn hàng ${order.orderCode}`;
      const heading = "Yêu cầu thanh toán đơn hàng mới";
      const intro = `Khách hàng <strong>${user.name || "Chưa đặt tên"}</strong> (${user.email}) vừa tạo một đơn hàng thanh toán chuyển khoản qua VietQR. Vui lòng kiểm tra tài khoản ngân hàng của bạn và phê duyệt giao dịch.`;
      
      const detailsHtml = `
        <div style="background-color: #F9FAFB; border: 1px solid #E5E7EB; border-radius: 8px; padding: 20px; margin: 20px 0; font-size: 14px; line-height: 1.5; color: #374151;">
          <div style="margin-bottom: 8px;"><strong>Mã đơn hàng:</strong> <code style="background-color: #F3F4F6; padding: 2px 6px; border-radius: 4px; font-family: monospace;">${order.orderCode}</code></div>
          <div style="margin-bottom: 8px;"><strong>Gói học:</strong> ${order.planKey.toUpperCase()} (${order.interval === "MONTH" ? "Tháng" : "Năm"})</div>
          <div style="margin-bottom: 8px;"><strong>Số tiền:</strong> ${order.amount.toLocaleString("vi-VN")} ₫</div>
        </div>
      `;

      return {
        to,
        subject,
        html: layout({
          heading,
          intro: intro + detailsHtml,
          cta: { label: "Xem & Duyệt Đơn Hàng", url: adminUrl },
          outro: "💡 Hãy chắc chắn rằng bạn đã nhận được tiền trong tài khoản ngân hàng trước khi kích hoạt gói thành viên.",
          footnote: "© Little House Admin System",
          fallbackLabel: "Nếu nút trên không hoạt động, bạn có thể truy cập link trực tiếp dưới đây:",
        }),
        text: `Đơn hàng mới: ${order.orderCode}\nKhách hàng: ${user.email}\nSố tiền: ${order.amount.toLocaleString("vi-VN")} ₫\nGói: ${order.planKey}\nXem và duyệt tại: ${adminUrl}`,
      };
    }
    ```
- [ ] **Step 2: Verify compile**
    Run `npm run build` to verify there are no syntax or type errors.
- [ ] **Step 3: Commit changes**
    ```bash
    git add src/lib/email/templates.ts
    git commit -m "feat(email): add admin order notification template"
    ```

---

### Task 3: Modify Checkout Endpoint to Support VietQR & Send Email

**Files:**
*   Modify: `src/app/api/payments/checkout/route.ts`

**Interfaces:**
*   Consumes: `adminOrderNotificationEmail` and `sendEmail` helper.
*   Produces: Order database record and redirect to `/order?id=<orderCode>`.

- [ ] **Step 1: Modify `/api/payments/checkout` Zod schema and endpoint logic**
    Add `"VIETQR"` to Zod schema validator, import template & email tools, and send email when `provider === "VIETQR"`.
    Modify the file [checkout/route.ts](file:///D:/personal_repo/littlehouse-project/src/app/api/payments/checkout/route.ts):
    Update imports:
    ```typescript
    import { sendEmail } from "@/lib/email";
    import { adminOrderNotificationEmail } from "@/lib/email/templates";
    ```
    Update `checkoutSchema`:
    ```typescript
    const checkoutSchema = z.object({
      planKey: z.string(),
      interval: z.enum(["MONTH", "YEAR"]),
      provider: z.enum(["MOMO", "VNPAY", "VIETQR"]),
    });
    ```
    Insert the VietQR email logic right after the `paymentProvider.createPayment` call:
    ```typescript
    // Call payment provider adapter
    const paymentProvider = getProvider(provider as PaymentProviderName);
    const { redirectUrl } = await paymentProvider.createPayment(
      {
        orderCode: order.orderCode,
        amount: order.amount,
        planKey: order.planKey,
        interval: order.interval,
      },
      {
        returnUrl,
        ipnUrl,
        clientIp,
      },
    );

    // If payment is via manual VietQR transfer, notify admin via email
    if (provider === "VIETQR") {
      try {
        const adminEmail = process.env.ADMIN_EMAIL;
        if (adminEmail) {
          const emailTemplate = adminOrderNotificationEmail(adminEmail, order, {
            name: user.name,
            email: user.email,
          });
          await sendEmail(emailTemplate);
        } else {
          console.warn("[checkout] process.env.ADMIN_EMAIL is not configured");
        }
      } catch (emailErr) {
        console.error("[checkout] failed to send admin email alert:", emailErr);
      }
    }
    ```
- [ ] **Step 2: Verify build**
    Run `npm run build`.
- [ ] **Step 3: Commit changes**
    ```bash
    git add src/app/api/payments/checkout/route.ts
    git commit -m "feat(checkout): support VIETQR provider and send admin email notification"
    ```

---

### Task 4: Hide MoMo/VNPay & Show VietQR Option in Billing Form

**Files:**
*   Modify: `src/app/upgrade/UpgradeForm.tsx`

**Interfaces:**
*   Consumes: i18n keys for UpgradeForm.
*   Produces: Replaced payment option selection UI.

- [ ] **Step 1: Update provider state type and default value**
    Change the `provider` state around line 59:
    ```typescript
    const [provider, setProvider] = useState<"VNPAY" | "MOMO" | "VIETQR">("VIETQR");
    ```
- [ ] **Step 2: Modify the payment provider selection JSX**
    In `src/app/upgrade/UpgradeForm.tsx`, locate the `<FormControl component="fieldset" ...>` block (around lines 261-322).
    Wrap the old RadioGroup for MoMo/VNPay in a comment block noting reactivation instructions, and render a styled card for VietQR bank transfer selection instead:
    ```typescript
    {/* 
      TODO: Re-enable MoMo & VNPay radio selections when business registration is completed.
      To restore, uncomment the block below and remove the VietQR informational card.
    */}
    {/*
    <FormControl component="fieldset" sx={{ width: "100%" }}>
      ...
    </FormControl>
    */}

    <Box
      sx={{
        border: "1px solid",
        borderColor: "primary.main",
        borderRadius: `${tokens.radius.sm}px`,
        p: 3,
        backgroundColor: "primary.50",
      }}
    >
      <Stack spacing={1}>
        <Typography variant="subtitle1" sx={{ fontWeight: 700, color: "primary.main" }}>
          Phương thức: Chuyển khoản Ngân hàng (VietQR)
        </Typography>
        <Typography variant="body2" color="text.secondary">
          Bạn sẽ thanh toán chuyển khoản qua ngân hàng. Hệ thống quét mã QR tự động sẽ cung cấp đầy đủ thông tin số tiền và nội dung chuyển khoản sau khi bạn bấm nút thanh toán dưới đây.
        </Typography>
      </Stack>
    </Box>
    ```
- [ ] **Step 3: Verify build**
    Run `npm run build`.
- [ ] **Step 4: Commit changes**
    ```bash
    git add src/app/upgrade/UpgradeForm.tsx
    git commit -m "feat(upgrade): show VietQR payment info card and hide MoMo/VNPay options"
    ```

---

### Task 5: Create Secure Order Details API Endpoint

**Files:**
*   Create: `src/app/api/payments/orders/by-id/[orderId]/route.ts`

**Interfaces:**
*   Consumes: Logged-in user context.
*   Produces: Order record details in JSON format (if requested by owner).

- [ ] **Step 1: Create endpoint file**
    Write the endpoint details validating owner permissions:
    ```typescript
    import { NextRequest } from "next/server";
    import { prisma } from "@/lib/prisma";
    import { requireAuth } from "@/lib/auth";
    import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";

    export const runtime = "nodejs";
    export const dynamic = "force-dynamic";

    type Params = { params: Promise<{ orderId: string }> };

    export async function GET(req: NextRequest, { params }: Params) {
      try {
        const user = await requireAuth(req);
        const { orderId } = await params;

        const order = await prisma.order.findUnique({
          where: { id: orderId },
        });

        if (!order) {
          return jsonError(404, "Order not found");
        }

        if (order.userId !== user.id) {
          return jsonError(403, "You do not have permission to view this order");
        }

        return jsonOk({
          id: order.id,
          orderCode: order.orderCode,
          planKey: order.planKey,
          amount: order.amount,
          provider: order.provider,
          status: order.status,
          expiresAt: order.expiresAt,
          createdAt: order.createdAt,
        });
      } catch (err) {
        return handleApiError(err, "payments:order-by-id");
      }
    }
    ```
- [ ] **Step 2: Verify compile**
    Run `npm run build`.
- [ ] **Step 3: Commit changes**
    ```bash
    git add src/app/api/payments/orders/by-id/[orderId]/route.ts
    git commit -m "feat(api): add endpoint to fetch order by ID with ownership check"
    ```

---

### Task 6: Implement Order Payment Page `/order` with Status Polling

**Files:**
*   Create: `src/app/order/page.tsx`

**Interfaces:**
*   Consumes: `/api/payments/orders/by-id/[orderId]` and `/api/payments/orders/[orderCode]/status` endpoints.
*   Produces: HTML page showing VietQR codes, instructions, and automatic redirect on success.

- [ ] **Step 1: Write `src/app/order/page.tsx`**
    Implement MUI 9 styled page that reads `?id=<orderId/orderCode>` from URL, loads order info, polls status, and redirects upon confirmation.
    *(Since the user requested using `orderCode` for `?id=zzzz`, we look up the order using the orderCode query param. To be flexible and support both order ID or orderCode, we will first search by `orderCode`. If not found, we look up by `id` as fallback).*
    ```typescript
    "use client";

    import { Suspense, useEffect, useState, useRef } from "react";
    import { useSearchParams, useRouter } from "next/navigation";
    import { Box, Button, CircularProgress, Paper, Stack, Typography, Divider, Alert } from "@mui/material";
    import CheckCircleOutlinedIcon from "@mui/icons-material/CheckCircleOutlined";
    import ErrorOutlinedIcon from "@mui/icons-material/ErrorOutlined";
    import QRCodeIcon from "@mui/icons-material/QrCode";
    import PageContainer from "@/components/PageContainer";
    import { useTranslation } from "@/contexts/LocaleContext";
    import { tokens } from "@/styles/color";
    import { authClient } from "@/lib/auth-client";

    interface OrderData {
      id: string;
      orderCode: string;
      planKey: string;
      amount: number;
      provider: string;
      status: string;
      expiresAt: string;
    }

    function OrderDetailInner() {
      const { t, locale } = useTranslation();
      const searchParams = useSearchParams();
      const router = useRouter();
      const bcp47 = locale === "en" ? "en-US" : "vi-VN";

      const paramId = searchParams.get("id");

      const [loading, setLoading] = useState(true);
      const [errorMsg, setErrorMsg] = useState<string | null>(null);
      const [order, setOrder] = useState<OrderData | null>(null);
      const [status, setStatus] = useState<string>("PENDING");

      const hasStartedPoll = useRef(false);

      useEffect(() => {
        if (!paramId) {
          setErrorMsg("Không tìm thấy thông tin đơn hàng.");
          setLoading(false);
          return;
        }

        const fetchOrder = async () => {
          try {
            // First check status by orderCode (which is the user's preference)
            const res = await fetch(`/api/payments/orders/${paramId}/status`);
            if (res.ok) {
              const json = await res.json();
              if (json.success) {
                // If it exists, retrieve details using the status response metadata
                // or query by ID as fallback.
                const detailsRes = await fetch(`/api/payments/orders/by-id/${paramId}`);
                let detailsJson;
                if (detailsRes.ok) {
                  detailsJson = await detailsRes.json();
                }

                if (detailsJson?.success) {
                  setOrder(detailsJson.data);
                  setStatus(detailsJson.data.status);
                } else {
                  // Fallback snapshot from status check
                  setOrder({
                    id: "",
                    orderCode: paramId,
                    planKey: json.data.planKey,
                    amount: json.data.amount,
                    provider: json.data.provider,
                    status: json.data.status,
                    expiresAt: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
                  });
                  setStatus(json.data.status);
                }
                setLoading(false);
                return;
              }
            }

            // Fallback: If status check fails by code, try fetching directly by CUID order ID
            const resId = await fetch(`/api/payments/orders/by-id/${paramId}`);
            if (resId.ok) {
              const jsonId = await resId.json();
              if (jsonId.success) {
                setOrder(jsonId.data);
                setStatus(jsonId.data.status);
                setLoading(false);
                return;
              }
            }

            setErrorMsg("Không tìm thấy đơn hàng hoặc bạn không có quyền truy cập.");
          } catch (err) {
            console.error("Error fetching order:", err);
            setErrorMsg("Đã xảy ra lỗi khi tải thông tin đơn hàng.");
          } finally {
            setLoading(false);
          }
        };

        fetchOrder();
      }, [paramId]);

      // Polling Status Logic
      useEffect(() => {
        if (!order || status !== "PENDING" || hasStartedPoll.current) return;
        hasStartedPoll.current = true;

        const maxPollDuration = 15 * 60 * 1000; // 15 mins
        const pollIntervalTime = 5000; // 5 seconds
        const startTime = Date.now();

        let intervalId: NodeJS.Timeout;

        const checkStatus = async () => {
          if (document.hidden) return; // Skip polling if page is invisible

          if (Date.now() - startTime > maxPollDuration) {
            setStatus("EXPIRED");
            clearInterval(intervalId);
            return;
          }

          try {
            const code = order.orderCode;
            const res = await fetch(`/api/payments/orders/${code}/status`);
            if (res.ok) {
              const json = await res.json();
              if (json.success && json.data.status !== "PENDING") {
                setStatus(json.data.status);
                clearInterval(intervalId);

                if (json.data.status === "PAID") {
                  try {
                    if (typeof BroadcastChannel !== "undefined") {
                      new BroadcastChannel("subscription-updated").postMessage({
                        type: "tier-changed",
                      });
                    }
                  } catch {}

                  // Refresh Better Auth session
                  authClient
                    .getSession({ fetchOptions: { cache: "no-store" } })
                    .then(() => router.refresh())
                    .catch(() => router.refresh());
                }
              }
            }
          } catch (err) {
            console.error("Polling error:", err);
          }
        };

        intervalId = setInterval(checkStatus, pollIntervalTime);

        // Handle Page visibility changes
        const handleVisibilityChange = () => {
          if (!document.hidden) {
            checkStatus(); // Poll immediately when page is active again
          }
        };
        document.addEventListener("visibilitychange", handleVisibilityChange);

        return () => {
          clearInterval(intervalId);
          document.removeEventListener("visibilitychange", handleVisibilityChange);
        };
      }, [order, status, router]);

      if (loading) {
        return (
          <PageContainer tier="reading">
            <Box sx={{ display: "flex", justifyContent: "center", py: 8 }}>
              <CircularProgress />
            </Box>
          </PageContainer>
        );
      }

      if (errorMsg || !order) {
        return (
          <PageContainer tier="reading">
            <Paper sx={{ p: 4, textAlign: "center", borderRadius: `${tokens.radius.md}px` }}>
              <ErrorOutlinedIcon sx={{ fontSize: 60, color: "error.main", mb: 2 }} />
              <Typography variant="h5" sx={{ fontWeight: 700, mb: 2 }}>
                Lỗi truy cập
              </Typography>
              <Typography color="text.secondary" sx={{ mb: 4 }}>
                {errorMsg || "Yêu cầu không hợp lệ."}
              </Typography>
              <Button href="/pricing" variant="contained">
                Xem bảng giá
              </Button>
            </Paper>
          </PageContainer>
        );
      }

      const isPaid = status === "PAID";
      const isPending = status === "PENDING";
      const isFailed = ["FAILED", "EXPIRED", "CANCELED"].includes(status);

      return (
        <PageContainer tier="reading">
          <Paper
            elevation={0}
            sx={{
              p: { xs: 3, md: 5 },
              borderRadius: `${tokens.radius.md}px`,
              border: "1px solid",
              borderColor: "divider",
              backgroundColor: "background.paper",
            }}
          >
            {isPending && (
              <Stack spacing={4} sx={{ alignItems: "center" }}>
                <Stack spacing={1} sx={{ textAlign: "center" }}>
                  <Typography variant="h4" sx={{ fontWeight: 800, fontFamily: "var(--font-display)" }}>
                    Thanh toán đơn hàng
                  </Typography>
                  <Typography variant="body1" color="text.secondary">
                    Quét mã QR bằng ứng dụng ngân hàng của bạn để hoàn tất thanh toán.
                  </Typography>
                </Stack>

                <Stack
                  direction={{ xs: "column", md: "row" }}
                  spacing={4}
                  sx={{ width: "100%", alignItems: "center", justifyContent: "center" }}
                >
                  {/* QR Image Box */}
                  <Box
                    sx={{
                      p: 2,
                      border: "1px solid",
                      borderColor: "divider",
                      borderRadius: `${tokens.radius.sm}px`,
                      backgroundColor: "#fff",
                      boxShadow: "0 4px 12px rgba(0,0,0,0.05)",
                    }}
                  >
                    <Box
                      component="img"
                      src={`https://img.vietqr.io/image/vcb-1033229653-qr_only.png?amount=${order.amount}&addInfo=${order.orderCode}`}
                      alt="VietQR Payment Code"
                      sx={{ width: 280, height: 280, objectFit: "contain" }}
                    />
                  </Box>

                  {/* Transfer Details Panel */}
                  <Stack spacing={3} sx={{ flex: 1, width: "100%" }}>
                    <Alert severity="info" sx={{ borderRadius: `${tokens.radius.sm}px` }}>
                      Bạn cần chuyển khoản chính xác <strong>Số tiền</strong> và <strong>Nội dung chuyển khoản</strong> để hệ thống nhận diện giao dịch.
                    </Alert>

                    <Stack spacing={1.5}>
                      <Box sx={{ display: "flex", justifyContent: "space-between" }}>
                        <Typography color="text.secondary" variant="body2">Ngân hàng</Typography>
                        <Typography sx={{ fontWeight: 600 }} variant="body2">Vietcombank (VCB)</Typography>
                      </Box>
                      <Box sx={{ display: "flex", justifyContent: "space-between" }}>
                        <Typography color="text.secondary" variant="body2">Số tài khoản</Typography>
                        <Typography sx={{ fontWeight: 600, fontFamily: "var(--font-mono)" }} variant="body2">1033229653</Typography>
                      </Box>
                      <Box sx={{ display: "flex", justifyContent: "space-between" }}>
                        <Typography color="text.secondary" variant="body2">Số tiền chuyển</Typography>
                        <Typography sx={{ fontWeight: 700, color: "primary.main" }} variant="body2">
                          {order.amount.toLocaleString(bcp47)} ₫
                        </Typography>
                      </Box>
                      <Box sx={{ display: "flex", justifyContent: "space-between" }}>
                        <Typography color="text.secondary" variant="body2">Nội dung ghi chú</Typography>
                        <Typography
                          sx={{
                            fontWeight: 700,
                            fontFamily: "var(--font-mono)",
                            backgroundColor: "grey.100",
                            px: 1,
                            borderRadius: "4px",
                          }}
                          variant="body2"
                        >
                          {order.orderCode}
                        </Typography>
                      </Box>
                    </Stack>

                    <Divider />

                    <Stack direction="row" spacing={2} sx={{ alignItems: "center" }}>
                      <CircularProgress size={20} />
                      <Typography variant="body2" color="text.secondary" sx={{ fontWeight: 500 }}>
                        Đang chờ xác nhận giao dịch chuyển khoản...
                      </Typography>
                    </Stack>
                  </Stack>
                </Stack>
              </Stack>
            )}

            {isPaid && (
              <Stack spacing={4} sx={{ alignItems: "center", textAlign: "center", py: 4 }}>
                <Box
                  sx={{
                    width: 80,
                    height: 80,
                    borderRadius: "50%",
                    backgroundColor: "success.50",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <CheckCircleOutlinedIcon sx={{ fontSize: 56, color: "success.main" }} />
                </Box>
                <Stack spacing={1}>
                  <Typography variant="h4" sx={{ fontWeight: 800, fontFamily: "var(--font-display)" }}>
                    Thanh toán thành công!
                  </Typography>
                  <Typography variant="body1" color="text.secondary">
                    Gói tài khoản <strong>{order.planKey.toUpperCase()}</strong> của bạn đã được kích hoạt. Chúc bạn học tập vui vẻ!
                  </Typography>
                </Stack>
                <Button href="/account" variant="contained" size="large" sx={{ px: 4 }}>
                  Về trang cá nhân
                </Button>
              </Stack>
            )}

            {isFailed && (
              <Stack spacing={4} sx={{ alignItems: "center", textAlign: "center", py: 4 }}>
                <Box
                  sx={{
                    width: 80,
                    height: 80,
                    borderRadius: "50%",
                    backgroundColor: "error.50",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <ErrorOutlinedIcon sx={{ fontSize: 56, color: "error.main" }} />
                </Box>
                <Stack spacing={1}>
                  <Typography variant="h4" sx={{ fontWeight: 800, fontFamily: "var(--font-display)" }}>
                    Đơn hàng không thành công
                  </Typography>
                  <Typography variant="body1" color="text.secondary">
                    Đơn hàng ({order.orderCode}) đã bị hủy, hết hạn hoặc không thành công. Vui lòng thử lại.
                  </Typography>
                </Stack>
                <Button href="/pricing" variant="contained" size="large" sx={{ px: 4 }}>
                  Xem lại bảng giá
                </Button>
              </Stack>
            )}
          </Paper>
        </PageContainer>
      );
    }

    export default function OrderPage() {
      return (
        <Suspense fallback={
          <PageContainer tier="reading">
            <Box sx={{ display: "flex", justifyContent: "center", py: 8 }}>
              <CircularProgress />
            </Box>
          </PageContainer>
        }>
          <OrderDetailInner />
        </Suspense>
      );
    }
    ```
- [ ] **Step 2: Verify build**
    Run `npm run build`.
- [ ] **Step 3: Commit changes**
    ```bash
    git add src/app/order/page.tsx
    git commit -m "feat(order): implement order view page with VietQR instructions and status polling"
    ```

---

### Task 7: Create Admin Orders List API Endpoint

**Files:**
*   Create: `src/app/api/admin/orders/route.ts`

**Interfaces:**
*   Consumes: Logged-in admin role auth.
*   Produces: JSON list of all orders.

- [ ] **Step 1: Create endpoint file**
    Write endpoint code:
    ```typescript
    import { NextRequest } from "next/server";
    import { prisma } from "@/lib/prisma";
    import { requireAdmin } from "@/lib/auth";
    import { handleApiError, jsonOk } from "@/lib/api-helpers";

    export const runtime = "nodejs";
    export const dynamic = "force-dynamic";

    export async function GET(req: NextRequest) {
      try {
        await requireAdmin(req);

        const orders = await prisma.order.findMany({
          orderBy: { createdAt: "desc" },
          include: {
            user: {
              select: {
                id: true,
                name: true,
                email: true,
              },
            },
          },
        });

        return jsonOk(orders);
      } catch (err) {
        return handleApiError(err, "admin:list-orders");
      }
    }
    ```
- [ ] **Step 2: Verify compile**
    Run `npm run build`.
- [ ] **Step 3: Commit changes**
    ```bash
    git add src/app/api/admin/orders/route.ts
    git commit -m "feat(api-admin): implement list orders API route"
    ```

---

### Task 8: Create Admin Order Patch Status API Endpoint

**Files:**
*   Create: `src/app/api/admin/orders/[orderCode]/status/route.ts`

**Interfaces:**
*   Consumes: Logged-in admin context.
*   Produces: Updated order record, user tier update, subscription event logs.

- [ ] **Step 1: Create API endpoint file**
    Write code that checks authorization, updates DB states, calls `applySubscriptionForOrder`, and logs:
    ```typescript
    import { NextRequest } from "next/server";
    import { z } from "zod";
    import { prisma } from "@/lib/prisma";
    import { requireAdmin } from "@/lib/auth";
    import { applySubscriptionForOrder } from "@/lib/subscription";
    import { logAdminAction } from "@/lib/admin-audit";
    import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";

    export const runtime = "nodejs";
    export const dynamic = "force-dynamic";

    type Params = { params: Promise<{ orderCode: string }> };

    const patchStatusSchema = z.object({
      status: z.enum(["PAID", "CANCELED"]),
    });

    export async function PATCH(req: NextRequest, { params }: Params) {
      try {
        const admin = await requireAdmin(req);
        const { orderCode } = await params;
        const body = await req.json();
        const { status } = patchStatusSchema.parse(body);

        const order = await prisma.order.findUnique({
          where: { orderCode },
          include: { user: true },
        });

        if (!order) {
          return jsonError(404, "Order not found");
        }

        if (order.status !== "PENDING") {
          return jsonError(400, "Order is not pending review");
        }

        if (status === "PAID") {
          await prisma.$transaction(async (tx) => {
            // Update order status atomically
            await tx.order.update({
              where: { id: order.id },
              data: {
                status: "PAID",
                paidAt: new Date(),
                rawPayload: { activatedByAdmin: admin.email },
              },
            });

            // Grant subscription entitlement
            await applySubscriptionForOrder(order.id, tx);
          });

          await logAdminAction({
            actor: admin,
            action: "order.activate",
            targetUserId: order.userId,
            targetEmail: order.user.email,
            detail: { orderCode, orderId: order.id },
          });

          return jsonOk({ success: true, status: "PAID" });
        } else {
          // Cancel order
          await prisma.order.update({
            where: { id: order.id },
            data: {
              status: "CANCELED",
              rawPayload: { canceledByAdmin: admin.email },
            },
          });

          await logAdminAction({
            actor: admin,
            action: "order.cancel",
            targetUserId: order.userId,
            targetEmail: order.user.email,
            detail: { orderCode, orderId: order.id },
          });

          return jsonOk({ success: true, status: "CANCELED" });
        }
      } catch (err) {
        return handleApiError(err, "admin:patch-order-status");
      }
    }
    ```
- [ ] **Step 2: Verify compile**
    Run `npm run build`.
- [ ] **Step 3: Commit changes**
    ```bash
    git add src/app/api/admin/orders/[orderCode]/status/route.ts
    git commit -m "feat(api-admin): implement patch order status API route"
    ```

---

### Task 9: Implement Admin Orders Dashboard UI

**Files:**
*   Create: `src/app/admin/orders/page.tsx`
*   Modify: `src/app/admin/components/AdminNav.tsx`
*   Modify: `src/i18n/messages/vi.ts`
*   Modify: `src/i18n/messages/en.ts`

**Interfaces:**
*   Consumes: `/api/admin/orders` and `/api/admin/orders/[orderCode]/status` API endpoints.
*   Produces: Integrated orders tab in admin navbar and dashboard interface.

- [ ] **Step 1: Create translations**
    Add `orders` property under `admin.nav` in `src/i18n/messages/vi.ts` around line 299:
    ```typescript
    orders: "Đơn hàng",
    ```
    Add `orders` property under `admin.nav` in `src/i18n/messages/en.ts` around line 295:
    ```typescript
    orders: "Orders",
    ```
- [ ] **Step 2: Register dashboard tab**
    Open `src/app/admin/components/AdminNav.tsx` and append the new route link to the array:
    ```typescript
    { href: "/admin/orders", label: t("admin.nav.orders") },
    ```
- [ ] **Step 3: Create `src/app/admin/orders/page.tsx`**
    Create the table UI using MUI:
    ```typescript
    "use client";

    import { useEffect, useState } from "react";
    import {
      Box,
      Paper,
      Table,
      TableBody,
      TableCell,
      TableContainer,
      TableHead,
      TableRow,
      Typography,
      Button,
      Chip,
      CircularProgress,
      Alert,
      Dialog,
      DialogTitle,
      DialogContent,
      DialogContentText,
      DialogActions,
    } from "@mui/material";
    import CheckIcon from "@mui/icons-material/Check";
    import CloseIcon from "@mui/icons-material/Close";
    import PageContainer from "@/components/PageContainer";
    import { useTranslation } from "@/contexts/LocaleContext";

    interface Order {
      id: string;
      orderCode: string;
      planKey: string;
      amount: number;
      provider: string;
      status: string;
      createdAt: string;
      user: {
        name: string | null;
        email: string;
      };
    }

    export default function AdminOrdersPage() {
      const { t } = useTranslation();
      const [orders, setOrders] = useState<Order[]>([]);
      const [loading, setLoading] = useState(true);
      const [error, setError] = useState<string | null>(null);

      // Confirm dialog state
      const [dialogOpen, setDialogOpen] = useState(false);
      const [dialogType, setDialogType] = useState<"PAID" | "CANCELED">("PAID");
      const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
      const [actionLoading, setActionLoading] = useState(false);

      const fetchOrders = async () => {
        setLoading(true);
        try {
          const res = await fetch("/api/admin/orders");
          if (!res.ok) throw new Error("Failed to fetch orders");
          const json = await res.json();
          if (json.success) {
            setOrders(json.data);
          } else {
            throw new Error(json.error || "Failed");
          }
        } catch (err: any) {
          setError(err.message || "Error");
        } finally {
          setLoading(false);
        }
      };

      useEffect(() => {
        fetchOrders();
      }, []);

      const openConfirmDialog = (order: Order, type: "PAID" | "CANCELED") => {
        setSelectedOrder(order);
        setDialogType(type);
        setDialogOpen(true);
      };

      const handleConfirmAction = async () => {
        if (!selectedOrder) return;
        setActionLoading(true);
        try {
          const res = await fetch(`/api/admin/orders/${selectedOrder.orderCode}/status`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ status: dialogType }),
          });

          if (!res.ok) throw new Error("Failed to update status");
          const json = await res.json();
          if (json.success) {
            // Update local state
            setOrders((prev) =>
              prev.map((o) =>
                o.orderCode === selectedOrder.orderCode ? { ...o, status: dialogType } : o
              )
            );
          } else {
            throw new Error(json.error || "Failed");
          }
        } catch (err: any) {
          alert(`Lỗi: ${err.message}`);
        } finally {
          setActionLoading(false);
          setDialogOpen(false);
          setSelectedOrder(null);
        }
      };

      const getStatusChipColor = (status: string) => {
        switch (status) {
          case "PAID":
            return "success";
          case "PENDING":
            return "warning";
          case "CANCELED":
          case "FAILED":
            return "error";
          default:
            return "default";
        }
      };

      return (
        <PageContainer tier="reading">
          <Box sx={{ py: 4 }}>
            <Typography variant="h4" sx={{ fontWeight: 800, mb: 4, fontFamily: "var(--font-display)" }}>
              Quản lý Đơn hàng (VietQR)
            </Typography>

            {error && (
              <Alert severity="error" sx={{ mb: 4 }}>
                {error}
              </Alert>
            )}

            {loading ? (
              <Box sx={{ display: "flex", justifyContent: "center", py: 8 }}>
                <CircularProgress />
              </Box>
            ) : (
              <TableContainer component={Paper} variant="outlined" sx={{ borderRadius: "8px" }}>
                <Table>
                  <TableHead>
                    <TableRow>
                      <TableCell sx={{ fontWeight: 600 }}>Mã Đơn</TableCell>
                      <TableCell sx={{ fontWeight: 600 }}>Khách Hàng</TableCell>
                      <TableCell sx={{ fontWeight: 600 }}>Gói</TableCell>
                      <TableCell sx={{ fontWeight: 600 }}>Số Tiền</TableCell>
                      <TableCell sx={{ fontWeight: 600 }}>Phương Thức</TableCell>
                      <TableCell sx={{ fontWeight: 600 }}>Ngày Tạo</TableCell>
                      <TableCell sx={{ fontWeight: 600 }}>Trạng Thái</TableCell>
                      <TableCell sx={{ fontWeight: 600 }} align="right">
                        Hành Động
                      </TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {orders.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={8} align="center" sx={{ py: 6 }}>
                          Không có đơn hàng nào.
                        </TableCell>
                      </TableRow>
                    ) : (
                      orders.map((order) => (
                        <TableRow key={order.id}>
                          <TableCell sx={{ fontFamily: "var(--font-mono)", fontWeight: 500 }}>
                            {order.orderCode}
                          </TableCell>
                          <TableCell>
                            <Typography variant="body2" sx={{ fontWeight: 500 }}>
                              {order.user.name || "—"}
                            </Typography>
                            <Typography variant="caption" color="text.secondary">
                              {order.user.email}
                            </Typography>
                          </TableCell>
                          <TableCell sx={{ textTransform: "uppercase", fontWeight: 600 }}>
                            {order.planKey}
                          </TableCell>
                          <TableCell sx={{ fontWeight: 600 }}>
                            {order.amount.toLocaleString("vi-VN")} ₫
                          </TableCell>
                          <TableCell sx={{ fontSize: "0.85rem" }}>
                            {order.provider}
                          </TableCell>
                          <TableCell sx={{ fontSize: "0.85rem", color: "text.secondary" }}>
                            {new Date(order.createdAt).toLocaleString("vi-VN")}
                          </TableCell>
                          <TableCell>
                            <Chip
                              label={order.status}
                              size="small"
                              color={getStatusChipColor(order.status)}
                              sx={{ fontWeight: 600, fontSize: "0.75rem" }}
                            />
                          </TableCell>
                          <TableCell align="right">
                            {order.status === "PENDING" && (
                              <Stack direction="row" spacing={1} sx={{ justifyContent: "flex-end" }}>
                                <Button
                                  variant="contained"
                                  color="success"
                                  size="small"
                                  startIcon={<CheckIcon />}
                                  onClick={() => openConfirmDialog(order, "PAID")}
                                  sx={{ textTransform: "none", fontWeight: 600 }}
                                >
                                  Kích hoạt
                                </Button>
                                <Button
                                  variant="outlined"
                                  color="error"
                                  size="small"
                                  startIcon={<CloseIcon />}
                                  onClick={() => openConfirmDialog(order, "CANCELED")}
                                  sx={{ textTransform: "none", fontWeight: 600 }}
                                >
                                  Hủy
                                </Button>
                              </Stack>
                            )}
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </TableContainer>
            )}
          </Box>

          {/* Confirm Dialog */}
          <Dialog open={dialogOpen} onClose={() => !actionLoading && setDialogOpen(false)}>
            <DialogTitle sx={{ fontWeight: 700 }}>
              {dialogType === "PAID" ? "Xác nhận Kích hoạt" : "Xác nhận Hủy đơn"}
            </DialogTitle>
            <DialogContent>
              <DialogContentText>
                {dialogType === "PAID" ? (
                  `Bạn có chắc chắn muốn KÍCH HOẠT đơn hàng ${selectedOrder?.orderCode} trị giá ${selectedOrder?.amount.toLocaleString(
                    "vi-VN"
                  )} ₫? Hành động này sẽ thay đổi trạng thái đơn hàng thành PAID và nâng cấp gói học cho học viên.`
                ) : (
                  `Bạn có chắc chắn muốn HỦY đơn hàng ${selectedOrder?.orderCode}? Người dùng sẽ nhìn thấy trạng thái đơn hàng bị hủy trên trang cá nhân của họ.`
                )}
              </DialogContentText>
            </DialogContent>
            <DialogActions sx={{ px: 3, pb: 3 }}>
              <Button onClick={() => setDialogOpen(false)} disabled={actionLoading}>
                Quay lại
              </Button>
              <Button
                onClick={handleConfirmAction}
                variant="contained"
                color={dialogType === "PAID" ? "success" : "error"}
                disabled={actionLoading}
                autoFocus
              >
                {actionLoading ? "Đang xử lý..." : dialogType === "PAID" ? "Kích hoạt" : "Hủy đơn hàng"}
              </Button>
            </DialogActions>
          </Dialog>
        </PageContainer>
      );
    }
    ```
- [ ] **Step 4: Verify build**
    Run `npm run build`.
- [ ] **Step 5: Commit changes**
    ```bash
    git add src/i18n/messages/vi.ts src/i18n/messages/en.ts src/app/admin/components/AdminNav.tsx src/app/admin/orders/page.tsx
    git commit -m "feat(admin): implement admin orders dashboard and menu navigation"
    ```

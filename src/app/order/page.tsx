"use client";

import { Suspense, useEffect, useState, useRef } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { Box, Button, CircularProgress, Paper, Stack, Typography, Divider, Alert } from "@mui/material";
import CheckCircleOutlinedIcon from "@mui/icons-material/CheckCircleOutlined";
import ErrorOutlinedIcon from "@mui/icons-material/ErrorOutlined";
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
  const { locale } = useTranslation();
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
    <Suspense
      fallback={
        <PageContainer tier="reading">
          <Box sx={{ display: "flex", justifyContent: "center", py: 8 }}>
            <CircularProgress />
          </Box>
        </PageContainer>
      }
    >
      <OrderDetailInner />
    </Suspense>
  );
}

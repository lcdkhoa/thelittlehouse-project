-- D-117: drop the payment-link TTL for VietQR (manual transfer + admin approval
-- has no meaningful auto-expiry). Make Order.expiresAt nullable; VietQR orders
-- store NULL. Non-destructive.
ALTER TABLE "littlehouse"."orders" ALTER COLUMN "expiresAt" DROP NOT NULL;

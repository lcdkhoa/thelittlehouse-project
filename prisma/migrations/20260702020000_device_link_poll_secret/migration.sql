-- SEC-H3: bind the QR-login token to the creating device via a pollSecret
-- (delivered as an httpOnly cookie). Non-destructive.
ALTER TABLE "littlehouse"."device_login_requests" ADD COLUMN "pollSecret" TEXT;

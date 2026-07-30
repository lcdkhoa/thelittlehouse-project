-- Pha 2 Lớp học (Class lifecycle & seats).
--
-- TOÀN BỘ là thêm mới: một bảng mới, một enum mới, ba cột mới (hai có DEFAULT,
-- một nullable). KHÔNG đổi ràng buộc nào của bảng đang có ⇒ code đang chạy trên
-- production không nhìn thấy gì và không có khoảng 500 nào. Vì vậy migration này
-- áp được TRƯỚC khi merge code, khác pha 1 (SET NOT NULL trên cột đang có dữ liệu
-- nên phải expand → backfill → contract qua ba PR).

CREATE TYPE "littlehouse"."ClassInviteStatus" AS ENUM ('PENDING', 'ACCEPTED', 'DECLINED');

-- Lời mời một email vào một lớp. CÓ FK tới classes (khác class_memberships, cố ý):
-- lời mời vào lớp đã xoá là vô nghĩa, còn lịch sử tham gia thì không được xoá theo
-- lớp — nếu không, "xoá lớp cũ" thành đường lách bộ đếm lượt cộng dồn.
CREATE TABLE "littlehouse"."class_invites" (
    "id" TEXT NOT NULL,
    "classId" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "status" "littlehouse"."ClassInviteStatus" NOT NULL DEFAULT 'PENDING',
    "invitedById" TEXT,
    "respondedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "class_invites_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "class_invites_classId_email_key" ON "littlehouse"."class_invites"("classId", "email");

CREATE INDEX "class_invites_email_status_idx" ON "littlehouse"."class_invites"("email", "status");

ALTER TABLE "littlehouse"."class_invites"
  ADD CONSTRAINT "class_invites_classId_fkey" FOREIGN KEY ("classId")
  REFERENCES "littlehouse"."classes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Ngoại lệ ghế do admin cấp (§3.6). DEFAULT 0 nên hàng cũ không cần backfill.
ALTER TABLE "littlehouse"."users"
  ADD COLUMN "bonusSeats" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "bonusSeatsExpiresAt" TIMESTAMP(3);

-- Lớp nhận thông báo. NULL = dữ liệu cũ (thông báo trước pha 2); thông báo mới bắt
-- buộc có classId, chặn ở zod.
ALTER TABLE "littlehouse"."notifications" ADD COLUMN "classId" TEXT;

CREATE INDEX "notifications_classId_idx" ON "littlehouse"."notifications"("classId");

ALTER TABLE "littlehouse"."notifications"
  ADD CONSTRAINT "notifications_classId_fkey" FOREIGN KEY ("classId")
  REFERENCES "littlehouse"."classes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

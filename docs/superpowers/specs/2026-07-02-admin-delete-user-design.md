# Design Spec: Admin User Deletion

## Overview
This document outlines the design for adding an administrative user deletion feature in the Little House platform. It enables admins to permanently delete a user account and handles database cleanup, auditing, and UI interactions.

## Database Schema & Relationship Analysis
A scan of `prisma/schema.prisma` reveals that the `User` model has relationships to the following models. The database foreign key behaviors are already configured as follows:

| Related Model | Relationship Field | Delete Behavior (`onDelete`) | Explanation |
| :--- | :--- | :--- | :--- |
| `Account` | `userId` | **Cascade** | Authentication credentials will be deleted. |
| `Session` | `userId` | **Cascade** | Active user sessions will be terminated and deleted. |
| `Enrollment` | `userId` | **Cascade** | User enrollment records for courses will be deleted. |
| `LessonProgress` | `userId` | **Cascade** | Recorded progress inside lessons will be deleted. |
| `QuizAttempt` | `userId` | **Cascade** | Historic quiz attempts and scores will be deleted. |
| `ModuleUnlock` | `userId` | **Cascade** | Recorded locks/unlocks of modules will be deleted. |
| `CourseSetting` | `userId` | **Cascade** | User course viewing preferences will be deleted. |
| `Notification` | `userId` | **Cascade** | Personal notifications sent to this user will be deleted. |
| `NotificationReceipt` | `userId` | **Cascade** | Read/dismiss states for notifications will be deleted. |
| `NotificationPreference` | `userId` | **Cascade** | Marketing opt-in preference record will be deleted. |
| `Order` | `userId` | **Cascade** | Purchase orders placed by this user will be deleted. |
| `SubscriptionEvent` | `userId` | **Cascade** | Subscription grant/revoke event audit trail will be deleted. |
| `Course` | `ownerId` | **SetNull** | Courses created by the user will remain, but the `ownerId` will be set to `null`. |
| `DiscussionMessage` | `userId` | **SetNull** | Messages sent by the user in discussion boards will remain, but `userId` will be set to `null` (rendering as an anonymous/deleted user message). |

### Conclusion on DB Cleanup
Since all user relationships in Postgres are configured with `onDelete: Cascade` or `onDelete: SetNull`, a simple database deletion of the `User` record will cleanly propagate across the entire database schema without causing foreign key constraint violations or orphaned records.

## Backend Design
We will implement a `DELETE` endpoint in `src/app/api/admin/users/[id]/route.ts`:
1. Enforce admin privileges using `requireAdmin(req)`.
2. Prevent self-deletion (an admin cannot delete their own account from the admin dashboard).
3. Verify the target user exists.
4. Call `auth.api.removeUser` (Better Auth's admin deletion API) to perform the deletion and clean up any secondary session store (e.g., Redis).
5. Log the action using `logAdminAction` with the action type `user.delete`.
6. Return a JSON success response.

## Frontend Design
We will modify the admin user action panel (`src/app/admin/users/[id]/UserActionsPanel.tsx`):
1. Add a red, outlined button labeled "Xóa tài khoản" / "Delete account" in the actions list.
2. The button will be disabled if the action is loading (`busy`) or if the user is the admin themselves (`isSelf`).
3. Clicking the button will open a confirmation dialog (`ModernDialog`) warning the admin that the action is permanent and lists the data that will be lost.
4. If confirmed:
   - Make a `DELETE` request to `/api/admin/users/[id]`.
   - On success, display a success toast/snackbar, redirect the admin back to the users list page (`/admin/users`), and trigger a router refresh.

## Translations
We will add the following translation keys under the `admin.actions` scope:
- **vi.ts**:
  - `deleteUser`: `"Xóa tài khoản"`
  - `deleteUserConfirmTitle`: `"Xóa tài khoản này?"`
  - `deleteUserConfirmBody`: `"Hành động này là vĩnh viễn và không thể hoàn tác. Toàn bộ các dữ liệu liên quan đến tài khoản này (tiến độ học tập, đăng ký học, đơn hàng...) sẽ bị xóa."`
  - `deleted`: `"Đã xóa người dùng thành công"`
- **en.ts**:
  - `deleteUser`: `"Delete account"`
  - `deleteUserConfirmTitle`: `"Delete this user?"`
  - `deleteUserConfirmBody`: `"This action is permanent and cannot be undone. All data related to this user (lesson progress, enrollments, orders, etc.) will be deleted."`
  - `deleted`: `"User deleted successfully"`

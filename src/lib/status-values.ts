/**
 * Allowed values of six text columns, enforced in the DB by the CHECK constraints of migration
 * `20261118120000_status_check_constraints` (D-460 H6). Adding a value means a new migration that
 * drops and re-adds that constraint.
 */

export const ORDER_STATUSES = ["PENDING", "PAID", "FAILED", "CANCELED"] as const;
export const DISCOUNT_KINDS = ["CODE", "AUTO"] as const;
export const DISCOUNT_TYPES = ["PERCENT", "FIXED"] as const;
export const SUBSCRIPTION_EVENT_TYPES = [
  "GRANT",
  "RENEW",
  "UPGRADE",
  "DOWNGRADE",
  "EXPIRE",
  "ADMIN",
] as const;
export const CERT_REVOCATION_STATUSES = ["pending", "approved", "rejected"] as const;
export const DEVICE_LOGIN_STATUSES = ["PENDING", "APPROVED", "CONSUMED", "EXPIRED"] as const;

export type OrderStatus = (typeof ORDER_STATUSES)[number];
export type DiscountKind = (typeof DISCOUNT_KINDS)[number];
export type DiscountType = (typeof DISCOUNT_TYPES)[number];
export type SubscriptionEventType = (typeof SUBSCRIPTION_EVENT_TYPES)[number];
export type CertRevocationStatus = (typeof CERT_REVOCATION_STATUSES)[number];
export type DeviceLoginStatus = (typeof DEVICE_LOGIN_STATUSES)[number];

import type { AccountTicketData } from "@/lib/account-ticket";

export type TicketVariant = "paid" | "free" | "student" | "admin" | "role-only";

/**
 * Picks the visual variant of the account ticket. Billing being disabled wins
 * over everything, then the admin/student roles, then paid vs. free plan.
 */
export function ticketVariant(
  d: Pick<AccountTicketData, "role" | "billing" | "planKey">,
): TicketVariant {
  if (!d.billing) return "role-only";
  if (d.role === "admin") return "admin";
  if (d.role === "student") return "student";
  if (d.planKey !== "free") return "paid";
  return "free";
}

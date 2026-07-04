import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { DEFAULT_ROUTE } from "@/configs/constants";
import BankManager from "../components/BankManager";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Teacher/admin only — the question bank is an authoring surface.
export default async function QuestionBankPage() {
  const user = await getCurrentUser();
  if (!user || (user.role !== "teacher" && user.role !== "admin")) redirect(DEFAULT_ROUTE);
  return <BankManager />;
}

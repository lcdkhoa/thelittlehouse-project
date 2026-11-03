import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { HOME } from "@/configs/constants";
import { homeFor } from "@/lib/home-for";
import BankManager from "../components/BankManager";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Teacher/admin only — the question bank is an authoring surface.
export default async function QuestionBankPage() {
  const user = await getCurrentUser();
  if (!user || (user.role !== "teacher" && user.role !== "admin"))
    redirect(user ? homeFor(user.role) : HOME);
  return <BankManager />;
}

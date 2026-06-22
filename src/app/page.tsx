import { redirect } from "next/navigation";
import { DEFAULT_ROUTE } from "@/configs/constants";

// The root route forwards to the courses index (the platform's home).
export default function Home() {
  redirect(DEFAULT_ROUTE);
}

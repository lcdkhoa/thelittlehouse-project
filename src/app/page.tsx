import { redirect } from "next/navigation";

// The site is now a single module. The root route forwards to /learning.
export default function Home() {
  redirect("/learning");
}

import type { Metadata } from "next";
import { requireRolePage } from "@/lib/auth/require-role-page";
import ResidentAppClient from "./resident-app-client";

export const metadata: Metadata = { title: "Resident dashboard" };
export const dynamic = "force-dynamic";

export default async function ResidentAppPage() {
  await requireRolePage("resident");
  return <ResidentAppClient />;
}

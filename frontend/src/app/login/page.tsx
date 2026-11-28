import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { backendFetch, getSession } from "@/lib/server";
import { LoginScreen } from "./LoginScreen";

export const metadata: Metadata = { title: "Accesso" };

export default async function LoginPage() {
  const session = await getSession();
  if (session) redirect(session.user.mustChangePassword ? "/password" : "/dashboard");
  const pub = await backendFetch<{ motto: string }>("/settings/public").catch(() => null);
  return <LoginScreen motto={pub?.data?.motto ?? ""} />;
}

import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/server";
import { ForcedPasswordChange } from "./ForcedPasswordChange";

export const metadata: Metadata = { title: "Nuova password" };

export default async function PasswordPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!session.user.mustChangePassword) redirect("/profilo");
  return <ForcedPasswordChange csrf={session.csrfToken} displayName={session.user.displayName} username={session.user.username} />;
}

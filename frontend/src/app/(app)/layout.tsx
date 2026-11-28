import type { ServerStatusInfo } from "@hybris/shared";
import { SessionProvider } from "@/components/providers/SessionProvider";
import { Shell } from "@/components/shell/Shell";
import { backendFetch, requireSession } from "@/lib/server";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await requireSession();
  const server = session.permissions.includes("dashboard.view")
    ? ((await backendFetch<ServerStatusInfo>("/dashboard/server")).data ?? null)
    : null;
  return (
    <SessionProvider value={session}>
      <Shell server={server}>{children}</Shell>
    </SessionProvider>
  );
}

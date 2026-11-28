"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ChevronDown, LogOut, Menu, X } from "lucide-react";
import type { ServerStatusInfo } from "@hybris/shared";
import { Lockup } from "@/components/brand/Logo";
import { SkinHead } from "@/components/minecraft/SkinHead";
import { useSession } from "@/components/providers/SessionProvider";
import { GradeBadge } from "@/components/ui/Badge";
import { MenuItem, Popover } from "@/components/ui/Popover";
import { api } from "@/lib/api";
import { NAV, USER_NAV, allowed, isActive } from "./nav";
import { NotificationsMenu } from "./NotificationsMenu";
import { ServerIndicator } from "./ServerIndicator";

function useLogout() {
  const router = useRouter();
  const [leaving, setLeaving] = useState(false);
  const logout = async () => {
    setLeaving(true);
    await api("/auth/logout", { method: "POST" }).catch(() => undefined);
    router.replace("/login");
    router.refresh();
  };
  return { logout, leaving };
}

function UserMenu() {
  const session = useSession();
  const router = useRouter();
  const { logout } = useLogout();
  const items = allowed(USER_NAV, session.permissions);
  return (
    <Popover
      className="w-64"
      trigger={({ open, toggle }) => (
        <button
          type="button"
          onClick={toggle}
          aria-expanded={open}
          className={`flex h-10 items-center gap-2 rounded-full border py-1 pl-1 pr-2.5 transition-colors ${open ? "border-line-strong bg-white/[0.06]" : "border-line bg-white/[0.03] hover:border-line-strong"}`}
        >
          <SkinHead uuid={session.user.minecraft?.uuid} name={session.user.displayName} size={30} round />
          <span className="hidden max-w-28 truncate text-[13px] font-semibold sm:block">{session.user.displayName}</span>
          <ChevronDown className={`h-3.5 w-3.5 text-bone/50 transition-transform ${open ? "rotate-180" : ""}`} />
        </button>
      )}
    >
      {(close) => (
        <div>
          <div className="border-b border-line px-4 py-3.5">
            <p className="truncate text-[14px] font-bold">{session.user.displayName}</p>
            <p className="mt-0.5 truncate text-[12px] text-bone/45">@{session.user.username}</p>
            <div className="mt-2.5">
              <GradeBadge grade={session.user.grade} size="sm" />
            </div>
          </div>
          <div className="py-1.5">
            {items.map((i) => {
              const Icon = i.icon;
              return (
                <MenuItem
                  key={i.href}
                  icon={<Icon className="h-4 w-4 text-bone/50" />}
                  onSelect={() => {
                    close();
                    router.push(i.href);
                  }}
                >
                  {i.label}
                </MenuItem>
              );
            })}
          </div>
          <div className="border-t border-line py-1.5">
            <MenuItem danger icon={<LogOut className="h-4 w-4" />} onSelect={logout}>
              Esci
            </MenuItem>
          </div>
        </div>
      )}
    </Popover>
  );
}

export function Shell({ server, children }: { server: ServerStatusInfo | null; children: ReactNode }) {
  const session = useSession();
  const pathname = usePathname();
  const [drawer, setDrawer] = useState(false);
  const { logout, leaving } = useLogout();
  const nav = allowed(NAV, session.permissions);
  const userNav = allowed(USER_NAV, session.permissions);

  useEffect(() => setDrawer(false), [pathname]);
  useEffect(() => {
    document.body.style.overflow = drawer ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [drawer]);

  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-30 border-b border-line bg-[#0b0b0b]/80 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-[1320px] items-center gap-4 px-4 sm:px-6 lg:px-8">
          <button type="button" onClick={() => setDrawer(true)} className="-ml-1 grid h-10 w-10 place-items-center rounded-[9px] text-bone/70 hover:bg-white/[0.05] hover:text-bone lg:hidden" aria-label="Apri menu">
            <Menu className="h-5 w-5" />
          </button>
          <Link href="/dashboard" aria-label="HYBRIS, dashboard" className="shrink-0">
            <Lockup />
          </Link>
          <nav className="ml-6 hidden items-center gap-1 lg:flex" aria-label="Navigazione principale">
            {nav.map((item) => {
              const active = isActive(pathname, item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={`relative rounded-[9px] px-3.5 py-2 text-[13.5px] font-semibold transition-colors ${active ? "bg-white/[0.07] text-white" : "text-bone/60 hover:bg-white/[0.04] hover:text-bone"}`}
                >
                  {item.label}
                  {active && <span className="absolute inset-x-3.5 -bottom-[13px] h-[2px] rounded-full bg-blood-bright" aria-hidden="true" />}
                </Link>
              );
            })}
          </nav>
          <div className="ml-auto flex items-center gap-1.5 sm:gap-2.5">
            {server && <ServerIndicator initial={server} />}
            <NotificationsMenu />
            <UserMenu />
          </div>
        </div>
      </header>

      {drawer && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <button type="button" className="absolute inset-0 animate-fade bg-black/70 backdrop-blur-sm" onClick={() => setDrawer(false)} aria-label="Chiudi menu" />
          <aside className="absolute inset-y-0 left-0 flex w-[290px] max-w-[85vw] animate-slide-in flex-col border-r border-line bg-[#0d0d0d]">
            <div className="flex h-16 items-center justify-between border-b border-line px-4">
              <Lockup />
              <button type="button" onClick={() => setDrawer(false)} className="grid h-9 w-9 place-items-center rounded-[9px] text-bone/50 hover:text-bone" aria-label="Chiudi menu">
                <X className="h-4 w-4" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto p-3">
              {[...nav, ...userNav].map((item) => {
                const active = isActive(pathname, item.href);
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={`mb-1 flex h-11 items-center gap-3 rounded-[10px] px-3 text-[14px] font-semibold transition-colors ${active ? "bg-blood-bright/15 text-white" : "text-bone/65 hover:bg-white/[0.04] hover:text-bone"}`}
                  >
                    <Icon className={`h-[18px] w-[18px] ${active ? "text-blood-bright" : "text-bone/40"}`} />
                    {item.label}
                  </Link>
                );
              })}
            </nav>
            <div className="border-t border-line p-3">
              <button type="button" onClick={logout} disabled={leaving} className="flex h-11 w-full items-center gap-3 rounded-[10px] px-3 text-[14px] font-semibold text-[#ff6b74] hover:bg-blood-bright/10">
                <LogOut className="h-[18px] w-[18px]" /> Esci
              </button>
            </div>
          </aside>
        </div>
      )}

      <main className="mx-auto w-full max-w-[1320px] px-4 py-8 sm:px-6 lg:px-8 lg:py-10">{children}</main>
    </div>
  );
}

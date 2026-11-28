import type { LucideIcon } from "lucide-react";
import { Database, LayoutDashboard, Megaphone, Network, ScrollText, Settings2, UserRound, Users } from "lucide-react";
import type { PermissionKey } from "@hybris/shared";

export type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  /** All of these are required. */
  all?: PermissionKey[];
  /** At least one of these is required. */
  any?: PermissionKey[];
};

export const NAV: NavItem[] = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard, all: ["dashboard.view"] },
  { href: "/database", label: "Database", icon: Database, all: ["database.read"] },
  { href: "/membri", label: "Membri", icon: Users, all: ["members.read"] },
  { href: "/gerarchia", label: "Gerarchia", icon: Network, all: ["members.read"] },
  { href: "/comunicazioni", label: "Comunicazioni", icon: Megaphone, all: ["announcements.read"] },
  { href: "/attivita", label: "Attività", icon: ScrollText, all: ["audit.read"] },
];

export const USER_NAV: NavItem[] = [
  { href: "/profilo", label: "Profilo", icon: UserRound },
  { href: "/impostazioni", label: "Impostazioni", icon: Settings2, any: ["permission.manage", "admin.config"] },
];

export function allowed(items: NavItem[], permissions: readonly string[]): NavItem[] {
  const has = (k: PermissionKey) => permissions.includes(k);
  return items.filter((n) => (n.all ?? []).every(has) && (!n.any || n.any.some(has)));
}

export function isActive(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

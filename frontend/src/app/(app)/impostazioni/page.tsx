import type { Metadata } from "next";
import type { RoleDetail, SettingEntry } from "@hybris/shared";
import { AccessDenied, PageHeader, Section } from "@/components/ui/Layout";
import { loadOrNull, requireSession } from "@/lib/server";
import { RolesManager } from "./RolesManager";
import { SettingsForm } from "./SettingsForm";

export const metadata: Metadata = { title: "Impostazioni" };

export default async function SettingsPage() {
  const session = await requireSession();
  const canRoles = session.permissions.includes("permission.manage");
  const canConfig = session.permissions.includes("admin.config");
  if (!canRoles && !canConfig) return <AccessDenied what="le impostazioni" />;
  const [roles, settings] = await Promise.all([
    canRoles ? loadOrNull<RoleDetail[]>("/roles") : Promise.resolve(null),
    canConfig ? loadOrNull<SettingEntry[]>("/settings") : Promise.resolve(null),
  ]);

  return (
    <div>
      <PageHeader eyebrow="Amministrazione" title="Impostazioni" description="Gradi, incarichi, permessi e configurazione del portale." />
      <div className="space-y-6">
        {roles && <RolesManager roles={roles} myRank={session.user.rank ?? Number.MAX_SAFE_INTEGER} myPermissions={session.permissions} />}
        {settings && (
          <Section title="Configurazione" bodyClassName="px-5 pb-5">
            <SettingsForm settings={settings} />
          </Section>
        )}
      </div>
    </div>
  );
}

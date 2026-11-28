import type { Metadata } from "next";
import Link from "next/link";
import { XCircle } from "lucide-react";
import type { AuditEntry, LoginRecord, Paginated } from "@hybris/shared";
import { Chip } from "@/components/ui/Chip";
import { AccessDenied, EmptyState, PageHeader } from "@/components/ui/Layout";
import { Pagination } from "@/components/ui/Pagination";
import { Table, THead, Td, Th, Tr } from "@/components/ui/Table";
import { describeUserAgent, formatDateTime } from "@/lib/format";
import { actionLabel, describeEvent } from "@/lib/labels";
import { firstParam, loadOrNull, query, requireSession } from "@/lib/server";
import { withParams } from "@/lib/url";

export const metadata: Metadata = { title: "Attività" };

type SP = Promise<Record<string, string | string[] | undefined>>;

const AREAS: Array<{ prefix: string; label: string }> = [
  { prefix: "auth.", label: "Accessi" },
  { prefix: "account.", label: "Account" },
  { prefix: "member.", label: "Membri" },
  { prefix: "kill.", label: "Abbattimenti" },
  { prefix: "motive.", label: "Motivi" },
  { prefix: "document.", label: "Documenti" },
  { prefix: "minecraft.", label: "Minecraft" },
  { prefix: "role.", label: "Ruoli" },
  { prefix: "announcement.", label: "Comunicazioni" },
  { prefix: "settings.", label: "Configurazione" },
];

const REASON: Record<string, string> = {
  bad_password: "password errata",
  unknown_user: "utente inesistente",
  bad_totp: "codice 2FA errato",
  locked: "bloccato",
  status_suspended: "account sospeso",
  status_removed: "account rimosso",
};

export default async function ActivityPage({ searchParams }: { searchParams: SP }) {
  const session = await requireSession();
  const sp = await searchParams;
  const tab = firstParam(sp.tab) === "accessi" ? "accessi" : "eventi";
  const action = firstParam(sp.action);
  const success = firstParam(sp.success);
  const page = Math.max(1, Number(firstParam(sp.page) ?? "1") || 1);
  const showIp = session.permissions.includes("audit.ip");
  const base = "/attivita";

  const events = tab === "eventi" ? await loadOrNull<Paginated<AuditEntry>>(`/audit${query({ action, success, page, pageSize: 30 })}`) : null;
  const logins = tab === "accessi" ? await loadOrNull<Paginated<LoginRecord & { username: string }>>(`/audit/logins${query({ success, page, pageSize: 30 })}`) : null;
  if (!events && !logins) return <AccessDenied what="il registro attività" />;

  return (
    <div>
      <PageHeader eyebrow="Registro protetto" title="Attività" description="Ogni operazione è registrata e non può essere modificata né cancellata. Nessuna password o token viene salvato." />

      <div className="mb-4 inline-flex rounded-full border border-line bg-white/[0.03] p-1">
        {(["eventi", "accessi"] as const).map((t) => (
          <Link
            key={t}
            href={withParams(base, { tab: t === "eventi" ? undefined : t })}
            aria-current={tab === t ? "page" : undefined}
            className={`rounded-full px-4 py-1.5 text-[13px] font-semibold transition-colors ${tab === t ? "bg-blood-bright text-white" : "text-bone/60 hover:text-bone"}`}
          >
            {t === "eventi" ? "Eventi" : "Accessi"}
          </Link>
        ))}
      </div>

      <div className="glass mb-5 flex flex-wrap gap-2 p-3">
        {tab === "eventi" && (
          <>
            <Chip href={withParams(base, { success })} active={!action}>
              Tutte le aree
            </Chip>
            {AREAS.map((a) => (
              <Chip key={a.prefix} href={withParams(base, { action: a.prefix, success })} active={action === a.prefix}>
                {a.label}
              </Chip>
            ))}
            <span className="mx-1 hidden h-6 w-px self-center bg-line sm:block" aria-hidden="true" />
          </>
        )}
        <Chip href={withParams(base, { tab: tab === "accessi" ? "accessi" : undefined, action, success: success === "0" ? undefined : "0" })} active={success === "0"} color="#E5383B">
          Solo falliti
        </Chip>
      </div>

      {events &&
        (events.items.length === 0 ? (
          <EmptyState title="Nessun evento corrisponde ai filtri." />
        ) : (
          <>
            <Table minWidth={860}>
              <THead>
                <Th>Data</Th>
                <Th>Evento</Th>
                <Th>Autore</Th>
                <Th>Dettagli</Th>
                {showIp && <Th>IP</Th>}
              </THead>
              <tbody>
                {events.items.map((e) => (
                  <Tr key={e.id}>
                    <Td className="whitespace-nowrap text-[12.5px] text-bone/55">{formatDateTime(e.createdAt)}</Td>
                    <Td>
                      <span className={`inline-flex items-center gap-1.5 font-semibold ${e.success ? "" : "text-[#ff6b74]"}`}>
                        {!e.success && <XCircle className="h-3.5 w-3.5" />}
                        {actionLabel(e.action)}
                      </span>
                    </Td>
                    <Td>
                      {e.actor ? (
                        <Link href={`/membri/${e.actor.id}`} className="hover:underline">
                          {e.actor.displayName}
                        </Link>
                      ) : (
                        <span className="text-bone/35">Sistema</span>
                      )}
                    </Td>
                    <Td className="max-w-[380px] truncate text-[12.5px] text-bone/55">{describeEvent(e) || "—"}</Td>
                    {showIp && <Td className="font-mono text-[11.5px] text-bone/40">{e.ip ?? "—"}</Td>}
                  </Tr>
                ))}
              </tbody>
            </Table>
            <Pagination page={events.page} pageSize={events.pageSize} total={events.total} basePath={base} params={{ action, success }} />
          </>
        ))}

      {logins &&
        (logins.items.length === 0 ? (
          <EmptyState title="Nessun accesso registrato." />
        ) : (
          <>
            <Table minWidth={760}>
              <THead>
                <Th>Data</Th>
                <Th>Username</Th>
                <Th>Esito</Th>
                <Th>Dispositivo</Th>
                {showIp && <Th>IP</Th>}
              </THead>
              <tbody>
                {logins.items.map((l) => (
                  <Tr key={l.id}>
                    <Td className="whitespace-nowrap text-[12.5px] text-bone/55">{formatDateTime(l.createdAt)}</Td>
                    <Td>
                      {l.user ? (
                        <Link href={`/membri/${l.user.id}`} className="hover:underline">
                          {l.user.displayName}
                        </Link>
                      ) : (
                        <span className="font-mono text-[12.5px] text-bone/55">{l.username}</span>
                      )}
                    </Td>
                    <Td>{l.success ? <span className="font-semibold">Riuscito</span> : <span className="font-semibold text-[#ff6b74]">Fallito · {REASON[l.reason ?? ""] ?? l.reason}</span>}</Td>
                    <Td className="text-[12.5px] text-bone/55">{describeUserAgent(l.userAgent)}</Td>
                    {showIp && <Td className="font-mono text-[11.5px] text-bone/40">{l.ip ?? "—"}</Td>}
                  </Tr>
                ))}
              </tbody>
            </Table>
            <Pagination page={logins.page} pageSize={logins.pageSize} total={logins.total} basePath={base} params={{ tab: "accessi", success }} />
          </>
        ))}
    </div>
  );
}

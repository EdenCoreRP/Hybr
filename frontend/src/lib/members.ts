import type { MemberRow, Paginated } from "@hybris/shared";
import { loadOrNull } from "./server";

export type MemberOption = { id: string; displayName: string; minecraftUuid: string | null; nickname: string | null };

/** Active members for pickers (participants, "preso da"). Empty when the viewer cannot list members. */
export async function loadMemberOptions(): Promise<MemberOption[]> {
  const r = await loadOrNull<Paginated<MemberRow>>("/members?status=ACTIVE&pageSize=100&sort=name");
  return (r?.items ?? []).map((m) => ({
    id: m.id,
    displayName: m.displayName,
    minecraftUuid: m.minecraft?.uuid ?? null,
    nickname: m.minecraft?.nickname ?? null,
  }));
}

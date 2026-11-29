import type { ActionKind, MotiveSeverity } from "./types.js";

/**
 * The text of a "Richiedi approvazione azione" topic, in the same layout ZeroRoleplay's form uses:
 * "Label:" with the value on the next line. Built from a request prepared on HYBRIS; the forum
 * extension reads this same layout back, so a published topic links to the request it came from.
 */
export type ForumPostInput = {
  kind: ActionKind;
  target: string;
  /** Nicknames of the other participants; "Io" (the member posting) is added first. */
  participants: string[];
  motives: Array<{ title: string; severity: MotiveSeverity; videoUrl: string }>;
};

const KIND_TEXT: Record<ActionKind, string> = { ABBATTIMENTO: "Abbattimento", RAPIMENTO: "Rapimento", ALTRO: "Altro" };
const SEVERITY_TEXT: Record<MotiveSeverity, string> = { GRAVE: "grave", AGGRAVANTE: "aggravante", LIEVE: "lieve" };

export function forumPost(input: ForumPostInput): { title: string; text: string } {
  const many = input.motives.length > 1;
  const motives = input.motives.map((m, i) => `${many ? `${i + 1}. ` : ""}${m.title} (${SEVERITY_TEXT[m.severity]})`);
  const proofs = [...new Set(input.motives.map((m) => m.videoUrl))];
  const people = ["Io", ...input.participants.filter((p) => p.toLowerCase() !== "io")];
  const text = [
    "Utente colpito:",
    input.target,
    "",
    "Tipo di azione:",
    KIND_TEXT[input.kind],
    "",
    "Partecipanti all'azione:",
    people.join(", "),
    "",
    "Elenco dei motivi:",
    ...motives,
    "",
    "Prove:",
    ...proofs,
  ].join("\n");
  return { title: `${KIND_TEXT[input.kind]} contro ${input.target}`, text };
}

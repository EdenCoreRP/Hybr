const ROME = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Rome", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/**
 * 23:59 of a calendar day in Italy, as an instant: "fino al 04/12/2026" on the forum means until the
 * end of that day there. Italy is UTC+1 in winter and UTC+2 in summer; the right offset is the one
 * that reads 23:59 on that day in Rome.
 */
export function romeEndOfDay(ymd: string): Date {
  const [y, m, d] = ymd.split("-").map(Number) as [number, number, number];
  for (const offset of [1, 2]) {
    const at = new Date(Date.UTC(y, m - 1, d, 23 - offset, 59));
    const parts = Object.fromEntries(ROME.formatToParts(at).map((p) => [p.type, p.value]));
    if (Number(parts.day) === d && parts.hour === "23" && parts.minute === "59") return at;
  }
  return new Date(Date.UTC(y, m - 1, d, 22, 59));
}

export type Params = Record<string, string | undefined>;

export function withParams(base: string, params: Params, overrides: Params = {}): string {
  const merged = { ...params, ...overrides };
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(merged)) if (v) q.set(k, v);
  const s = q.toString();
  return s ? `${base}?${s}` : base;
}

/** Link target for a sortable column: first click ascending, second descending. */
export function sortHref(base: string, params: Params, column: string, defaultSort: string): { href: string; state: "asc" | "desc" | null } {
  const current = params.sort ?? defaultSort;
  const order = params.order ?? "asc";
  const active = current === column;
  const nextOrder = active && order === "asc" ? "desc" : "asc";
  return {
    href: withParams(base, params, { sort: column, order: nextOrder, page: undefined }),
    state: active ? (order === "desc" ? "desc" : "asc") : null,
  };
}

export const ADMIN_PAGE_SIZES = [25, 50, 100] as const;

type AdminRow = { id: string; created_at?: string | null };

export async function loadAllAdminRows<T extends AdminRow>(
  fetchBatch: (cursor: string | null, size: number, signal: AbortSignal) => Promise<T[]>,
  signal: AbortSignal,
  size = 250,
): Promise<T[]> {
  if (!Number.isInteger(size) || size < 1 || size > 500) throw new Error("Invalid batch size");
  const rows: T[] = [];
  let cursor: string | null = null;
  // UUID order uses the existing primary key; no expensive growing OFFSET.
  while (true) {
    signal.throwIfAborted();
    const batch = await fetchBatch(cursor, size, signal);
    signal.throwIfAborted();
    if (batch.length > size) throw new Error("Invalid batch");
    for (const row of batch) {
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(row.id) || (cursor !== null && row.id <= cursor)) {
        throw new Error("Invalid or repeated cursor");
      }
      rows.push(row);
      cursor = row.id;
    }
    if (batch.length < size) break;
  }
  return rows.sort((a, b) => {
    const at = Date.parse(a.created_at || "");
    const bt = Date.parse(b.created_at || "");
    return ((Number.isFinite(bt) ? bt : -Infinity) - (Number.isFinite(at) ? at : -Infinity)) || (a.id < b.id ? 1 : -1);
  });
}

export function paginateAdminRows<T>(rows: readonly T[], page: number, size: number) {
  const perPage = ADMIN_PAGE_SIZES.some(n => n === size) ? size : 25;
  const totalPages = Math.max(1, Math.ceil(rows.length / perPage));
  const current = Math.min(totalPages, Math.max(1, Number.isFinite(page) ? Math.trunc(page) : 1));
  const offset = (current - 1) * perPage;
  const items = rows.slice(offset, offset + perPage);
  return { page: current, totalPages, items, start: items.length ? offset + 1 : 0, end: offset + items.length };
}

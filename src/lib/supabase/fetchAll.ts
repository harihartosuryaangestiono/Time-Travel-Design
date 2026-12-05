export const SUPABASE_PAGE_SIZE = 1000;

export interface SupabasePageResult<T> {
  data: T[] | null;
  error: { message: string } | null;
}

/**
 * Fetches every row from a Supabase/PostgREST query in deterministic pages.
 * Callers must include a stable `.order(...)` (e.g. `.order("id", { ascending: true })`)
 * before `.range(from, to)` so pages never overlap or skip rows.
 */
export async function fetchAllRows<T>(
  fetchPage: (from: number, to: number) => PromiseLike<SupabasePageResult<T>>,
  context: string,
  pageSize: number = SUPABASE_PAGE_SIZE,
): Promise<T[]> {
  if (!Number.isInteger(pageSize) || pageSize <= 0) {
    throw new Error(`Invalid pageSize (${pageSize}) for ${context}`);
  }

  const allRows: T[] = [];
  let from = 0;

  while (true) {
    const to = from + pageSize - 1;
    const { data, error } = await fetchPage(from, to);
    if (error) {
      throw new Error(`Gagal memuat ${context}: ${error.message}`);
    }

    const rows = data || [];
    allRows.push(...rows);

    if (rows.length < pageSize) {
      break;
    }

    from += pageSize;
  }

  return allRows;
}

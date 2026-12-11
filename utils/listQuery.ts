// The parts of a list request a Batch watches (spec §5, §12): filter, sort,
// page size and first row. Runs in the catcher (main world), so it stays free
// of extension APIs and keeps nothing else of the body.

const QUERY_FIELDS = ['Filters', 'SortField', 'SortOrder', 'Rows'] as const;

export interface ListQuery {
  /** Filter, sort and page size as one comparable string; null when unreadable. */
  query: string | null;
  /** Index of the first row requested; null when unreadable. */
  first: number | null;
}

export function listQuery(body: unknown): ListQuery {
  let parsed: unknown;
  try {
    parsed = typeof body === 'string' ? JSON.parse(body) : null;
  } catch {
    parsed = null;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return { query: null, first: null };
  const record = parsed as Record<string, unknown>;
  const present = QUERY_FIELDS.filter((field) => field in record);
  return {
    query: present.length ? JSON.stringify(present.map((field) => [field, record[field]])) : null,
    first: typeof record.First === 'number' ? record.First : null,
  };
}

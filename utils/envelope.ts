// The shared Coretax response envelope (spec §4). Used by the catcher in the
// page's main world, so it must stay free of extension APIs.

/** Every field of the shared envelope, as seen on eBupot and e-Faktur. */
export const ENVELOPE_FIELDS = [
  'IsSuccessful',
  'Message',
  'ErrorType',
  'Payload',
  'Errors',
  'IsDownloadFile',
  'Content',
  'FileName',
  'ContentType',
  'Type',
  'ErrorCode',
  'DocumentId',
  'SystemException',
] as const;

/** A Document response: `IsDownloadFile: true`. Success = `IsSuccessful` and non-empty `Content`. */
export interface DocumentResponse {
  kind: 'document';
  ok: boolean;
  fileName: string | null;
  /** Base64 PDF; null when the response failed. */
  content: string | null;
  message: string | null;
}

/** A list response: `Payload.TotalRecords` is a number. */
export interface ListResponse {
  kind: 'list';
  totalRecords: number;
}

export type EnvelopeResponse = DocumentResponse | ListResponse | { kind: 'other' };

/**
 * Classifies a parsed response body. Returns null when the body is not the
 * shared envelope at all (spec §4 point 4: Coretax changed).
 */
export function classifyResponse(body: unknown): EnvelopeResponse | null {
  if (!isEnvelope(body)) return null;
  if (body.IsDownloadFile === true) {
    const content = typeof body.Content === 'string' && body.Content.length > 0 ? body.Content : null;
    const ok = body.IsSuccessful === true && content !== null;
    return {
      kind: 'document',
      ok,
      fileName: typeof body.FileName === 'string' ? body.FileName : null,
      content: ok ? content : null,
      message: typeof body.Message === 'string' ? body.Message : null,
    };
  }
  const payload = body.Payload as { TotalRecords?: unknown } | null;
  if (payload && typeof payload === 'object' && typeof payload.TotalRecords === 'number') {
    return { kind: 'list', totalRecords: payload.TotalRecords };
  }
  return { kind: 'other' };
}

/** Field names of a body, sorted, never values (for "Salin info untuk laporan", spec §11). */
export function envelopeFieldNames(body: unknown): string[] {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return [];
  return Object.keys(body).sort();
}

function isEnvelope(body: unknown): body is Record<(typeof ENVELOPE_FIELDS)[number], unknown> {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return false;
  const record = body as Record<string, unknown>;
  if (!ENVELOPE_FIELDS.every((field) => field in record)) return false;
  return typeof record.IsSuccessful === 'boolean' && typeof record.IsDownloadFile === 'boolean';
}

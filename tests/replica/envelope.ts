// The shared Coretax response envelope (spec §4), used by list and Document responses.

export interface Envelope {
  IsSuccessful: boolean;
  Message: string | null;
  ErrorType: string | null;
  Payload: unknown;
  Errors: unknown[] | null;
  IsDownloadFile: boolean;
  Content: string | null;
  FileName: string | null;
  ContentType: string | null;
  Type: string | null;
  ErrorCode: string | null;
  DocumentId: string | null;
  SystemException: string | null;
}

export function envelope(fields: Partial<Envelope>): Envelope {
  return {
    IsSuccessful: true,
    Message: null,
    ErrorType: null,
    Payload: null,
    Errors: null,
    IsDownloadFile: false,
    Content: null,
    FileName: null,
    ContentType: null,
    Type: null,
    ErrorCode: null,
    DocumentId: null,
    SystemException: null,
    ...fields,
  };
}

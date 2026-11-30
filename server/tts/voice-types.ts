export interface Voice {
  id: string;
  label: string;
  description?: string;
  publicOwnerId?: string;
}

export interface Audio {
  bytes: Uint8Array;
  mime: string;
}

export type VerifyResult = { ok: true } | { ok: false; message: string };

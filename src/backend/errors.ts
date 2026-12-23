export type Params = Record<string, unknown>;

export class Failure extends Error {
  readonly code: string;
  readonly params: Params;

  constructor(code: string, params: Params = {}) {
    super(code);
    this.code = code;
    this.params = params;
  }
}

export function failure(code: string, params?: Params): Failure {
  return new Failure(code, params ?? {});
}

export function describe(error: unknown): string {
  const known = error as {message?: unknown; stack?: unknown} | null | undefined;
  const message = String(known && known.message ? known.message : error);
  return known && known.stack ? message + '\n' + String(known.stack) : message;
}

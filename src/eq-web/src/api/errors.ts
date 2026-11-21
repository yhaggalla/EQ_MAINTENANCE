/** RFC 7807 problem as returned by the host (API_CONTRACT s1.6). */
export interface Problem {
  type?: string;
  title?: string;
  status: number;
  code?: string;
  correlationId?: string;
  errors?: Record<string, string[]>;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly correlationId: string | null;
  readonly fieldErrors: Record<string, string[]>;

  constructor(status: number, code: string, title: string, correlationId: string | null = null, fieldErrors: Record<string, string[]> = {}) {
    super(title);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.correlationId = correlationId;
    this.fieldErrors = fieldErrors;
  }

  get isUnauthenticated(): boolean {
    return this.status === 401;
  }
  get isForbidden(): boolean {
    return this.status === 403;
  }
}

function defaultCode(status: number): string {
  if (status === 401) return 'unauthenticated';
  if (status === 403) return 'forbidden_role';
  if (status === 404) return 'not_found';
  if (status >= 500) return 'server_error';
  return 'malformed_request';
}

/** Builds an ApiError from any response without ever surfacing server internals (only code, title, correlation ID). */
export async function readProblem(response: Response): Promise<ApiError> {
  let problem: Partial<Problem> = {};
  try {
    if ((response.headers.get('content-type') ?? '').includes('json')) problem = (await response.json()) as Partial<Problem>;
  } catch {
    problem = {};
  }
  const code = typeof problem.code === 'string' ? problem.code : defaultCode(response.status);
  const title = typeof problem.title === 'string' ? problem.title : `The server answered ${response.status}.`;
  return new ApiError(response.status, code, title, typeof problem.correlationId === 'string' ? problem.correlationId : null, problem.errors ?? {});
}

/** Network failure (server not reachable). */
export function networkError(): ApiError {
  return new ApiError(0, 'network_error', 'The server could not be reached. Check your connection and try again.');
}

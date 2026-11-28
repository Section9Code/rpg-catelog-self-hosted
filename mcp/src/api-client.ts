/** A fetch function, so tests can pass a fake. */
export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

/** Thrown when the catalog API answers with an error. */
export class ApiError extends Error {
  /**
   * Creates the error with the API's status and message.
   */
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** Query values sent to a search route. Empty values are left out. */
export type Query = Record<string, string | number | boolean | string[] | undefined>;

/**
 * Calls the catalog API's read routes with the MCP reader token. It only ever sends GET requests,
 * and the API refuses the reader token on every write route as well.
 */
export class CatalogApi {
  private readonly fetchFn: FetchLike;

  /**
   * Creates a client for the API at baseUrl, for example http://api:3000.
   */
  constructor(
    private readonly baseUrl: string,
    private readonly token: string,
    fetchFn?: FetchLike,
  ) {
    this.fetchFn = fetchFn ?? ((url, init) => fetch(url, init));
  }

  /**
   * Sends a GET request and returns the JSON answer.
   */
  async get<T>(path: string, query: Query = {}): Promise<T> {
    const url = new URL(path, this.baseUrl);
    for (const [key, value] of Object.entries(query)) {
      if (value === undefined || value === '' || value === false) continue;
      url.searchParams.set(key, Array.isArray(value) ? value.join(',') : String(value));
    }
    const res = await this.fetchFn(url.toString(), {
      method: 'GET',
      headers: { Authorization: `Bearer ${this.token}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) {
      let message = `The catalog answered ${res.status}`;
      try {
        const body = (await res.json()) as { error?: unknown };
        if (typeof body.error === 'string') message = body.error;
      } catch {
        // Not JSON; keep the status message.
      }
      throw new ApiError(res.status, message);
    }
    return (await res.json()) as T;
  }
}

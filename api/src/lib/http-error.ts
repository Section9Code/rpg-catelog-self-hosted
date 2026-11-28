/**
 * An error that carries the HTTP status code the API should answer with.
 */
export class HttpError extends Error {
  /**
   * Creates an error with a status code and a message that is safe to show to the client.
   */
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

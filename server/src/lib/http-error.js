// Throw this anywhere in a request to answer with a specific status code.
export class HttpError extends Error {
  constructor(status, message, { retryAfterSeconds } = {}) {
    super(message);
    this.status = status;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

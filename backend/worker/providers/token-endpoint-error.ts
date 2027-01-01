/** Thrown when the provider's token endpoint refuses a request. */
export class TokenEndpointError extends Error {
  readonly status: number;
  readonly detail: string;
  constructor(status: number, detail: string) {
    super(`Token endpoint returned ${status}: ${detail}`);
    this.name = "TokenEndpointError";
    this.status = status;
    this.detail = detail;
  }
}

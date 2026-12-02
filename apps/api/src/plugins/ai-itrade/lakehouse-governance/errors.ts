/** Transport-independent failure. Nest adapter maps this to the original exception filter. */
export class GovernanceError extends Error {
  constructor(readonly status: 400 | 409 | 422 | 503, message: string) { super(message); this.name = "GovernanceError"; }
}

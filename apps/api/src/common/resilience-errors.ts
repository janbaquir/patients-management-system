/** Thrown by the chaos layer instead of calling the database (so a failed write never happens). */
export class InjectedFailureError extends Error {
  override readonly name = 'InjectedFailureError';
  constructor() {
    super('Simulated database failure');
  }
}

/** The circuit is open: calls fail fast until the half-open probe. */
export class CircuitOpenError extends Error {
  override readonly name = 'CircuitOpenError';
  constructor(readonly retryAfterSeconds: number) {
    super('Circuit breaker is open');
  }
}

/**
 * Calls the AI and validates its answer. An answer that fails validation
 * triggers one automatic retry; a second failure is reported. Errors thrown by
 * the call itself (network, key, quota) are not retried here.
 */
export async function generateValidated<T>(
  call: () => Promise<unknown>,
  validate: (raw: unknown) => T,
  attempts = 2,
): Promise<T> {
  let lastError: unknown;
  for (let i = 0; i < attempts; i++) {
    const raw = await call();
    try {
      return validate(raw);
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError;
}

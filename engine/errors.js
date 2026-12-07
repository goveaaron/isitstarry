// Structured, user-presentable errors for the scoring engine.

/**
 * Create an Error with a machine-readable `code` ('BAD_INPUT' | 'OFFLINE' | 'WEATHER_UNAVAILABLE').
 */
export function createEngineError(code, message, cause) {
  const err = new Error(message, cause ? { cause } : undefined);
  err.name = 'EngineError';
  err.code = code;
  return err;
}

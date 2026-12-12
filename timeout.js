const DEFAULT_TIMEOUT_MS = 20 * 60_000;

// Node reduces out-of-range timers to 1 ms. Keep the default for invalid settings.
export function getTimeoutMs(value) {
  const ms = Number(value);
  return Number.isInteger(ms) && ms > 0 && ms <= 2_147_483_647 ? ms : DEFAULT_TIMEOUT_MS;
}

export function formatDuration(ms) {
  if (ms % 60_000 === 0) return ms === 60_000 ? "1 minute" : `${ms / 60_000} minutes`;
  if (ms % 1000 === 0) return ms === 1000 ? "1 second" : `${ms / 1000} seconds`;
  return `${ms} ms`;
}

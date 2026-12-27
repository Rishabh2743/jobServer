function intFromEnv(name, fallback, min = 0) {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < min) {
    throw new Error(`${name} must be an integer >= ${min}, got "${raw}"`);
  }
  return value;
}

export function loadConfig() {
  return Object.freeze({
    port: intFromEnv('PORT', 3000),
    dbPath: process.env.DB_PATH || 'data/jobs.db',
    logLevel: process.env.LOG_LEVEL || 'info',
    rateLimit: intFromEnv('RATE_LIMIT', 10, 1),
    rateWindowMs: 60_000,
    perClientConcurrency: intFromEnv('PER_CLIENT_CONCURRENCY', 2, 1),
    workerConcurrency: intFromEnv('WORKER_CONCURRENCY', 20, 1),
    maxRetries: intFromEnv('MAX_RETRIES', 3),
    retryBaseMs: intFromEnv('RETRY_BASE_MS', 1000),
    pollMs: intFromEnv('POLL_MS', 200, 10),
  });
}
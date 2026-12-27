import { randomUUID } from 'node:crypto';
import { NotFoundError, RateLimitError, ValidationError } from '../../shared/errors.js';

function validate(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new ValidationError('Body must be a JSON object sent as application/json.');
  }
  const { client_id: clientId, payload } = body;
  if (typeof clientId !== 'string' || !clientId.trim() || clientId.length > 100) {
    throw new ValidationError('client_id must be a non-empty string of up to 100 characters.');
  }
  if (payload === undefined) throw new ValidationError('payload is required.');
  return { clientId: clientId.trim(), payload };
}

export function createJobService({ repository, config, logger, now = Date.now }) {
  return {
    submit(body) {
      const { clientId, payload } = validate(body);
      const time = now();

      // Count and insert are synchronous, so no other request runs between them
      const { count, oldest } = repository.recentSubmissions(clientId, time - config.rateWindowMs);
      if (count >= config.rateLimit) {
        logger.warn('job rejected: rate limit', { clientId });
        const retryAfter = Math.ceil((oldest + config.rateWindowMs - time) / 1000);
        throw new RateLimitError(config.rateLimit, retryAfter);
      }

      const id = randomUUID();
      repository.insert({ id, clientId, payload, now: time });
      logger.info('job queued', { jobId: id, clientId });
      return { id };
    },

    getStatus(id) {
      const job = repository.findById(id);
      if (!job) throw new NotFoundError('Job not found.');
      return { id: job.id, status: job.status, attempts: job.attempts };
    },
  };
}
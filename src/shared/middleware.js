import { AppError } from './errors.js';

export function requestLogger(logger) {
  return (req, res, next) => {
    const started = Date.now();
    res.on('finish', () => {
      logger.info('request', {
        method: req.method,
        path: req.originalUrl,
        status: res.statusCode,
        durationMs: Date.now() - started,
      });
    });
    next();
  };
}

export function notFound(req, res) {
  res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Route not found.' } });
}

export function errorHandler(logger) {
  // Express recognises an error handler by its four arguments
  return (err, req, res, _next) => {
    if (err instanceof AppError) {
      if (err.retryAfterSeconds) res.set('Retry-After', String(err.retryAfterSeconds));
      return res.status(err.status).json({ error: { code: err.code, message: err.message } });
    }
    // Errors from the JSON body parser carry a 4xx status
    if (err.status >= 400 && err.status < 500) {
      return res.status(err.status).json({ error: { code: 'BAD_REQUEST', message: err.message } });
    }
    logger.error('unhandled error', { error: err.stack });
    res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Something went wrong.' } });
  };
}
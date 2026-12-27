import express from 'express';
import { createJobController } from './modules/jobs/jobController.js';
import { errorHandler, notFound, requestLogger } from './shared/middleware.js';

export function createApp({ service, logger }) {
  const app = express();
  const controller = createJobController(service);

  app.disable('x-powered-by');
  app.use(requestLogger(logger));
  app.use(express.json({ limit: '100kb' }));

  app.post('/jobs', controller.create);
  app.get('/jobs/:id', controller.show);

  app.use(notFound);
  app.use(errorHandler(logger));
  return app;
}
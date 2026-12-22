// Builds the Express app. It receives the database, config and match features as
// arguments rather than importing them, so tests can pass in their own.
import compression from 'compression';
import express from 'express';
import helmet from 'helmet';
import { createAlertRouter } from './alerts/routes.js';
import { createAskRouter } from './ask/routes.js';
import { createAuthRouter } from './auth/routes.js';
import { createAuthMiddleware } from './auth/middleware.js';
import { createModerator } from './chat/moderator.js';
import { createChatRouter } from './chat/routes.js';
import { HttpError } from './lib/http-error.js';
import { createMatchRouter } from './match/routes.js';
import { createPredictionRouter } from './predictions/routes.js';

// Postgres cannot store the invisible character \0 and fails if it gets one.
// JSON.parse calls this for every value in a request body.
function removeNullCharacters(key, value) {
  return typeof value === 'string' ? value.replaceAll('\0', '') : value;
}

export function createApp({ db, config, features, ai, webApp, relay }) {
  const app = express();
  app.set('trust proxy', 1); // the host's proxy sits in front of us in production
  app.use(helmet({
    // Tells browsers to run only our own scripts, so injected ones do nothing.
    // Vite needs inline scripts in development, so it is switched on in production.
    contentSecurityPolicy: config.isProduction && { directives: { upgradeInsecureRequests: null } },
  }));
  app.use(compression());
  app.use(express.json({ limit: '10kb', reviver: removeNullCharacters }));

  const auth = createAuthMiddleware({ db, jwtSecret: config.jwtSecret });

  app.get('/api/health', (req, res) => {
    res.json({ status: 'ok' });
  });
  app.use('/api/auth', createAuthRouter({ db, auth, jwtSecret: config.jwtSecret, relay }));

  app.use('/api/matches', createMatchRouter({ auth, features }));
  app.use('/api/matches', createPredictionRouter({ db, auth, features }));
  app.use('/api/matches', createAskRouter({ auth, features, relay }));
  app.use('/api/matches', createAlertRouter({ features }));
  app.use('/api/matches', createChatRouter({
    db, auth, features, moderate: createModerator({ ai }), relay,
  }));

  // An API address that no route above recognised.
  app.use('/api', () => {
    throw new HttpError(404, 'Not found');
  });

  if (webApp) app.use(webApp);

  // Every error in the app ends up here, so every error has the same shape.
  // Express recognises an error handler by its four parameters.
  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);

    const status = error.status ?? 500;
    if (status >= 500) {
      console.error(error);
      return res.status(500).json({ error: 'Something went wrong on our side' });
    }
    const message = error.type === 'entity.parse.failed' ? 'Body is not valid JSON' : error.message;
    if (error.retryAfterSeconds) res.set('Retry-After', String(error.retryAfterSeconds));
    res.status(status).json({ error: message });
  });

  return app;
}

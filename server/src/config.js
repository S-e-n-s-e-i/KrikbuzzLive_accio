// Every setting the server needs is read here, once, at startup.
// If something important is missing in production we stop immediately,
// instead of running with an insecure default.
import { randomBytes } from 'node:crypto';

export function loadConfig(env = process.env) {
  const isProduction = env.NODE_ENV === 'production';

  if (isProduction) {
    const missing = ['JWT_SECRET', 'DATABASE_URL'].filter((name) => !env[name]);
    if (missing.length > 0) {
      throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
    }
    if (env.JWT_SECRET.length < 32) {
      throw new Error('JWT_SECRET must be at least 32 characters long');
    }
  }

  return {
    isProduction,
    port: Number(env.PORT) || 3000,
    ballIntervalMs: Number(env.BALL_INTERVAL_MS) || 2500,
    // In development a random secret is fine: it only means a restart logs you out.
    jwtSecret: env.JWT_SECRET || randomBytes(48).toString('base64url'),
    databaseUrl: env.DATABASE_URL || null,
    databaseCaCert: env.DATABASE_CA_CERT?.replaceAll('\\n', '\n') || null,
    // Without a key the app still runs: chat uses only the word filter.
    gemini: {
      apiKey: env.GEMINI_API_KEY || null,
      // Tried in this order when one is busy or out of its daily allowance.
      models: ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.8-flash'],
    },
    admin:
      env.ADMIN_EMAIL && env.ADMIN_PASSWORD
        ? { email: env.ADMIN_EMAIL, password: env.ADMIN_PASSWORD }
        : null,
  };
}

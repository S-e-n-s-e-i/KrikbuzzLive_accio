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
    // Only needed when more than one copy of the server runs.
    redisUrl: env.REDIS_URL || null,
    // Render sets this by itself. Notification services want to know who we are.
    siteUrl: env.RENDER_EXTERNAL_URL || 'https://krikbuzz-live.example',
    // Without a key the app still runs, with simpler versions of the AI features.
    ai: {
      geminiKey: env.GEMINI_API_KEY || null,
      groqKey: env.GROQ_API_KEY || null,
    },
    admin:
      env.ADMIN_EMAIL && env.ADMIN_PASSWORD
        ? { email: env.ADMIN_EMAIL, password: env.ADMIN_PASSWORD }
        : null,
  };
}

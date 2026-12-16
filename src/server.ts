import express from 'express';
import http from 'http';
import path from 'path';
import cors from 'cors';
import { env, validateEnv } from './config/env';
import { dbPool, platformQuery } from './infrastructure/db/pool';
import { runMigrations } from './infrastructure/db/migrate';
import { TokenService } from './infrastructure/security/TokenService';
import { BarcodeService } from './services/BarcodeService';
import { BillingService } from './services/BillingService';
import { authRouter } from './routes/authRoutes';
import { publicRouter } from './routes/publicRoutes';
import { platformRouter } from './routes/platformRoutes';
import { shopRouter } from './routes/shopRoutes';
import { modulesRouter } from './routes/modulesRouter';
import { errorHandler, notFound } from './middleware/errorHandler';
import { initRealtime, realtimeStats } from './realtime/realtime';

validateEnv();

const app = express();
const publicDir = path.join(__dirname, '../public');
const httpServer = http.createServer(app);

app.disable('x-powered-by');
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  next();
});

const allowedOrigins = new Set(env.frontendUrls);
app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.has(origin)) return callback(null, true);
    return callback(new Error('Origin not allowed by CORS.'));
  },
  credentials: true,
}));
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: false, limit: '2mb' }));

// Barcode images are fetched by <img> tags, which cannot send an Authorization
// header, so this single read-only rendering endpoint is public.
app.get('/api/v1/barcode/image/:value', (req, res) => {
  const value = String(req.params.value || '');
  if (!value || value.length > 80) return res.status(400).json({ error: 'Invalid barcode value.' });
  try {
    const svg = BarcodeService.generateBarcodeSVG(value, {
      width: Number(req.query.width) || 200,
      height: Number(req.query.height) || 80,
      showText: req.query.text !== 'false',
    });
    res.type('image/svg+xml').setHeader('Cache-Control', 'public, max-age=86400').send(svg);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

// ── API surface ───────────────────────────────────────────────
app.use('/api/v1/auth', authRouter);
app.use('/api/v1/public', publicRouter);
app.use('/api/v1/platform', platformRouter);
app.use('/api/v1', modulesRouter);
app.use('/api/v1', shopRouter);

app.get('/health', async (_req, res) => {
  try {
    await dbPool.query('SELECT 1');
    res.json({
      status: 'ok',
      uptimeSeconds: Math.round(process.uptime()),
      database: 'ok',
      realtime: realtimeStats(),
      at: new Date().toISOString(),
    });
  } catch {
    res.status(503).json({ status: 'degraded', database: 'unavailable' });
  }
});

// ── Static application surfaces ───────────────────────────────
app.use(express.static(publicDir, { index: false, extensions: ['html'] }));

const SITE_ROUTES = [
  '/', '/features', '/how-it-works', '/pricing', '/about', '/contact',
  '/privacy', '/terms', '/login', '/register', '/join', '/forgot-password', '/reset-password',
];
for (const route of SITE_ROUTES) {
  app.get(route, (_req, res) => res.sendFile(path.join(publicDir, 'site.html')));
}
app.get(['/app', '/app/*'], (_req, res) => res.sendFile(path.join(publicDir, 'index.html')));
app.get(['/platform-admin', '/platform-admin/*'], (_req, res) =>
  res.sendFile(path.join(publicDir, 'platform-admin.html')));

app.use(notFound);
app.use(errorHandler);

initRealtime(httpServer, env.frontendUrls);

async function start() {
  if (process.env.MIGRATE_ON_START === 'true') {
    await runMigrations(dbPool);
  }
  await TokenService.cleanupExpired().catch((err) => console.warn('[cleanup]', err.message));
  await BillingService.markPastDue().catch((err) => console.warn('[billing]', err.message));

  // Housekeeping: expire stale billing and prune old sessions every 15 minutes.
  setInterval(() => {
    BillingService.markPastDue()
      .catch((err) => console.warn('[billing] markPastDue:', err.message));
    TokenService.cleanupExpired()
      .catch((err) => console.warn('[cleanup]', err.message));
  }, 15 * 60 * 1000).unref?.();

  httpServer.listen(env.port, () => {
    console.log(`[server] OmniRetail POS listening on port ${env.port} (${env.nodeEnv})`);
  });
}

start().catch((err) => {
  console.error('[server] failed to start:', err.message);
  process.exit(1);
});

async function shutdown(signal: string) {
  console.log(`[server] ${signal} received, shutting down.`);
  httpServer.close(() => undefined);
  await dbPool.end().catch(() => undefined);
  setTimeout(() => process.exit(0), 5000).unref?.();
}
process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));

// Keeps a reference so bundlers do not tree-shake the platform query import.
void platformQuery;

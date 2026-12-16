"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = __importDefault(require("express"));
const http_1 = __importDefault(require("http"));
const path_1 = __importDefault(require("path"));
const cors_1 = __importDefault(require("cors"));
const env_1 = require("./config/env");
const pool_1 = require("./infrastructure/db/pool");
const migrate_1 = require("./infrastructure/db/migrate");
const TokenService_1 = require("./infrastructure/security/TokenService");
const BarcodeService_1 = require("./services/BarcodeService");
const BillingService_1 = require("./services/BillingService");
const authRoutes_1 = require("./routes/authRoutes");
const publicRoutes_1 = require("./routes/publicRoutes");
const platformRoutes_1 = require("./routes/platformRoutes");
const shopRoutes_1 = require("./routes/shopRoutes");
const modulesRouter_1 = require("./routes/modulesRouter");
const errorHandler_1 = require("./middleware/errorHandler");
const realtime_1 = require("./realtime/realtime");
(0, env_1.validateEnv)();
const app = (0, express_1.default)();
const publicDir = path_1.default.join(__dirname, '../public');
const httpServer = http_1.default.createServer(app);
app.disable('x-powered-by');
app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
});
const allowedOrigins = new Set(env_1.env.frontendUrls);
app.use((0, cors_1.default)({
    origin(origin, callback) {
        if (!origin || allowedOrigins.has(origin))
            return callback(null, true);
        return callback(new Error('Origin not allowed by CORS.'));
    },
    credentials: true,
}));
app.use(express_1.default.json({ limit: '2mb' }));
app.use(express_1.default.urlencoded({ extended: false, limit: '2mb' }));
// Barcode images are fetched by <img> tags, which cannot send an Authorization
// header, so this single read-only rendering endpoint is public.
app.get('/api/v1/barcode/image/:value', (req, res) => {
    const value = String(req.params.value || '');
    if (!value || value.length > 80)
        return res.status(400).json({ error: 'Invalid barcode value.' });
    try {
        const svg = BarcodeService_1.BarcodeService.generateBarcodeSVG(value, {
            width: Number(req.query.width) || 200,
            height: Number(req.query.height) || 80,
            showText: req.query.text !== 'false',
        });
        res.type('image/svg+xml').setHeader('Cache-Control', 'public, max-age=86400').send(svg);
    }
    catch (err) {
        res.status(400).json({ error: err.message });
    }
});
// ── API surface ───────────────────────────────────────────────
app.use('/api/v1/auth', authRoutes_1.authRouter);
app.use('/api/v1/public', publicRoutes_1.publicRouter);
app.use('/api/v1/platform', platformRoutes_1.platformRouter);
app.use('/api/v1', modulesRouter_1.modulesRouter);
app.use('/api/v1', shopRoutes_1.shopRouter);
app.get('/health', async (_req, res) => {
    try {
        await pool_1.dbPool.query('SELECT 1');
        res.json({
            status: 'ok',
            uptimeSeconds: Math.round(process.uptime()),
            database: 'ok',
            realtime: (0, realtime_1.realtimeStats)(),
            at: new Date().toISOString(),
        });
    }
    catch {
        res.status(503).json({ status: 'degraded', database: 'unavailable' });
    }
});
// ── Static application surfaces ───────────────────────────────
app.use(express_1.default.static(publicDir, { index: false, extensions: ['html'] }));
const SITE_ROUTES = [
    '/', '/features', '/how-it-works', '/pricing', '/about', '/contact',
    '/privacy', '/terms', '/login', '/register', '/join', '/forgot-password', '/reset-password',
];
for (const route of SITE_ROUTES) {
    app.get(route, (_req, res) => res.sendFile(path_1.default.join(publicDir, 'site.html')));
}
app.get(['/app', '/app/*'], (_req, res) => res.sendFile(path_1.default.join(publicDir, 'index.html')));
app.get(['/platform-admin', '/platform-admin/*'], (_req, res) => res.sendFile(path_1.default.join(publicDir, 'platform-admin.html')));
app.use(errorHandler_1.notFound);
app.use(errorHandler_1.errorHandler);
(0, realtime_1.initRealtime)(httpServer, env_1.env.frontendUrls);
async function start() {
    if (process.env.MIGRATE_ON_START === 'true') {
        await (0, migrate_1.runMigrations)(pool_1.dbPool);
    }
    await TokenService_1.TokenService.cleanupExpired().catch((err) => console.warn('[cleanup]', err.message));
    await BillingService_1.BillingService.markPastDue().catch((err) => console.warn('[billing]', err.message));
    // Housekeeping: expire stale billing and prune old sessions every 15 minutes.
    setInterval(() => {
        BillingService_1.BillingService.markPastDue()
            .catch((err) => console.warn('[billing] markPastDue:', err.message));
        TokenService_1.TokenService.cleanupExpired()
            .catch((err) => console.warn('[cleanup]', err.message));
    }, 15 * 60 * 1000).unref?.();
    httpServer.listen(env_1.env.port, () => {
        console.log(`[server] OmniRetail POS listening on port ${env_1.env.port} (${env_1.env.nodeEnv})`);
    });
}
start().catch((err) => {
    console.error('[server] failed to start:', err.message);
    process.exit(1);
});
async function shutdown(signal) {
    console.log(`[server] ${signal} received, shutting down.`);
    httpServer.close(() => undefined);
    await pool_1.dbPool.end().catch(() => undefined);
    setTimeout(() => process.exit(0), 5000).unref?.();
}
process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
// Keeps a reference so bundlers do not tree-shake the platform query import.
void pool_1.platformQuery;

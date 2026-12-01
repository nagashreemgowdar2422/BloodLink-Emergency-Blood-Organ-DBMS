import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import express from 'express';
import { checkDbHealth } from './server/db.ts';
import { errorHandler } from './server/errors.ts';
import authRoutes from './server/routes/auth.ts';
import dashboardRoutes from './server/routes/dashboard.ts';
import donorRoutes from './server/routes/donors.ts';
import hospitalRoutes from './server/routes/hospitals.ts';
import inventoryRoutes from './server/routes/inventory.ts';
import requestRoutes from './server/routes/requests.ts';
import allocationRoutes from './server/routes/allocations.ts';
import organRoutes from './server/routes/organs.ts';
import auditRoutes from './server/routes/audit.ts';
import dbmsRoutes from './server/routes/dbms.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function resolveTrustProxySetting(): boolean | number | string {
  const raw = process.env.TRUST_PROXY?.trim();
  if (raw) {
    const lower = raw.toLowerCase();
    if (lower === 'false' || lower === '0' || lower === 'no') {
      return false;
    }
    if (lower === 'true') {
      return true;
    }
    if (/^[1-9]\d*$/.test(raw)) {
      return Number(raw);
    }
    return raw;
  }

  // Trust internal proxy hops when running on Cloud Run / managed proxy infrastructure
  if (process.env.K_SERVICE) {
    return 'loopback, linklocal, uniquelocal';
  }

  return false;
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  const port = Number(process.env.PORT) || 3000;

  app.set('trust proxy', resolveTrustProxySetting());
  app.use(express.json({ limit: '1mb' }));

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // Strict CORS allowlist support when frontend is deployed separately from backend
  const allowedOrigins = (process.env.ALLOWED_ORIGIN || '')
    .split(',')
    .map((o) => o.trim())
    .filter((o) => o.length > 0 && o !== '*');

  if (allowedOrigins.length > 0) {
    const allowedOriginSet = new Set(allowedOrigins);
    app.use((req, res, next) => {
      const origin = req.headers.origin;
      if (origin) {
        if (allowedOriginSet.has(origin)) {
          res.setHeader('Access-Control-Allow-Origin', origin);
          res.setHeader('Access-Control-Allow-Credentials', 'true');
          res.setHeader('Vary', 'Origin');
          res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With');
          res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
        } else if (req.method === 'OPTIONS') {
          return res.status(403).json({ error: 'Origin not allowed by CORS policy.', code: 'CORS_FORBIDDEN' });
        }
      }
      if (req.method === 'OPTIONS') {
        return res.status(204).end();
      }
      next();
    });
  }

  // Real PostgreSQL health check
  app.get('/api/health', async (_req, res) => {
    const db = await checkDbHealth();
    res.json({
      service: 'BloodLink API',
      status: db.connected ? 'ok' : 'degraded',
      database: db,
      timestamp: new Date().toISOString(),
    });
  });

  // REST API routes
  app.use('/api/auth', authRoutes);
  app.use('/api/dashboard', dashboardRoutes);
  app.use('/api/donors', donorRoutes);
  app.use('/api/hospitals', hospitalRoutes);
  app.use('/api/inventory', inventoryRoutes);
  app.use('/api/requests', requestRoutes);
  app.use('/api/allocations', allocationRoutes);
  app.use('/api/organs', organRoutes);
  app.use('/api/audit', auditRoutes);
  app.use('/api/dbms', dbmsRoutes);

  // Unknown API endpoints return JSON 404
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.', code: 'NOT_FOUND' });
  });

  // Centralized error handler
  app.use(errorHandler);

  // Frontend serving: Vite middleware in development, static dist/ in production
  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`BloodLink server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start BloodLink server:', err);
  process.exit(1);
});

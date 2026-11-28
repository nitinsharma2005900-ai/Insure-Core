import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { env } from './config/env';
import { prisma } from './lib/prisma';
import { requestContextMiddleware } from './lib/logger';
import { errorHandler } from './middleware/error';
import { mountSwagger } from './swagger';

import authRoutes from './routes/auth';
import productRoutes from './routes/products';
import quoteRoutes from './routes/quotes';
import policyRoutes from './routes/policies';
import claimRoutes from './routes/claims';
import documentRoutes from './routes/documents';
import settlementRoutes from './routes/settlements';
import integrationRoutes from './routes/integrations';
import adminRoutes from './routes/admin';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);

  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(
    cors({
      origin: env.CORS_ORIGIN.split(',').map((s) => s.trim()),
      credentials: true,
    })
  );
  app.use(express.json({ limit: '2mb' }));
  app.use(requestContextMiddleware);

  const limiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 600,
    standardHeaders: true,
    legacyHeaders: false,
  });
  app.use('/api', limiter);

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', service: 'insurecore-api', timestamp: new Date().toISOString() });
  });

  app.get('/ready', async (_req, res) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      res.json({ status: 'ready', database: 'connected' });
    } catch {
      res.status(503).json({ status: 'not_ready', database: 'disconnected' });
    }
  });

  app.get('/metrics', async (_req, res) => {
    let users: number, policies: number, claims: number;
    try {
      [users, policies, claims] = await Promise.all([prisma.user.count(), prisma.policy.count(), prisma.claim.count()]);
    } catch {
      return res.status(503).json({ error: 'Database metrics temporarily unavailable', code: 'METRICS_UNAVAILABLE' });
    }
    res.json({
      uptimeSeconds: Math.round(process.uptime()),
      memoryRssMb: Math.round(process.memoryUsage().rss / 1024 / 1024),
      totals: { users, policies, claims },
    });
  });

  mountSwagger(app);

  app.use('/api/v1/auth', authRoutes);
  app.use('/api/v1/products', productRoutes);
  app.use('/api/v1/quotes', quoteRoutes);
  app.use('/api/v1/policies', policyRoutes);
  app.use('/api/v1/claims', claimRoutes);
  app.use('/api/v1/documents', documentRoutes);
  app.use('/api/v1/settlements', settlementRoutes);
  app.use('/api/v1/integrations', integrationRoutes);
  app.use('/api/v1/admin', adminRoutes);

  app.use((_req, res) => {
    res.status(404).json({ error: 'Endpoint not found', code: 'NOT_FOUND' });
  });

  app.use(errorHandler);
  return app;
}

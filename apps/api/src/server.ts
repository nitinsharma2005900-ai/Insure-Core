import { createApp } from './app';
import { env } from './config/env';
import { initQueue } from './lib/queue';
import { logInfo } from './lib/logger';
import { prisma } from './lib/prisma';

async function bootstrap() {
  await initQueue();
  const app = createApp();
  const server = app.listen(env.PORT, () => {
    logInfo('api_started', { port: env.PORT, env: env.NODE_ENV });
  });

  const shutdown = async (signal: string) => {
    logInfo('api_shutting_down', { signal });
    server.close(async () => {
      await prisma.$disconnect();
      process.exit(0);
    });
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

bootstrap();

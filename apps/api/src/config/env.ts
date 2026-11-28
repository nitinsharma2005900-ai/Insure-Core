import dotenv from 'dotenv';
import path from 'path';
import { z } from 'zod';

dotenv.config({ path: path.resolve(process.cwd(), '../../.env') });
dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(4000),
  DATABASE_URL: z.string().default('postgresql://insurecore:insurecore_dev_pass@localhost:5432/insurecore?schema=public'),
  REDIS_URL: z.string().optional().default(''),
  CORS_ORIGIN: z.string().default('http://localhost:3000'),
  JWT_ACCESS_SECRET: z.string().min(16).default('dev-insurecore-access-secret-key-change-in-prod'),
  JWT_REFRESH_SECRET: z.string().min(16).default('dev-insurecore-refresh-secret-key-change-in-prod'),
  JWT_ACCESS_EXPIRES_IN: z.string().default('15m'),
  JWT_REFRESH_EXPIRES_IN: z.string().default('7d'),
  WEBHOOK_SIGNING_SECRET: z.string().default('dev-insurecore-webhook-hmac-secret'),
  ENGINE_URL: z.string().default('http://localhost:8000'),
  ENGINE_TIMEOUT_MS: z.coerce.number().default(15000),
  // External AI is disabled for the synthetic assessment deployment.
  // Keep the existing deterministic advisory fallback available without credentials.
  GEMINI_API_KEY: z.string().optional().transform(() => ''),
  GEMINI_MODEL: z.string().default('gemini-2.5-flash'),
});

export const env = envSchema.parse(process.env);

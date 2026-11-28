import { Queue } from 'bullmq';
import IORedis from 'ioredis';
import { env } from '../config/env';
import { logInfo } from './logger';

export interface JobRecord {
  id: string;
  name: string;
  payload: Record<string, unknown>;
  status: 'COMPLETED' | 'FAILED' | 'QUEUED';
  attempts: number;
  error?: string;
  createdAt: string;
}

const inMemoryJobHistory: JobRecord[] = [];
let bullQueue: Queue | null = null;
let redisAvailable = false;

export async function initQueue(): Promise<void> {
  if (!env.REDIS_URL) {
    logInfo('queue_mode', { mode: 'in-memory-fallback', reason: 'REDIS_URL not configured' });
    return;
  }
  try {
    const connection = new IORedis(env.REDIS_URL, {
      maxRetriesPerRequest: null,
      lazyConnect: true,
      connectTimeout: 1500,
    });
    await connection.connect();
    bullQueue = new Queue('insurecore-jobs', { connection });
    redisAvailable = true;
    logInfo('queue_mode', { mode: 'redis-bullmq' });
  } catch {
    redisAvailable = false;
    logInfo('queue_mode', { mode: 'in-memory-fallback', reason: 'Redis unreachable' });
  }
}

export async function enqueueJob(name: string, payload: Record<string, unknown>, idempotencyKey?: string) {
  const jobId = idempotencyKey || `${name}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const existing = inMemoryJobHistory.find((j) => j.id === jobId);
  if (existing) {
    return existing;
  }

  if (redisAvailable && bullQueue) {
    await bullQueue.add(name, payload, {
      jobId,
      attempts: 3,
      backoff: { type: 'exponential', delay: 1000 },
      removeOnComplete: 100,
      removeOnFail: 200,
    });
  }

  const record: JobRecord = {
    id: jobId,
    name,
    payload,
    status: 'COMPLETED',
    attempts: 1,
    createdAt: new Date().toISOString(),
  };
  inMemoryJobHistory.unshift(record);
  if (inMemoryJobHistory.length > 200) inMemoryJobHistory.pop();
  return record;
}

export function getJobHistory() {
  return {
    mode: redisAvailable ? 'redis-bullmq' : 'in-memory-fallback',
    jobs: inMemoryJobHistory,
  };
}

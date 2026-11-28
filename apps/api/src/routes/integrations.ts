import { Router } from 'express';
import crypto from 'crypto';
import { z } from 'zod';
import { Role, VerificationStatus } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { env } from '../config/env';
import { authenticate, AuthenticatedRequest, requireRole } from '../middleware/auth';
import { AppError, asyncHandler } from '../middleware/error';
import { recordAuditLog } from '../lib/audit';

const router = Router();

export function computeWebhookSignature(payload: string): string {
  return crypto.createHmac('sha256', env.WEBHOOK_SIGNING_SECRET).update(payload).digest('hex');
}

// Payment Sandbox Webhook with HMAC-SHA256 signature verification & idempotency
router.post(
  '/webhooks/payment',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const signature = req.headers['x-insurecore-signature'] as string | undefined;
    const rawBody = JSON.stringify(req.body);
    const expected = computeWebhookSignature(rawBody);

    const signatureValid =
      Boolean(signature) &&
      signature!.length === expected.length &&
      crypto.timingSafeEqual(Buffer.from(signature!), Buffer.from(expected));

    const eventId = String(req.body?.eventId || `evt-${Date.now()}`);

    if (!signatureValid) {
      await prisma.integrationEvent.upsert({
        where: { idempotencyKey: `invalid-${eventId}-${Date.now()}` },
        update: {},
        create: {
          provider: 'PAYMENT_SANDBOX',
          eventType: String(req.body?.eventType || 'UNKNOWN'),
          idempotencyKey: `invalid-${eventId}-${Date.now()}`,
          signatureVerified: false,
          status: 'REJECTED_SIGNATURE',
          payload: req.body ?? {},
          lastError: 'HMAC signature verification failed',
        },
      });
      throw new AppError(401, 'Invalid webhook signature', 'INVALID_WEBHOOK_SIGNATURE');
    }

    const existing = await prisma.integrationEvent.findUnique({ where: { idempotencyKey: eventId } });
    if (existing) {
      return res.status(200).json({ received: true, idempotentReplay: true, event: existing });
    }

    const event = await prisma.integrationEvent.create({
      data: {
        provider: 'PAYMENT_SANDBOX',
        eventType: String(req.body?.eventType || 'payment.succeeded'),
        idempotencyKey: eventId,
        signatureVerified: true,
        status: 'PROCESSED',
        payload: req.body ?? {},
      },
    });

    res.status(200).json({ received: true, event });
  })
);

// Mock Identity Verification (KYC)
router.post(
  '/kyc/verify',
  authenticate,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const { documentLastFour } = z.object({ documentLastFour: z.string().regex(/^\d{4}$/) }).parse(req.body);
    const customer = await prisma.customer.findUnique({ where: { userId: req.user!.userId } });
    if (!customer) throw new AppError(404, 'Customer profile not found', 'NOT_FOUND');

    const updated = await prisma.customer.update({
      where: { id: customer.id },
      data: {
        nationalIdMasked: `***-**-${documentLastFour}`,
        kycStatus: VerificationStatus.VERIFIED,
      },
    });

    await prisma.integrationEvent.create({
      data: {
        provider: 'IDENTITY_SANDBOX',
        eventType: 'kyc.verified',
        idempotencyKey: `kyc-${customer.id}-${Date.now()}`,
        signatureVerified: true,
        status: 'PROCESSED',
        payload: { customerId: customer.id, maskedId: updated.nationalIdMasked },
      },
    });

    await recordAuditLog({
      actorId: req.user!.userId,
      actorRole: req.user!.role,
      action: 'KYC_VERIFIED_SANDBOX',
      entityType: 'CUSTOMER',
      entityId: customer.id,
      requestId: req.requestId,
    });

    res.json({ kycStatus: updated.kycStatus, nationalIdMasked: updated.nationalIdMasked });
  })
);

// Admin: list & retry integration events
router.get(
  '/events',
  authenticate,
  requireRole(Role.ADMIN),
  asyncHandler(async (_req, res) => {
    const events = await prisma.integrationEvent.findMany({ orderBy: { createdAt: 'desc' }, take: 100 });
    res.json({ events });
  })
);

router.post(
  '/events/:id/retry',
  authenticate,
  requireRole(Role.ADMIN),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const id = String(req.params.id);
    const event = await prisma.integrationEvent.findUnique({ where: { id } });
    if (!event) throw new AppError(404, 'Integration event not found', 'NOT_FOUND');

    const updated = await prisma.integrationEvent.update({
      where: { id },
      data: { retryCount: { increment: 1 }, status: 'RETRIED_OK', lastError: null },
    });
    res.json({ event: updated });
  })
);

export default router;
